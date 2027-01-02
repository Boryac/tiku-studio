#!/usr/bin/env python3
from functools import lru_cache
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import sqlite3
import sys
import tempfile
import threading
import time
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HOST = os.environ.get("TIKU_HOST", "127.0.0.1")
PORT = int(os.environ.get("TIKU_PORT", "4310"))
DB_PATH = os.environ.get("TIKU_DB_PATH", "/var/lib/tiku-sync/tiku.db")
COOKIE_NAME = "tiku_session"
SESSION_TTL = 30 * 24 * 3600
PRESENCE_TIMEOUT = 90
PRESENCE_IDLE = 300
PRESENCE_MIN_INTERVAL = 5
MAX_BODY_BYTES = 10 * 1024 * 1024
LARGE_PAYLOAD_BYTES = 1024 * 1024
ALLOWED_PROD_HOST = os.environ.get("TIKU_ALLOWED_HOST", "").strip().lower()
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1"})
USERNAME_RE = re.compile(r"^[\w\-\u4e00-\u9fa5]{2,32}$")
TZ_CN = timezone(timedelta(hours=8))
SERVER_STARTED_AT = int(time.time())

_db_lock = threading.Lock()
_rate_lock = threading.Lock()
_rate_buckets: dict[str, list[float]] = defaultdict(list)
_crowd_lock = threading.Lock()
_crowd_cache: dict[str, tuple[float, dict]] = {}
CROWD_CACHE_TTL = 30.0
_admin_cache_lock = threading.Lock()
_admin_overview_cache: tuple[float, dict] | None = None
ADMIN_CACHE_TTL = 15.0
VALID_ERROR_TAGS = frozenset({"concept", "formula", "misread", "careless"})
VALID_QUESTION_KINDS = frozenset({"single", "multiple", "judge", "fill", "subjective"})


def wilson_lower_bound(wrong: int, total: int, z: float = 1.28) -> float:
    """Wilson score lower bound for ranking error-prone items across deduplicated users."""
    if total <= 0 or wrong <= 0:
        return 0.0
    p = min(1.0, wrong / total)
    z2 = z * z
    denom = 1.0 + z2 / total
    center = p + z2 / (2.0 * total)
    margin = z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * total)) / total)
    return max(0.0, (center - margin) / denom)


def _normalize_wrong_option(raw: object) -> str | None:
    if not isinstance(raw, str):
        return None
    s = raw.strip()
    if not s or s in ("未作答", "未掌握"):
        return None
    if s in ("对", "错"):
        return s
    # Match single/multiple choice letters A-F only
    letters = sorted(set(ch for ch in s.upper() if ch in "ABCDEF"))
    if letters and len(s) <= 8 and all(ch.upper() in "ABCDEF ,、;；" for ch in s):
        return "".join(letters)
    return None


def invalidate_crowd_cache() -> None:
    with _crowd_lock:
        _crowd_cache.clear()


def invalidate_admin_caches() -> None:
    global _admin_overview_cache
    invalidate_crowd_cache()
    with _admin_cache_lock:
        _admin_overview_cache = None


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, definition: str) -> None:
    cols = {str(r["name"]) for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def get_system_config(key: str, default: object = None) -> object:
    with _db_lock, get_conn() as conn:
        row = conn.execute("SELECT value_json FROM system_config WHERE key = ?", (key,)).fetchone()
    if not row:
        return default
    try:
        return json.loads(row["value_json"])
    except Exception:
        return default


def set_system_config(key: str, value: object) -> None:
    now = int(time.time() * 1000)
    with _db_lock, get_conn() as conn:
        conn.execute(
            """
            INSERT INTO system_config(key, value_json, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_at = excluded.updated_at
            """,
            (key, json.dumps(value, ensure_ascii=False), now),
        )


def write_audit_log(admin: dict, action: str, target: str, detail: dict | None = None) -> None:
    now = int(time.time())
    with _db_lock, get_conn() as conn:
        conn.execute(
            """
            INSERT INTO admin_audit_logs(admin_id, admin_name, action, target, detail_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                int(admin["id"]),
                str(admin["username"]),
                str(action),
                str(target),
                json.dumps(detail or {}, ensure_ascii=False),
                now,
            ),
        )


def get_public_config_payload() -> dict:
    allow_reg = get_system_config("allowRegistration", True)
    ann_raw = get_system_config("announcement", None)
    announcement = {
        "enabled": bool(ann_raw.get("enabled")) if isinstance(ann_raw, dict) else False,
        "text": str(ann_raw.get("text") or "").strip() if isinstance(ann_raw, dict) else "",
        "tone": str(ann_raw.get("tone") or "info") if isinstance(ann_raw, dict) else "info",
        "updatedAt": int(ann_raw.get("updatedAt") or 0) if isinstance(ann_raw, dict) else 0,
    }
    if announcement["tone"] not in ("info", "warning", "success"):
        announcement["tone"] = "info"
    return {
        "ok": True,
        "allowRegistration": bool(allow_reg),
        "announcement": announcement,
    }


def get_cloud_bank_payload(include_subjects: bool = True) -> dict:
    with _db_lock, get_conn() as conn:
        row = conn.execute(
            "SELECT subjects_json, version, updated_at, updated_by FROM bank_overrides WHERE id = 1"
        ).fetchone()
    if not row:
        return {
            "ok": True,
            "hasOverride": False,
            "version": 0,
            "updatedAt": 0,
            "updatedBy": "",
            "subjects": None,
        }
    subjects = None
    if include_subjects:
        try:
            subjects = json.loads(row["subjects_json"])
        except Exception:
            subjects = None
    return {
        "ok": True,
        "hasOverride": True,
        "version": int(row["version"]),
        "updatedAt": int(row["updated_at"]),
        "updatedBy": str(row["updated_by"]),
        "subjects": subjects,
    }


# Unicode Emoji_Presentation ranges, plus explicit emoji variants and keycaps.
EMOJI_PATTERN = re.compile(
    r"[#*0-9]\ufe0f?\u20e3|[\U00000023\U0000002a\U00000030-\U00000039\U000000a9\U000000ae\U0000203c"
    r"\U00002049\U00002122\U00002139\U00002194-\U00002199\U000021a9-\U000021aa\U0000231a-\U0000231b"
    r"\U00002328\U000023cf\U000023e9-\U000023f3\U000023f8-\U000023fa\U000024c2\U000025aa-\U000025ab"
    r"\U000025b6\U000025c0\U000025fb-\U000025fe\U00002600-\U00002604\U0000260e\U00002611\U00002614-"
    r"\U00002615\U00002618\U0000261d\U00002620\U00002622-\U00002623\U00002626\U0000262a\U0000262e-"
    r"\U0000262f\U00002638-\U0000263a\U00002640\U00002642\U00002648-\U00002653\U0000265f-\U00002660"
    r"\U00002663\U00002665-\U00002666\U00002668\U0000267b\U0000267e-\U0000267f\U00002692-\U00002697"
    r"\U00002699\U0000269b-\U0000269c\U000026a0-\U000026a1\U000026a7\U000026aa-\U000026ab\U000026b0-"
    r"\U000026b1\U000026bd-\U000026be\U000026c4-\U000026c5\U000026c8\U000026ce-\U000026cf\U000026d1"
    r"\U000026d3-\U000026d4\U000026e9-\U000026ea\U000026f0-\U000026f5\U000026f7-\U000026fa\U000026fd"
    r"\U00002702\U00002705\U00002708-\U0000270d\U0000270f\U00002712\U00002714\U00002716\U0000271d"
    r"\U00002721\U00002728\U00002733-\U00002734\U00002744\U00002747\U0000274c\U0000274e\U00002753-"
    r"\U00002755\U00002757\U00002763-\U00002764\U00002795-\U00002797\U000027a1\U000027b0\U000027bf"
    r"\U00002934-\U00002935\U00002b05-\U00002b07\U00002b1b-\U00002b1c\U00002b50\U00002b55\U00003030"
    r"\U0000303d\U00003297\U00003299\U0001f004\U0001f0cf\U0001f170-\U0001f171\U0001f17e-\U0001f17f"
    r"\U0001f18e\U0001f191-\U0001f19a\U0001f1e6-\U0001f1ff\U0001f201-\U0001f202\U0001f21a\U0001f22f"
    r"\U0001f232-\U0001f23a\U0001f250-\U0001f251\U0001f300-\U0001f321\U0001f324-\U0001f393\U0001f396-"
    r"\U0001f397\U0001f399-\U0001f39b\U0001f39e-\U0001f3f0\U0001f3f3-\U0001f3f5\U0001f3f7-\U0001f4fd"
    r"\U0001f4ff-\U0001f53d\U0001f549-\U0001f54e\U0001f550-\U0001f567\U0001f56f-\U0001f570\U0001f573-"
    r"\U0001f57a\U0001f587\U0001f58a-\U0001f58d\U0001f590\U0001f595-\U0001f596\U0001f5a4-\U0001f5a5"
    r"\U0001f5a8\U0001f5b1-\U0001f5b2\U0001f5bc\U0001f5c2-\U0001f5c4\U0001f5d1-\U0001f5d3\U0001f5dc-"
    r"\U0001f5de\U0001f5e1\U0001f5e3\U0001f5e8\U0001f5ef\U0001f5f3\U0001f5fa-\U0001f64f\U0001f680-"
    r"\U0001f6c5\U0001f6cb-\U0001f6d2\U0001f6d5-\U0001f6d8\U0001f6dc-\U0001f6e5\U0001f6e9\U0001f6eb-"
    r"\U0001f6ec\U0001f6f0\U0001f6f3-\U0001f6fc\U0001f7e0-\U0001f7eb\U0001f7f0\U0001f90c-\U0001f93a"
    r"\U0001f93c-\U0001f945\U0001f947-\U0001f9ff\U0001fa70-\U0001fa7c\U0001fa80-\U0001fa8a\U0001fa8e-"
    r"\U0001fac6\U0001fac8\U0001facd-\U0001fadc\U0001fadf-\U0001faea\U0001faef-\U0001faf8]\ufe0f|["
    r"\U0000231a-\U0000231b\U000023e9-\U000023ec\U000023f0\U000023f3\U000025fd-\U000025fe\U00002614-"
    r"\U00002615\U00002648-\U00002653\U0000267f\U00002693\U000026a1\U000026aa-\U000026ab\U000026bd-"
    r"\U000026be\U000026c4-\U000026c5\U000026ce\U000026d4\U000026ea\U000026f2-\U000026f3\U000026f5"
    r"\U000026fa\U000026fd\U00002705\U0000270a-\U0000270b\U00002728\U0000274c\U0000274e\U00002753-"
    r"\U00002755\U00002757\U00002795-\U00002797\U000027b0\U000027bf\U00002b1b-\U00002b1c\U00002b50"
    r"\U00002b55\U0001f004\U0001f0cf\U0001f18e\U0001f191-\U0001f19a\U0001f1e6-\U0001f1ff\U0001f201"
    r"\U0001f21a\U0001f22f\U0001f232-\U0001f236\U0001f238-\U0001f23a\U0001f250-\U0001f251\U0001f300-"
    r"\U0001f320\U0001f32d-\U0001f335\U0001f337-\U0001f37c\U0001f37e-\U0001f393\U0001f3a0-\U0001f3ca"
    r"\U0001f3cf-\U0001f3d3\U0001f3e0-\U0001f3f0\U0001f3f4\U0001f3f8-\U0001f43e\U0001f440\U0001f442-"
    r"\U0001f4fc\U0001f4ff-\U0001f53d\U0001f54b-\U0001f54e\U0001f550-\U0001f567\U0001f57a\U0001f595-"
    r"\U0001f596\U0001f5a4\U0001f5fb-\U0001f64f\U0001f680-\U0001f6c5\U0001f6cc\U0001f6d0-\U0001f6d2"
    r"\U0001f6d5-\U0001f6d8\U0001f6dc-\U0001f6df\U0001f6eb-\U0001f6ec\U0001f6f4-\U0001f6fc\U0001f7e0-"
    r"\U0001f7eb\U0001f7f0\U0001f90c-\U0001f93a\U0001f93c-\U0001f945\U0001f947-\U0001f9ff\U0001fa70-"
    r"\U0001fa7c\U0001fa80-\U0001fa8a\U0001fa8e-\U0001fac6\U0001fac8\U0001facd-\U0001fadc\U0001fadf-"
    r"\U0001faea\U0001faef-\U0001faf8](?!\ufe0e)"
)


def has_emoji(value: object) -> bool:
    if isinstance(value, str):
        return bool(EMOJI_PATTERN.search(value))
    if isinstance(value, list):
        return any(has_emoji(item) for item in value)
    if isinstance(value, dict):
        return any(has_emoji(item) for key, item in value.items()
                   if key not in ("id", "uid", "legacyUid", "subjectId"))
    return False


def validate_bank_subjects(subjects: object) -> tuple[list[dict] | None, str | None]:
    if not isinstance(subjects, list) or len(subjects) == 0:
        return None, "题库科目列表不能为空"
    seen_sids: set[str] = set()
    cleaned: list[dict] = []
    for sub in subjects:
        if not isinstance(sub, dict):
            return None, "科目格式错误"
        sid = str(sub.get("id") or "").strip()
        name = str(sub.get("name") or sub.get("title") or "").strip()
        questions = sub.get("questions")
        if not sid or not name or sid in seen_sids:
            return None, f"科目 ID 或名称无效/重复: {sid or name}"
        if not isinstance(questions, list):
            return None, f"科目 {name} 的题目列表格式错误"
        seen_sids.add(sid)
        seen_uids: set[str] = set()
        for q in questions:
            if not isinstance(q, dict):
                return None, f"科目 {name} 包含无效题目对象"
            uid = str(q.get("uid") or "").strip()
            stem = str(q.get("question") or q.get("stem") or "").strip()
            kind = str(q.get("kind") or q.get("type") or "").strip()
            answer = q.get("answer")
            if not uid or uid in seen_uids:
                return None, f"科目 {name} 存在缺失或重复的题目 UID: {uid}"
            if not stem:
                return None, f"题目 {uid} 的题干不能为空"
            if kind not in VALID_QUESTION_KINDS:
                return None, f"题目 {uid} 的题型无效: {kind}"
            if answer is None or (isinstance(answer, str) and not answer.strip()):
                return None, f"题目 {uid} 的答案不能为空"
            seen_uids.add(uid)
        cleaned.append(sub)
    return cleaned, None


def _safe_ts_to_ms(raw: object) -> int:
    try:
        v = int(raw or 0)
    except Exception:
        return 0
    if v <= 0:
        return 0
    return v * 1000 if v < 10_000_000_000 else v


def compute_admin_overview() -> dict:
    global _admin_overview_cache
    now_mono = time.monotonic()
    with _admin_cache_lock:
        cached = _admin_overview_cache[1] if _admin_overview_cache and (now_mono - _admin_overview_cache[0]) < ADMIN_CACHE_TTL else None
    if cached is not None:
        with _db_lock, get_conn() as conn:
            counts = Counter(item["presence"] for item in presence_snapshot(conn, int(time.time())).values())
        return {**cached, "kpis": {**cached["kpis"], "onlineUsers": counts["online"], "awayUsers": counts["away"], "offlineUsers": counts["offline"]}}

    now_sec = int(time.time())
    now_cn = datetime.now(TZ_CN)
    today_str = now_cn.strftime("%Y-%m-%d")
    day_keys = [(now_cn - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(13, -1, -1)]
    day_set = set(day_keys)
    day_active_users: dict[str, set[int]] = {d: set() for d in day_keys}
    day_answers: dict[str, int] = {d: 0 for d in day_keys}
    day_wrongs: dict[str, int] = {d: 0 for d in day_keys}
    hourly_dist = [0] * 24

    seven_days_ago_ms = int((now_sec - 7 * 86400) * 1000)

    with _db_lock, get_conn() as conn:
        user_rows = conn.execute(
            "SELECT id, username, role, is_banned, created_at, last_login_at FROM users"
        ).fetchall()
        active_sessions = int(
            conn.execute("SELECT COUNT(*) AS c FROM sessions WHERE expires_at >= ?", (now_sec,)).fetchone()["c"]
        )
        presence_counts = Counter(item["presence"] for item in presence_snapshot(conn, now_sec).values())
        state_rows = conn.execute(
            "SELECT user_id, progress_json, updated_at FROM user_state"
        ).fetchall()
        bank_row = conn.execute(
            "SELECT version, updated_at, updated_by FROM bank_overrides WHERE id = 1"
        ).fetchone()

    users_by_id: dict[int, dict] = {}
    banned_users = 0
    admin_users = 0
    for r in user_rows:
        uid = int(r["id"])
        is_banned = bool(r["is_banned"])
        role = str(r["role"] or "user")
        if is_banned:
            banned_users += 1
        if role == "admin":
            admin_users += 1
        users_by_id[uid] = {
            "id": uid,
            "username": str(r["username"]),
            "role": role,
            "isBanned": is_banned,
            "lastLoginAt": int(r["last_login_at"] or 0),
        }

    total_answers = 0
    total_correct = 0
    total_wrong = 0
    today_answers = 0
    active_today_users: set[int] = set()
    active_7d_users: set[int] = set()
    dur_sum_ms = 0
    dur_count = 0
    error_tag_dist: dict[str, int] = {t: 0 for t in ("concept", "formula", "misread", "careless")}
    subject_agg: dict[str, dict] = {}
    user_perf: list[dict] = []
    acc_buckets = [
        {"label": "60%以下", "count": 0},
        {"label": "60-69%", "count": 0},
        {"label": "70-79%", "count": 0},
        {"label": "80-89%", "count": 0},
        {"label": "90%+", "count": 0},
    ]

    for row in state_rows:
        user_id = int(row["user_id"])
        try:
            progress_map = json.loads(row["progress_json"])
        except Exception:
            continue
        if not isinstance(progress_map, dict):
            continue

        u_ans = 0
        u_cor = 0
        u_wrg = 0

        for sid, prog in progress_map.items():
            if not isinstance(prog, dict):
                continue
            s_entry = subject_agg.setdefault(
                str(sid),
                {
                    "subjectId": str(sid),
                    "attemptedUsers": 0,
                    "totalAnswers": 0,
                    "correctCount": 0,
                    "wrongCount": 0,
                    "masteredCount": 0,
                },
            )
            answers = prog.get("answers") if isinstance(prog.get("answers"), dict) else {}
            revlog = prog.get("revlog") if isinstance(prog.get("revlog"), list) else []

            if answers or revlog:
                s_entry["attemptedUsers"] += 1

            for rec in answers.values():
                if not isinstance(rec, dict):
                    continue
                status = rec.get("status")
                u_ans += 1
                total_answers += 1
                s_entry["totalAnswers"] += 1
                if status == "correct":
                    u_cor += 1
                    total_correct += 1
                    s_entry["correctCount"] += 1
                    if not rec.get("inWrongBook"):
                        s_entry["masteredCount"] += 1
                elif status in ("wrong", "fuzzy"):
                    u_wrg += 1
                    total_wrong += 1
                    s_entry["wrongCount"] += 1

                tag = rec.get("errorTag")
                if isinstance(tag, str) and tag in error_tag_dist:
                    error_tag_dist[tag] += 1

                dur = rec.get("durationMs")
                if isinstance(dur, (int, float)) and 0 < dur <= 120_000:
                    dur_sum_ms += dur
                    dur_count += 1

                ts_ms = _safe_ts_to_ms(rec.get("updatedAt"))
                if ts_ms > 0:
                    if ts_ms >= seven_days_ago_ms:
                        active_7d_users.add(user_id)
                    dt_cn = datetime.fromtimestamp(ts_ms / 1000, tz=TZ_CN)
                    d_str = dt_cn.strftime("%Y-%m-%d")
                    if d_str == today_str:
                        active_today_users.add(user_id)
                        today_answers += 1
                    hourly_dist[dt_cn.hour] += 1
                    if d_str in day_set:
                        day_active_users[d_str].add(user_id)
                        day_answers[d_str] += 1
                        if status in ("wrong", "fuzzy"):
                            day_wrongs[d_str] += 1

            # Also count historical revlog timestamps for daily trend if not already captured
            if not answers and revlog:
                for entry in revlog:
                    if not isinstance(entry, dict):
                        continue
                    ts_ms = _safe_ts_to_ms(entry.get("reviewedAt"))
                    if ts_ms > 0:
                        if ts_ms >= seven_days_ago_ms:
                            active_7d_users.add(user_id)
                        dt_cn = datetime.fromtimestamp(ts_ms / 1000, tz=TZ_CN)
                        d_str = dt_cn.strftime("%Y-%m-%d")
                        if d_str == today_str:
                            active_today_users.add(user_id)
                        if d_str in day_set:
                            day_active_users[d_str].add(user_id)

        if u_ans > 0:
            acc = round((u_cor / u_ans) * 100)
            if acc < 60:
                acc_buckets[0]["count"] += 1
            elif acc < 70:
                acc_buckets[1]["count"] += 1
            elif acc < 80:
                acc_buckets[2]["count"] += 1
            elif acc < 90:
                acc_buckets[3]["count"] += 1
            else:
                acc_buckets[4]["count"] += 1

            meta = users_by_id.get(user_id)
            if meta:
                user_perf.append(
                    {
                        "id": user_id,
                        "username": meta["username"],
                        "totalAnswers": u_ans,
                        "accuracyPct": acc,
                        "wrongCount": u_wrg,
                        "lastLoginAt": meta["lastLoginAt"],
                    }
                )

    user_perf.sort(key=lambda x: (-x["totalAnswers"], -x["accuracyPct"], x["id"]))
    daily_trend = []
    for d in day_keys:
        ans_c = day_answers[d]
        wrg_c = day_wrongs[d]
        daily_trend.append(
            {
                "date": d,
                "activeUsers": len(day_active_users[d]),
                "answerCount": ans_c,
                "wrongCount": wrg_c,
                "accuracyPct": round(((ans_c - wrg_c) / ans_c) * 100) if ans_c > 0 else 0,
            }
        )

    subject_stats = []
    for s in subject_agg.values():
        t_ans = s["totalAnswers"]
        u_cnt = s["attemptedUsers"]
        subject_stats.append(
            {
                "subjectId": s["subjectId"],
                "attemptedUsers": u_cnt,
                "totalAnswers": t_ans,
                "wrongCount": s["wrongCount"],
                "accuracyPct": round((s["correctCount"] / t_ans) * 100) if t_ans > 0 else 0,
                "masteredCount": s["masteredCount"],
                "avgAnsweredPerUser": round(t_ans / u_cnt, 1) if u_cnt > 0 else 0,
            }
        )
    subject_stats.sort(key=lambda x: (-x["totalAnswers"], x["subjectId"]))

    try:
        db_size = os.path.getsize(DB_PATH)
    except OSError:
        db_size = 0

    pub_cfg = get_public_config_payload()
    payload = {
        "ok": True,
        "kpis": {
            "totalUsers": len(users_by_id),
            "activeToday": len(active_today_users),
            "active7d": len(active_7d_users),
            "bannedUsers": banned_users,
            "adminUsers": admin_users,
            "activeSessions": active_sessions,
            "onlineUsers": presence_counts["online"],
            "awayUsers": presence_counts["away"],
            "offlineUsers": presence_counts["offline"],
            "totalAnswers": total_answers,
            "todayAnswers": today_answers,
            "overallAccuracyPct": round((total_correct / total_answers) * 100) if total_answers > 0 else 0,
            "totalWrong": total_wrong,
            "avgDurationSec": round((dur_sum_ms / dur_count) / 1000, 1) if dur_count > 0 else 0,
            "bankVersion": int(bank_row["version"]) if bank_row else 0,
            "hasBankOverride": bool(bank_row),
            "dbSizeBytes": db_size,
        },
        "dailyTrend": daily_trend,
        "hourlyDistribution": hourly_dist,
        "subjectStats": subject_stats,
        "errorTagDistribution": error_tag_dist,
        "accuracyBuckets": acc_buckets,
        "topActiveUsers": user_perf[:8],
        "health": {
            "walMode": True,
            "allowRegistration": pub_cfg["allowRegistration"],
            "announcementEnabled": pub_cfg["announcement"]["enabled"],
            "uptimeSec": max(0, now_sec - SERVER_STARTED_AT),
            "serverTime": now_sec,
        },
    }
    with _admin_cache_lock:
        _admin_overview_cache = (now_mono, payload)
    return payload


def compute_admin_wrong_rank(subject_id: str = "", limit: int = 100) -> dict:
    with _db_lock, get_conn() as conn:
        rows = conn.execute("SELECT progress_json FROM user_state").fetchall()

    # Key: (subject_id, uid)
    attempted_counts: dict[tuple[str, str], int] = defaultdict(int)
    wrong_counts: dict[tuple[str, str], int] = defaultdict(int)
    wrong_option_counts: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    error_tag_counts: dict[tuple[str, str], Counter[str]] = defaultdict(Counter)
    subject_summary: dict[str, dict] = {}
    error_tag_totals: dict[str, int] = {t: 0 for t in ("concept", "formula", "misread", "careless")}
    total_users = 0

    for row in rows:
        try:
            progress_map = json.loads(row["progress_json"])
        except Exception:
            continue
        if not isinstance(progress_map, dict):
            continue

        user_counted = False
        for sid, prog in progress_map.items():
            if not isinstance(prog, dict):
                continue
            sid_str = str(sid)
            answers = prog.get("answers") if isinstance(prog.get("answers"), dict) else {}
            revlog = prog.get("revlog") if isinstance(prog.get("revlog"), list) else []
            if not answers and not revlog:
                continue

            s_sum = subject_summary.setdefault(
                sid_str,
                {"subjectId": sid_str, "wrongQuestions": 0, "totalWrongUsers": 0, "totalAttempts": 0},
            )
            if not subject_id or subject_id == sid_str:
                user_counted = True

            u_att: set[str] = set()
            u_wrg: set[str] = set()

            for uid, rec in answers.items():
                if not isinstance(rec, dict):
                    continue
                uid_str = str(uid)
                u_att.add(uid_str)
                status = rec.get("status")
                is_wrong_now = (
                    status in ("wrong", "fuzzy")
                    or rec.get("inWrongBook") is True
                    or rec.get("confidence") == "guess"
                )
                if is_wrong_now:
                    u_wrg.add(uid_str)
                if status in ("wrong", "fuzzy"):
                    opt = _normalize_wrong_option(rec.get("userAnswer"))
                    if opt:
                        wrong_option_counts[(sid_str, uid_str)][opt] += 1
                tag = rec.get("errorTag")
                if isinstance(tag, str) and tag in VALID_ERROR_TAGS:
                    error_tag_counts[(sid_str, uid_str)][tag] += 1
                    if not subject_id or subject_id == sid_str:
                        error_tag_totals[tag] += 1

            for entry in revlog:
                if not isinstance(entry, dict):
                    continue
                uid_raw = entry.get("uid")
                if not uid_raw:
                    continue
                uid_str = str(uid_raw)
                u_att.add(uid_str)
                if entry.get("status") == "wrong":
                    u_wrg.add(uid_str)

            s_sum["totalAttempts"] += len(u_att)
            s_sum["totalWrongUsers"] += len(u_wrg)

            for uid_str in u_att:
                attempted_counts[(sid_str, uid_str)] += 1
            for uid_str in u_wrg:
                wrong_counts[(sid_str, uid_str)] += 1

        if user_counted:
            total_users += 1

    seen_subject_q: dict[str, int] = defaultdict(int)
    items: list[dict] = []
    for (sid_str, uid_str), w_cnt in wrong_counts.items():
        if w_cnt < 1:
            continue
        seen_subject_q[sid_str] += 1
        if subject_id and sid_str != subject_id:
            continue
        a_cnt = max(w_cnt, attempted_counts.get((sid_str, uid_str), w_cnt))
        w_score = wilson_lower_bound(w_cnt, a_cnt)
        item: dict = {
            "subjectId": sid_str,
            "uid": uid_str,
            "attemptedUsers": a_cnt,
            "wrongUsers": w_cnt,
            "errorRate": round((w_cnt / a_cnt) * 100),
            "wilsonScore": round(w_score, 4),
        }
        opt_counter = wrong_option_counts.get((sid_str, uid_str))
        if opt_counter:
            total_opts = sum(opt_counter.values())
            top_opt, top_opt_cnt = opt_counter.most_common(1)[0]
            if total_opts > 0:
                item["topWrongOption"] = top_opt
                item["topWrongOptionPct"] = round((top_opt_cnt / total_opts) * 100)
        tag_counter = error_tag_counts.get((sid_str, uid_str))
        if tag_counter:
            item["topErrorTag"] = tag_counter.most_common(1)[0][0]
            item["errorTagBreakdown"] = dict(tag_counter)
        items.append(item)

    for sid_str, cnt in seen_subject_q.items():
        if sid_str in subject_summary:
            subject_summary[sid_str]["wrongQuestions"] = cnt

    items.sort(key=lambda x: (-x["wilsonScore"], -x["wrongUsers"], -x["errorRate"], x["subjectId"], x["uid"]))
    bounded_limit = max(1, min(500, int(limit or 100)))
    items = items[:bounded_limit]
    for idx, item in enumerate(items, start=1):
        item["rank"] = idx

    return {
        "ok": True,
        "subjectId": subject_id,
        "totalUsers": total_users,
        "items": items,
        "subjectErrorSummary": sorted(
            subject_summary.values(),
            key=lambda x: (-x["totalWrongUsers"], -x["wrongQuestions"], x["subjectId"]),
        ),
        "errorTagTotals": error_tag_totals,
        "generatedAt": int(time.time() * 1000),
    }


def compute_crowd_wrong(subject_id: str) -> dict:
    """Aggregate anonymous per-subject error-prone statistics across all users."""
    now_mono = time.monotonic()
    with _crowd_lock:
        cached = _crowd_cache.get(subject_id)
        if cached and (now_mono - cached[0]) < CROWD_CACHE_TTL:
            return cached[1]

    with _db_lock, get_conn() as conn:
        rows = conn.execute("SELECT progress_json FROM user_state").fetchall()

    total_users = 0
    attempted_counts: dict[str, int] = defaultdict(int)
    wrong_counts: dict[str, int] = defaultdict(int)
    wrong_option_counts: dict[str, Counter[str]] = defaultdict(Counter)
    error_tag_counts: dict[str, Counter[str]] = defaultdict(Counter)

    for row in rows:
        try:
            progress_map = json.loads(row["progress_json"])
        except Exception:
            continue
        if not isinstance(progress_map, dict):
            continue
        prog = progress_map.get(subject_id)
        if not isinstance(prog, dict):
            continue

        answers = prog.get("answers") if isinstance(prog.get("answers"), dict) else {}
        revlog = prog.get("revlog") if isinstance(prog.get("revlog"), list) else []

        user_attempted: set[str] = set()
        user_wrong: set[str] = set()
        user_has_activity = False

        for uid, rec in answers.items():
            if not isinstance(rec, dict):
                continue
            uid_str = str(uid)
            user_attempted.add(uid_str)
            user_has_activity = True
            status = rec.get("status")
            is_wrong_now = (
                status in ("wrong", "fuzzy")
                or rec.get("inWrongBook") is True
                or rec.get("confidence") == "guess"
            )
            if is_wrong_now:
                user_wrong.add(uid_str)
            if status in ("wrong", "fuzzy"):
                opt = _normalize_wrong_option(rec.get("userAnswer"))
                if opt:
                    wrong_option_counts[uid_str][opt] += 1
            tag = rec.get("errorTag")
            if isinstance(tag, str) and tag in VALID_ERROR_TAGS:
                error_tag_counts[uid_str][tag] += 1

        for entry in revlog:
            if not isinstance(entry, dict):
                continue
            uid_raw = entry.get("uid")
            if not uid_raw:
                continue
            uid_str = str(uid_raw)
            user_attempted.add(uid_str)
            user_has_activity = True
            if entry.get("status") == "wrong":
                user_wrong.add(uid_str)

        if user_has_activity:
            total_users += 1
        for uid_str in user_attempted:
            attempted_counts[uid_str] += 1
        for uid_str in user_wrong:
            wrong_counts[uid_str] += 1

    items: list[dict] = []
    for uid_str, w_cnt in wrong_counts.items():
        if w_cnt < 1:
            continue
        a_cnt = max(w_cnt, attempted_counts.get(uid_str, w_cnt))
        w_score = wilson_lower_bound(w_cnt, a_cnt)
        item: dict = {
            "uid": uid_str,
            "attemptedUsers": a_cnt,
            "wrongUsers": w_cnt,
            "errorRate": round((w_cnt / a_cnt) * 100),
            "wilsonScore": round(w_score, 4),
        }
        opt_counter = wrong_option_counts.get(uid_str)
        if opt_counter:
            total_opts = sum(opt_counter.values())
            top_opt, top_opt_cnt = opt_counter.most_common(1)[0]
            if total_opts > 0:
                item["topWrongOption"] = top_opt
                item["topWrongOptionPct"] = round((top_opt_cnt / total_opts) * 100)
        tag_counter = error_tag_counts.get(uid_str)
        if tag_counter:
            item["topErrorTag"] = tag_counter.most_common(1)[0][0]
        items.append(item)

    items.sort(key=lambda x: (-x["wilsonScore"], -x["wrongUsers"], -x["errorRate"], x["uid"]))
    for idx, item in enumerate(items, start=1):
        item["rank"] = idx

    payload = {
        "ok": True,
        "subjectId": subject_id,
        "totalUsers": total_users,
        "items": items,
        "generatedAt": int(time.time() * 1000),
    }
    with _crowd_lock:
        _crowd_cache[subject_id] = (now_mono, payload)
    return payload


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db() -> None:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with _db_lock, get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at INTEGER NOT NULL,
                created_at INTEGER NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS presence_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                last_seen_at INTEGER NOT NULL,
                last_activity_at INTEGER NOT NULL,
                FOREIGN KEY (token_hash) REFERENCES sessions(token_hash) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS presence_sessions_user ON presence_sessions(user_id, last_seen_at);
            CREATE TABLE IF NOT EXISTS presence_users (
                user_id INTEGER PRIMARY KEY,
                started_at INTEGER NOT NULL,
                last_seen_at INTEGER NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS user_state (
                user_id INTEGER PRIMARY KEY,
                progress_json TEXT NOT NULL,
                prefs_json TEXT NOT NULL,
                custom_subjects_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS bank_overrides (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                subjects_json TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                updated_at INTEGER NOT NULL,
                updated_by TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS system_config (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS admin_audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                admin_id INTEGER NOT NULL,
                admin_name TEXT NOT NULL,
                action TEXT NOT NULL,
                target TEXT NOT NULL,
                detail_json TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            """
        )
        _ensure_column(conn, "users", "role", "TEXT NOT NULL DEFAULT 'user'")
        _ensure_column(conn, "users", "is_banned", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "users", "last_login_at", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "users", "admin_note", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "real_name", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "user_state", "account_reset_at", "INTEGER NOT NULL DEFAULT 0")

        # Optional env-based admin bootstrap (never hardcode plaintext passwords in source).
        admin_user = os.environ.get("TIKU_ADMIN_USER", "").strip()
        admin_pw = os.environ.get("TIKU_ADMIN_PASSWORD", "")
        if admin_user and admin_pw:
            now = int(time.time())
            pw_hash = hash_password(admin_pw)
            existing = conn.execute("SELECT id FROM users WHERE username = ?", (admin_user,)).fetchone()
            if existing:
                uid = int(existing["id"])
                conn.execute(
                    "UPDATE users SET password_hash = ?, role = 'admin', is_banned = 0 WHERE id = ?",
                    (pw_hash, uid),
                )
            else:
                cur = conn.execute(
                    "INSERT INTO users(username, password_hash, role, is_banned, created_at, last_login_at) VALUES (?, ?, 'admin', 0, ?, 0)",
                    (admin_user, pw_hash, now),
                )
                uid = int(cur.lastrowid)
            conn.execute(
                """
                INSERT OR IGNORE INTO user_state(user_id, progress_json, prefs_json, custom_subjects_json, updated_at)
                VALUES (?, '{}', 'null', '[]', ?)
                """,
                (uid, now),
            )


def presence_snapshot(conn: sqlite3.Connection, now: int, user_id: int | None = None) -> dict[int, dict]:
    params = (now - PRESENCE_TIMEOUT, now) if user_id is None else (now - PRESENCE_TIMEOUT, now, user_id, user_id)
    live_filter = "" if user_id is None else " AND p.user_id = ?"
    user_filter = "" if user_id is None else "WHERE u.id = ?"
    rows = conn.execute(
        f"""
        WITH live AS (
            SELECT p.user_id, MAX(p.last_seen_at) AS seen, MAX(p.last_activity_at) AS activity
            FROM presence_sessions p
            JOIN sessions s ON s.token_hash = p.token_hash
            WHERE p.last_seen_at > ? AND s.expires_at >= ? {live_filter}
            GROUP BY p.user_id
        )
        SELECT u.id, u.is_banned, p.started_at, p.last_seen_at, live.seen, live.activity
        FROM users u
        LEFT JOIN presence_users p ON p.user_id = u.id
        LEFT JOIN live ON live.user_id = u.id
        {user_filter}
        """,
        params,
    ).fetchall()
    result = {}
    for row in rows:
        started = int(row["started_at"] or 0)
        seen = int(row["last_seen_at"] or 0)
        active = not row["is_banned"] and row["seen"] is not None
        status = "offline"
        if active:
            status = "online" if int(row["activity"] or 0) > now - PRESENCE_IDLE else "away"
        result[int(row["id"])] = {
            "presence": status,
            "onlineSince": started if active else 0,
            "lastOnlineAt": seen,
            "lastOnlineDurationSec": max(0, seen - started) if started else 0,
            "onlineDurationSec": max(0, now - started) if active and started else 0,
            "heartbeatExpiresAt": int(row["seen"] or 0) + PRESENCE_TIMEOUT if active else 0,
            "activityExpiresAt": int(row["activity"] or 0) + PRESENCE_IDLE if active else 0,
        }
    return result


def record_presence(conn: sqlite3.Connection, token_hash: str, user_id: int, active: bool, now: int) -> dict | None:
    session = conn.execute(
        """
        SELECT s.user_id FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at >= ? AND u.is_banned = 0
        """, (token_hash, now),
    ).fetchone()
    if not session or int(session["user_id"]) != user_id:
        return None
    prior = conn.execute(
        "SELECT last_seen_at, last_activity_at FROM presence_sessions WHERE token_hash = ?",
        (token_hash,),
    ).fetchone()
    if prior and int(prior["last_seen_at"]) > now - PRESENCE_MIN_INTERVAL and (
        not active or int(prior["last_activity_at"]) > now - PRESENCE_MIN_INTERVAL
    ):
        return presence_snapshot(conn, now, user_id)[user_id]
    existing = presence_snapshot(conn, now, user_id)[user_id]
    started = existing["onlineSince"] or now
    activity = now if active else int(prior["last_activity_at"] or 0) if prior else 0
    conn.execute(
        """
        INSERT INTO presence_sessions(token_hash, user_id, last_seen_at, last_activity_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(token_hash) DO UPDATE SET
            last_seen_at = excluded.last_seen_at, last_activity_at = excluded.last_activity_at
        """, (token_hash, user_id, now, activity),
    )
    conn.execute(
        """
        INSERT INTO presence_users(user_id, started_at, last_seen_at) VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            started_at = excluded.started_at, last_seen_at = excluded.last_seen_at
        """, (user_id, started, now),
    )
    return presence_snapshot(conn, now, user_id)[user_id]


def revoke_sessions(conn: sqlite3.Connection, now: int, *, token_hash: str | None = None,
                    user_id: int | None = None) -> None:
    if token_hash is not None:
        row = conn.execute("SELECT user_id FROM sessions WHERE token_hash = ?", (token_hash,)).fetchone()
        if not row:
            return
        user_id = int(row["user_id"])
    if user_id is None:
        return
    before = presence_snapshot(conn, now, user_id).get(user_id, {})
    if token_hash is not None:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
    else:
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    after = presence_snapshot(conn, now, user_id).get(user_id, {})
    if before.get("onlineSince") and not after.get("onlineSince"):
        conn.execute("UPDATE presence_users SET last_seen_at = ? WHERE user_id = ?", (now, user_id))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return f"scrypt${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_hex, dk_hex = stored.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
        dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
        return hmac.compare_digest(dk, expected)
    except Exception:
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def is_allowed_origin(origin: str | None, referer: str | None) -> bool:
    """Allow same-origin production host, localhost/127.0.0.1 dev hosts, or absent headers."""
    origin_val = (origin or "").strip()
    referer_val = (referer or "").strip()
    if not origin_val and not referer_val:
        return True
    candidate = origin_val if origin_val else referer_val
    try:
        parsed = urlparse(candidate)
        scheme = parsed.scheme.lower()
        hostname = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        return False
    if ALLOWED_PROD_HOST and scheme == "https" and hostname == ALLOWED_PROD_HOST and port in (None, 443):
        return True
    if scheme == "http" and hostname in LOCAL_HOSTS:
        return True
    return False


def emit_write_log(
    method: str,
    path: str,
    status: int,
    user_id: int | None,
    nbytes: int,
    ms: float,
) -> dict:
    entry: dict = {
        "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "method": method,
        "path": path,
        "status": status,
        "user_id": user_id,
        "bytes": nbytes,
        "ms": round(ms, 2),
    }
    if nbytes > LARGE_PAYLOAD_BYTES:
        entry["warn"] = "large_payload"
    print(json.dumps(entry, ensure_ascii=False), file=sys.stderr, flush=True)
    return entry


def check_rate_limit(ip: str, limit: int = 25, window_sec: int = 300) -> bool:
    now = time.time()
    with _rate_lock:
        bucket = [t for t in _rate_buckets[ip] if now - t < window_sec]
        if len(bucket) >= limit:
            _rate_buckets[ip] = bucket
            return False
        bucket.append(now)
        _rate_buckets[ip] = bucket
        return True


@lru_cache(maxsize=1)
def read_local_bank(path: str, modified_ns: int) -> list:
    with open(path, encoding="utf-8") as stream:
        return json.load(stream)


def load_browse_bank(conn: sqlite3.Connection) -> list:
    row = conn.execute("SELECT subjects_json FROM bank_overrides WHERE id = 1").fetchone()
    if row:
        try:
            bank = json.loads(row["subjects_json"])
            if isinstance(bank, list):
                return bank
        except (TypeError, ValueError):
            pass
    directory = os.path.dirname(os.path.abspath(__file__))
    paths = [os.path.join(directory, "subjects.json"), os.path.join(directory, "..", "src", "data", "subjects.json")]
    for path in paths:
        try:
            bank = read_local_bank(path, os.stat(path).st_mtime_ns)
            if isinstance(bank, list):
                return bank
        except (OSError, ValueError):
            continue
    return []


def merge_browse_progress(srv: dict, cli: dict, questions: list | None = None) -> dict | None:
    reset_at = max(int(srv.get("hardResetAt") or 0), int(cli.get("hardResetAt") or 0))
    seen: set[str] = set()
    candidates: dict[str, set[str]] = defaultdict(set)
    old_paths: list[list[str]] = []
    for source in (srv, cli):
        if int(source.get("hardResetAt") or 0) != reset_at:
            continue
        browse = source.get("browse")
        if not isinstance(browse, dict):
            continue
        raw_seen = browse.get("seen")
        if not isinstance(raw_seen, list) or len(raw_seen) > 20000:
            continue
        path = list(dict.fromkeys(uid for uid in raw_seen if isinstance(uid, str) and 0 < len(uid) <= 256))
        old_paths.append(path)
        seen.update(path)
        targets = browse.get("targets")
        if not isinstance(targets, dict) or len(targets) > 2000:
            continue
        local_seen = set(path)
        for scope, uid in targets.items():
            if (isinstance(scope, str) and (scope == "all" or scope.startswith("section:"))
                    and len(scope) <= 512 and isinstance(uid, str) and uid in local_seen):
                candidates[scope].add(uid)
    if not seen:
        return None
    if questions is None:
        # Without a matching bank, preserve validated UIDs until a bank is available.
        return {"seen": sorted(seen), "targets": {scope: max(uids) for scope, uids in sorted(candidates.items())}}

    ordered = [q["uid"] for q in questions if isinstance(q, dict) and isinstance(q.get("uid"), str)]
    aliases = {q["legacyUid"]: q["uid"] for q in questions if isinstance(q, dict)
               and isinstance(q.get("legacyUid"), str) and isinstance(q.get("uid"), str)}
    seen = {aliases.get(uid, uid) for uid in seen}.intersection(ordered)
    if not seen:
        return None
    scopes: dict[str, list[str]] = {"all": ordered}
    for q in questions:
        if isinstance(q, dict) and isinstance(q.get("uid"), str) and isinstance(q.get("section"), str):
            scopes.setdefault("section:" + q["section"], []).append(q["uid"])

    merged_targets: dict[str, str] = {}
    for scope, uids in scopes.items():
        positions = {uid: i for i, uid in enumerate(uids)}
        target_index = -1
        for candidate in candidates.get(scope, set()):
            mapped = aliases.get(candidate, candidate)
            if mapped in positions and mapped in seen:
                target_index = max(target_index, positions[mapped])
                continue
            # Deleted targets fall back to the nearest surviving, previously seen UID.
            for path in old_paths:
                if candidate not in path:
                    continue
                for old_uid in reversed(path[:path.index(candidate)]):
                    uid = aliases.get(old_uid, old_uid)
                    if uid in positions and uid in seen:
                        target_index = max(target_index, positions[uid])
                        break
        while target_index + 1 < len(uids) and uids[target_index + 1] in seen:
            target_index += 1
        if target_index >= 0:
            merged_targets[scope] = uids[target_index]
    return {"seen": [uid for uid in ordered if uid in seen], "targets": merged_targets}


def merge_subject_progress(srv: dict, cli: dict, questions: list | None = None) -> dict:
    """Field-level LWW-v4 merge with tombstones, revlog append-only merge, smartDecks, sequenceUid isolation, and round archiving."""
    srv_hard = int(srv.get("hardResetAt") or 0)
    cli_hard = int(cli.get("hardResetAt") or 0)
    hard_reset_at = max(srv_hard, cli_hard)

    srv_cleared = max(int(srv.get("clearedAt") or 0), srv_hard)
    cli_cleared = max(int(cli.get("clearedAt") or 0), cli_hard)
    cleared_at = max(srv_cleared, cli_cleared)

    # Merge per-question tombstones (partial section resets)
    srv_tombs = srv.get("tombstones") if isinstance(srv.get("tombstones"), dict) else {}
    cli_tombs = cli.get("tombstones") if isinstance(cli.get("tombstones"), dict) else {}
    merged_tombs: dict[str, int] = {}
    for uid in set(srv_tombs.keys()) | set(cli_tombs.keys()):
        ts = max(int(srv_tombs.get(uid) or 0), int(cli_tombs.get(uid) or 0))
        if ts >= cleared_at:
            merged_tombs[uid] = ts

    # Merge answers honoring both clearedAt and per-question tombstones
    merged_answers: dict[str, dict] = {}
    srv_ans = srv.get("answers") if isinstance(srv.get("answers"), dict) else {}
    cli_ans = cli.get("answers") if isinstance(cli.get("answers"), dict) else {}

    for uid in set(srv_ans.keys()) | set(cli_ans.keys()):
        cutoff = max(cleared_at, merged_tombs.get(uid, 0))
        a = srv_ans.get(uid) if isinstance(srv_ans.get(uid), dict) else None
        b = cli_ans.get(uid) if isinstance(cli_ans.get(uid), dict) else None
        if a and int(a.get("updatedAt") or 0) < cutoff:
            a = None
        if b and int(b.get("updatedAt") or 0) < cutoff:
            b = None
        if a and b:
            merged_answers[uid] = b if int(b.get("updatedAt") or 0) >= int(a.get("updatedAt") or 0) else a
        elif b:
            merged_answers[uid] = b
        elif a:
            merged_answers[uid] = a

    srv_bm_ts = int(srv.get("bookmarksUpdatedAt") or 0)
    cli_bm_ts = int(cli.get("bookmarksUpdatedAt") or 0)
    srv_bm = srv.get("bookmarks") if isinstance(srv.get("bookmarks"), list) else []
    cli_bm = cli.get("bookmarks") if isinstance(cli.get("bookmarks"), list) else []
    if cli_bm_ts >= srv_bm_ts:
        merged_bm = list(dict.fromkeys(cli_bm))
        bm_ts = cli_bm_ts
    else:
        merged_bm = list(dict.fromkeys(srv_bm))
        bm_ts = srv_bm_ts

    # Exam history deduplicated by id, newest first, max 30 (drop pre-hardReset)
    # When both sides share an id, prefer status == "complete" over "pending_review"
    srv_exams = srv.get("examHistory") if isinstance(srv.get("examHistory"), list) else []
    cli_exams = cli.get("examHistory") if isinstance(cli.get("examHistory"), list) else []
    exam_by_id: dict[str, dict] = {}
    for ex in srv_exams + cli_exams:
        if isinstance(ex, dict) and ex.get("id"):
            if int(ex.get("finishedAt") or 0) >= hard_reset_at:
                ex_id = str(ex["id"])
                existing = exam_by_id.get(ex_id)
                if existing is None:
                    exam_by_id[ex_id] = ex
                else:
                    ex_complete = ex.get("status") == "complete"
                    existing_complete = existing.get("status") == "complete"
                    if existing_complete and not ex_complete:
                        continue
                    exam_by_id[ex_id] = ex
    merged_exams = sorted(
        exam_by_id.values(),
        key=lambda x: int(x.get("finishedAt") or 0),
        reverse=True,
    )[:30]

    # Append-only deduplicated revlog merge by id, sorted chronologically, latest 5000
    srv_revlog = srv.get("revlog") if isinstance(srv.get("revlog"), list) else []
    cli_revlog = cli.get("revlog") if isinstance(cli.get("revlog"), list) else []
    revlog_by_id: dict[str, dict] = {}
    for entry in srv_revlog + cli_revlog:
        if isinstance(entry, dict) and entry.get("id"):
            if int(entry.get("reviewedAt") or 0) >= hard_reset_at:
                revlog_by_id[str(entry["id"])] = entry
    merged_revlog = sorted(
        revlog_by_id.values(),
        key=lambda x: int(x.get("reviewedAt") or 0),
    )[-5000:]

    # smartDecks deduplicated by id (client wins on same id)
    srv_decks = srv.get("smartDecks") if isinstance(srv.get("smartDecks"), list) else []
    cli_decks = cli.get("smartDecks") if isinstance(cli.get("smartDecks"), list) else []
    decks_by_id: dict[str, dict] = {}
    for deck in srv_decks + cli_decks:
        if isinstance(deck, dict) and deck.get("id"):
            decks_by_id[str(deck["id"])] = deck
    merged_decks = list(decks_by_id.values())

    # Round & roundHistory merge
    if cli_hard > srv_hard:
        merged_round = max(1, int(cli.get("round") or 1))
        raw_rh = cli.get("roundHistory") if isinstance(cli.get("roundHistory"), list) else []
    elif srv_hard > cli_hard:
        merged_round = max(1, int(srv.get("round") or 1))
        raw_rh = srv.get("roundHistory") if isinstance(srv.get("roundHistory"), list) else []
    else:
        merged_round = max(1, int(srv.get("round") or 1), int(cli.get("round") or 1))
        s_rh = srv.get("roundHistory") if isinstance(srv.get("roundHistory"), list) else []
        c_rh = cli.get("roundHistory") if isinstance(cli.get("roundHistory"), list) else []
        raw_rh = s_rh + c_rh

    rh_by_key: dict[str, dict] = {}
    for rh in raw_rh:
        if isinstance(rh, dict) and rh.get("finishedAt") and int(rh.get("finishedAt") or 0) >= hard_reset_at:
            key = f"{rh.get('round')}-{rh.get('finishedAt')}"
            rh_by_key[key] = rh
    merged_rh = sorted(rh_by_key.values(), key=lambda x: int(x.get("finishedAt") or 0), reverse=True)[:20]

    # Isolated sequence mode cursor
    srv_seq_ts = int(srv.get("sequenceUpdatedAt") or 0)
    cli_seq_ts = int(cli.get("sequenceUpdatedAt") or 0)
    if cli_cleared > srv_cleared:
        seq_uid = cli.get("sequenceUid")
        seq_ts = cli_seq_ts
    elif srv_cleared > cli_cleared:
        seq_uid = srv.get("sequenceUid")
        seq_ts = srv_seq_ts
    elif cli_seq_ts >= srv_seq_ts:
        seq_uid = cli.get("sequenceUid") or srv.get("sequenceUid")
        seq_ts = max(cli_seq_ts, srv_seq_ts)
    else:
        seq_uid = srv.get("sequenceUid") or cli.get("sequenceUid")
        seq_ts = srv_seq_ts

    # General lastUid
    srv_last_ts = int(srv.get("lastUidUpdatedAt") or 0)
    cli_last_ts = int(cli.get("lastUidUpdatedAt") or 0)
    if cli_cleared > srv_cleared:
        last_uid = cli.get("lastUid")
        last_ts = cli_last_ts
    elif cli_last_ts >= srv_last_ts:
        last_uid = cli.get("lastUid") or srv.get("lastUid")
        last_ts = max(cli_last_ts, srv_last_ts)
    else:
        last_uid = srv.get("lastUid") or cli.get("lastUid")
        last_ts = srv_last_ts

    out = {
        "answers": merged_answers,
        "bookmarks": merged_bm,
        "bookmarksUpdatedAt": bm_ts,
        "examHistory": merged_exams,
        "round": merged_round,
        "roundHistory": merged_rh,
    }
    if merged_tombs:
        out["tombstones"] = merged_tombs
    if merged_revlog:
        out["revlog"] = merged_revlog
    if merged_decks:
        out["smartDecks"] = merged_decks
    if seq_uid:
        out["sequenceUid"] = seq_uid
        out["sequenceUpdatedAt"] = seq_ts
    if last_uid:
        out["lastUid"] = last_uid
        out["lastUidUpdatedAt"] = last_ts
    if cleared_at > 0:
        out["clearedAt"] = cleared_at
    if hard_reset_at > 0:
        out["hardResetAt"] = hard_reset_at
    browse = merge_browse_progress(srv, cli, questions)
    if browse:
        out["browse"] = browse
    return out


def merge_user_state(
    srv_progress: dict,
    srv_prefs: dict | None,
    srv_custom: list,
    cli_progress: dict,
    cli_prefs: dict | None,
    cli_custom: list,
    base_bank: list | None = None,
    account_reset_at: int = 0,
) -> tuple[dict, dict | None, list]:
    custom_by_id: dict[str, dict] = {}
    for item in (srv_custom or []) + (cli_custom or []):
        if isinstance(item, dict) and item.get("id"):
            custom_by_id[str(item["id"])] = item
    merged_custom = list(custom_by_id.values())
    questions_by_id = {
        str(item["id"]): item["questions"] for item in (base_bank or []) + merged_custom
        if isinstance(item, dict) and item.get("id") and isinstance(item.get("questions"), list)
    }
    merged_progress: dict[str, dict] = {}
    for sid in set(srv_progress.keys()) | set(cli_progress.keys()):
        s_val = srv_progress.get(sid) if isinstance(srv_progress.get(sid), dict) else {}
        c_val = cli_progress.get(sid) if isinstance(cli_progress.get(sid), dict) else {}
        if account_reset_at > int(s_val.get("hardResetAt") or 0):
            s_val = {"hardResetAt": account_reset_at, "clearedAt": account_reset_at,
                     "bookmarksUpdatedAt": account_reset_at}
        merged_progress[sid] = merge_subject_progress(s_val, c_val, questions_by_id.get(sid))

    merged_prefs = None
    if isinstance(srv_prefs, dict) or isinstance(cli_prefs, dict):
        merged_prefs = {**(srv_prefs or {}), **(cli_prefs or {})}

    return merged_progress, merged_prefs, merged_custom


class TikuHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        return

    def _client_ip(self) -> str:
        return self.headers.get("X-Real-IP") or self.client_address[0]

    def _send_json(self, code: int, payload: dict, extra_headers: list[tuple[str, str]] | None = None) -> None:
        self._last_status = code
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _init_write_ctx(self) -> float:
        self._last_status = 0
        self._req_user_id = None
        try:
            raw_len = int(self.headers.get("Content-Length", "0"))
            self._req_bytes = raw_len if raw_len > 0 else 0
        except ValueError:
            self._req_bytes = 0
        return time.monotonic()

    def _check_origin(self) -> bool:
        if is_allowed_origin(self.headers.get("Origin"), self.headers.get("Referer")):
            return True
        self._send_json(403, {"ok": False, "error": "forbidden_origin"}, [("Connection", "close")])
        return False

    def _read_json(self) -> tuple[dict | None, str | None]:
        raw_len = self.headers.get("Content-Length", "0")
        try:
            length = int(raw_len)
        except ValueError:
            return None, "无效的 Content-Length"
        if length > 0:
            self._req_bytes = length
        if length < 0 or length > MAX_BODY_BYTES:
            return None, "请求体过大（上限 5MB）"
        if length == 0:
            return {}, None
        try:
            raw = self.rfile.read(length)
            self._req_bytes = len(raw)
            data = json.loads(raw.decode("utf-8"))
            if not isinstance(data, dict):
                return None, "JSON 根节点必须是对象"
            return data, None
        except Exception:
            return None, "JSON 解析失败"

    def _get_session_token(self) -> str | None:
        raw_cookie = self.headers.get("Cookie", "")
        if not raw_cookie:
            return None
        cookie = SimpleCookie()
        try:
            cookie.load(raw_cookie)
        except Exception:
            return None
        morsel = cookie.get(COOKIE_NAME)
        return morsel.value if morsel else None

    def _get_current_user(self) -> dict | None:
        token = self._get_session_token()
        if not token:
            return None
        t_hash = hash_token(token)
        now = int(time.time())
        with _db_lock, get_conn() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.username, u.real_name, u.role, u.is_banned, s.expires_at
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ?
                """,
                (t_hash,),
            ).fetchone()
            if not row:
                return None
            if int(row["expires_at"]) < now:
                conn.execute("DELETE FROM sessions WHERE token_hash = ?", (t_hash,))
                return None
            if int(row["is_banned"] or 0) == 1:
                conn.execute("DELETE FROM sessions WHERE user_id = ?", (int(row["id"]),))
                return None
            user = {
                "id": int(row["id"]),
                "username": str(row["username"]),
                "realName": str(row["real_name"]),
                "role": str(row["role"] or "user"),
                "isBanned": False,
            }
            self._req_user_id = user["id"]
            return user

    def _require_admin(self) -> dict | None:
        user = self._get_current_user()
        if not user:
            self._send_json(401, {"error": "未登录"})
            return None
        if user.get("role") != "admin":
            self._send_json(403, {"error": "仅管理员可访问此功能"})
            return None
        return user

    def _send_binary_file(self, filepath: str, filename: str) -> None:
        size = os.path.getsize(filepath)
        self._last_status = 200
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with open(filepath, "rb") as f:
            while True:
                chunk = f.read(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def _make_session_cookie(self, token: str, max_age: int = SESSION_TTL) -> tuple[str, str]:
        val = f"{COOKIE_NAME}={token}; HttpOnly; Secure; SameSite=Lax; Path=/bi/; Max-Age={max_age}"
        return ("Set-Cookie", val)

    def _create_session(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        with _db_lock, get_conn() as conn:
            conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
            conn.execute(
                "INSERT INTO sessions(token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
                (hash_token(token), user_id, now + SESSION_TTL, now),
            )
        return token

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/api/health":
            return self._send_json(200, {"ok": True, "merge": "lww-v4"})

        if path == "/api/public/config":
            return self._send_json(200, get_public_config_payload())

        if path == "/api/bank":
            return self._send_json(200, get_cloud_bank_payload(include_subjects=True))

        if path == "/api/admin/overview":
            if not self._require_admin():
                return
            return self._send_json(200, compute_admin_overview())

        if path == "/api/admin/wrong-rank":
            if not self._require_admin():
                return
            qs = parse_qs(parsed.query)
            subject_id = (qs.get("subjectId") or [""])[0].strip()
            try:
                limit = int((qs.get("limit") or ["100"])[0])
            except ValueError:
                limit = 100
            return self._send_json(200, compute_admin_wrong_rank(subject_id, limit))

        if path == "/api/admin/bank":
            if not self._require_admin():
                return
            return self._send_json(200, get_cloud_bank_payload(include_subjects=True))

        if path == "/api/admin/system":
            if not self._require_admin():
                return
            cfg = get_public_config_payload()
            try:
                db_size = os.path.getsize(DB_PATH)
            except OSError:
                db_size = 0
            now_sec = int(time.time())
            with _db_lock, get_conn() as conn:
                u_cnt = int(conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"])
                s_cnt = int(conn.execute("SELECT COUNT(*) AS c FROM sessions WHERE expires_at >= ?", (now_sec,)).fetchone()["c"])
                log_cnt = int(conn.execute("SELECT COUNT(*) AS c FROM admin_audit_logs").fetchone()["c"])
            return self._send_json(
                200,
                {
                    "ok": True,
                    "allowRegistration": cfg["allowRegistration"],
                    "announcement": cfg["announcement"],
                    "stats": {
                        "dbSizeBytes": db_size,
                        "totalUsers": u_cnt,
                        "activeSessions": s_cnt,
                        "auditLogCount": log_cnt,
                        "uptimeSec": max(0, now_sec - SERVER_STARTED_AT),
                        "serverTime": now_sec,
                    },
                },
            )

        if path == "/api/admin/audit-logs":
            if not self._require_admin():
                return
            qs = parse_qs(parsed.query)
            action_filter = (qs.get("action") or [""])[0].strip()
            try:
                limit = max(1, min(300, int((qs.get("limit") or ["100"])[0])))
            except ValueError:
                limit = 100
            with _db_lock, get_conn() as conn:
                if action_filter:
                    rows = conn.execute(
                        """
                        SELECT id, admin_id, admin_name, action, target, detail_json, created_at
                        FROM admin_audit_logs
                        WHERE action = ?
                        ORDER BY id DESC
                        LIMIT ?
                        """,
                        (action_filter, limit),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """
                        SELECT id, admin_id, admin_name, action, target, detail_json, created_at
                        FROM admin_audit_logs
                        ORDER BY id DESC
                        LIMIT ?
                        """,
                        (limit,),
                    ).fetchall()
            logs = []
            for r in rows:
                try:
                    detail = json.loads(r["detail_json"])
                except Exception:
                    detail = {}
                logs.append(
                    {
                        "id": int(r["id"]),
                        "adminId": int(r["admin_id"]),
                        "adminName": str(r["admin_name"]),
                        "action": str(r["action"]),
                        "target": str(r["target"]),
                        "detail": detail,
                        "createdAt": int(r["created_at"]),
                    }
                )
            return self._send_json(200, {"ok": True, "logs": logs})

        if path == "/api/admin/backup":
            admin = self._require_admin()
            if not admin:
                return
            ts_str = datetime.now(TZ_CN).strftime("%Y%m%d-%H%M")
            filename = f"tiku-backup-{ts_str}.db"
            tmp_fd, tmp_path = tempfile.mkstemp(prefix="tiku-bak-", suffix=".db")
            os.close(tmp_fd)
            try:
                with _db_lock, get_conn() as src_conn:
                    dst_conn = sqlite3.connect(tmp_path)
                    try:
                        src_conn.backup(dst_conn)
                    finally:
                        dst_conn.close()
                write_audit_log(admin, "backup_download", filename)
                self._send_binary_file(tmp_path, filename)
            finally:
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
            return

        if path == "/api/admin/presence":
            if not self._require_admin():
                return
            now_sec = int(time.time())
            with _db_lock, get_conn() as conn:
                rows = presence_snapshot(conn, now_sec)
            counts = Counter(item["presence"] for item in rows.values())
            return self._send_json(200, {
                "ok": True, "serverTime": now_sec, "users": rows,
                "onlineUsers": counts["online"], "awayUsers": counts["away"], "offlineUsers": counts["offline"],
            })

        if path == "/api/admin/users":
            if not self._require_admin():
                return
            qs = parse_qs(parsed.query)
            q = (qs.get("q") or [""])[0].strip().lower()
            status_f = (qs.get("status") or ["all"])[0].strip().lower()
            now_sec = int(time.time())
            with _db_lock, get_conn() as conn:
                rows = conn.execute(
                    """
                    SELECT u.id, u.username, u.real_name, u.admin_note, u.role, u.is_banned, u.created_at, u.last_login_at,
                           us.progress_json, us.updated_at AS last_sync_at,
                           (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at >= ?) AS active_sessions
                    FROM users u
                    LEFT JOIN user_state us ON us.user_id = u.id
                    ORDER BY u.id DESC
                    """,
                    (now_sec,),
                ).fetchall()
                presence = presence_snapshot(conn, now_sec)
            users_out = []
            for r in rows:
                username = str(r["username"])
                role = str(r["role"] or "user")
                is_banned = bool(r["is_banned"])
                if q and q not in username.lower() and q not in str(r["real_name"] or "").lower():
                    continue
                if status_f == "banned" and not is_banned:
                    continue
                if status_f == "active" and is_banned:
                    continue
                if status_f == "admin" and role != "admin":
                    continue
                total_ans = 0
                total_cor = 0
                total_wrg = 0
                try:
                    pmap = json.loads(r["progress_json"] or "{}")
                except Exception:
                    pmap = {}
                if isinstance(pmap, dict):
                    for prog in pmap.values():
                        if not isinstance(prog, dict):
                            continue
                        ans = prog.get("answers") if isinstance(prog.get("answers"), dict) else {}
                        for rec in ans.values():
                            if not isinstance(rec, dict):
                                continue
                            total_ans += 1
                            st = rec.get("status")
                            if st == "correct":
                                total_cor += 1
                            elif st in ("wrong", "fuzzy"):
                                total_wrg += 1
                users_out.append(
                    {
                        "id": int(r["id"]),
                        "username": username,
                        "realName": str(r["real_name"] or ""),
                        "adminNote": r["admin_note"],
                        "role": role,
                        "isBanned": is_banned,
                        "createdAt": int(r["created_at"] or 0),
                        "lastLoginAt": int(r["last_login_at"] or 0),
                        "lastSyncAt": int(r["last_sync_at"] or 0),
                        "totalAnswers": total_ans,
                        "wrongCount": total_wrg,
                        "accuracyPct": round((total_cor / total_ans) * 100) if total_ans > 0 else 0,
                        "activeSessions": int(r["active_sessions"] or 0),
                        **presence[int(r["id"])],
                    }
                )
            return self._send_json(200, {"ok": True, "users": users_out, "serverTime": now_sec})

        m_detail = re.match(r"^/api/admin/users/(\d+)/detail$", path)
        if m_detail:
            if not self._require_admin():
                return
            target_id = int(m_detail.group(1))
            with _db_lock, get_conn() as conn:
                r = conn.execute(
                    """
                    SELECT u.id, u.username, u.real_name, u.admin_note, u.role, u.is_banned, u.created_at, u.last_login_at,
                           us.progress_json, us.updated_at AS last_sync_at
                    FROM users u
                    LEFT JOIN user_state us ON us.user_id = u.id
                    WHERE u.id = ?
                    """,
                    (target_id,),
                ).fetchone()
                now_sec = int(time.time())
                presence = presence_snapshot(conn, now_sec, target_id)
            if not r:
                return self._send_json(404, {"error": "用户不存在"})
            try:
                pmap = json.loads(r["progress_json"] or "{}")
            except Exception:
                pmap = {}
            subjects_detail = []
            recent_exams = []
            if isinstance(pmap, dict):
                for sid, prog in pmap.items():
                    if not isinstance(prog, dict):
                        continue
                    ans = prog.get("answers") if isinstance(prog.get("answers"), dict) else {}
                    bms = prog.get("bookmarks") if isinstance(prog.get("bookmarks"), list) else []
                    exams = prog.get("examHistory") if isinstance(prog.get("examHistory"), list) else []
                    cor = 0
                    wrg = 0
                    last_ts = 0
                    for rec in ans.values():
                        if not isinstance(rec, dict):
                            continue
                        st = rec.get("status")
                        if st == "correct":
                            cor += 1
                        elif st in ("wrong", "fuzzy"):
                            wrg += 1
                        ts_ms = _safe_ts_to_ms(rec.get("updatedAt"))
                        if ts_ms > last_ts:
                            last_ts = ts_ms
                    total = len(ans)
                    subjects_detail.append(
                        {
                            "subjectId": str(sid),
                            "answered": total,
                            "correct": cor,
                            "wrong": wrg,
                            "accuracyPct": round((cor / total) * 100) if total > 0 else 0,
                            "bookmarks": len(bms),
                            "examCount": len(exams),
                            "lastUpdatedAt": last_ts,
                        }
                    )
                    for ex in exams:
                        if isinstance(ex, dict):
                            recent_exams.append(
                                {
                                    "id": str(ex.get("id") or ""),
                                    "subjectId": str(sid),
                                    "score": ex.get("score", 0),
                                    "total": ex.get("total", 0),
                                    "correct": ex.get("correct", 0),
                                    "wrong": ex.get("wrong", 0),
                                    "durationSec": ex.get("durationSec", 0),
                                    "finishedAt": _safe_ts_to_ms(ex.get("finishedAt")),
                                }
                            )
            recent_exams.sort(key=lambda x: -int(x["finishedAt"] or 0))
            return self._send_json(
                200,
                {
                    "ok": True,
                    "user": {
                        "id": int(r["id"]),
                        "username": str(r["username"]),
                        "realName": str(r["real_name"] or ""),
                        "adminNote": r["admin_note"],
                        "role": str(r["role"] or "user"),
                        "isBanned": bool(r["is_banned"]),
                        "createdAt": int(r["created_at"] or 0),
                        "lastLoginAt": int(r["last_login_at"] or 0),
                        "lastSyncAt": int(r["last_sync_at"] or 0),
                        **presence[target_id],
                    },
                    "serverTime": now_sec,
                    "subjects": subjects_detail,
                    "recentExams": recent_exams[:10],
                },
            )

        if path == "/api/crowd-wrong":
            user = self._get_current_user()
            if not user:
                return self._send_json(401, {"error": "未登录"})
            qs = parse_qs(parsed.query)
            subject_id = (qs.get("subjectId") or [""])[0].strip()
            if not subject_id or len(subject_id) > 64:
                return self._send_json(400, {"error": "缺少有效 subjectId"})
            return self._send_json(200, compute_crowd_wrong(subject_id))

        if path == "/api/auth/me":
            user = self._get_current_user()
            if not user:
                return self._send_json(401, {"error": "未登录"})
            return self._send_json(200, {"user": user})

        if path == "/api/sync":
            user = self._get_current_user()
            if not user:
                return self._send_json(401, {"error": "未登录"})
            with _db_lock, get_conn() as conn:
                row = conn.execute(
                    "SELECT progress_json, prefs_json, custom_subjects_json, updated_at FROM user_state WHERE user_id = ?",
                    (user["id"],),
                ).fetchone()
            if not row:
                return self._send_json(
                    200,
                    {"progressMap": {}, "prefs": None, "customSubjects": [], "updatedAt": 0, "userId": user["id"]},
                )
            return self._send_json(
                200,
                {
                    "progressMap": json.loads(row["progress_json"]),
                    "prefs": json.loads(row["prefs_json"]),
                    "customSubjects": json.loads(row["custom_subjects_json"]),
                    "updatedAt": int(row["updated_at"]),
                    "userId": user["id"],
                },
            )

        return self._send_json(404, {"error": "接口不存在"})

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        t0 = self._init_write_ctx()
        try:
            if not self._check_origin():
                return
            self._handle_post(path)
        finally:
            emit_write_log(
                "POST",
                path,
                self._last_status,
                self._req_user_id,
                self._req_bytes,
                (time.monotonic() - t0) * 1000,
            )

    def _handle_post(self, path: str) -> None:
        if path == "/api/presence/heartbeat":
            token = self._get_session_token()
            if not token:
                return self._send_json(401, {"error": "未登录"})
            user = self._get_current_user()
            if not user:
                return self._send_json(401, {"error": "未登录"})
            data, err = self._read_json()
            if err or data is None or type(data.get("active")) is not bool or data.get("userId") != user["id"]:
                return self._send_json(400, {"error": "无效的在线状态"})
            now = int(time.time())
            with _db_lock, get_conn() as conn:
                state = record_presence(conn, hash_token(token), user["id"], data["active"], now)
            if state is None:
                return self._send_json(401, {"error": "未登录"})
            return self._send_json(200, {"ok": True, "serverTime": now, **state})

        if path == "/api/auth/register":
            if not check_rate_limit(self._client_ip()):
                return self._send_json(429, {"error": "请求过于频繁，请稍后再试"})
            if not bool(get_system_config("allowRegistration", True)):
                return self._send_json(403, {"error": "当前已暂停新用户注册"})
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            username = str(data.get("username", "")).strip()
            password = str(data.get("password", ""))
            if not USERNAME_RE.match(username):
                return self._send_json(400, {"error": "用户名需为 2–32 位中英文、数字、下划线或短横线"})
            if len(password) < 6 or len(password) > 128:
                return self._send_json(400, {"error": "密码长度需在 6–128 位之间"})
            pw_hash = hash_password(password)
            now = int(time.time())
            try:
                with _db_lock, get_conn() as conn:
                    cur = conn.execute(
                        "INSERT INTO users(username, password_hash, role, is_banned, created_at, last_login_at) VALUES (?, ?, 'user', 0, ?, ?)",
                        (username, pw_hash, now, now),
                    )
                    uid = int(cur.lastrowid)
                    conn.execute(
                        """
                        INSERT INTO user_state(user_id, progress_json, prefs_json, custom_subjects_json, updated_at)
                        VALUES (?, '{}', 'null', '[]', ?)
                        """,
                        (uid, now),
                    )
            except sqlite3.IntegrityError:
                return self._send_json(409, {"error": "该用户名已被注册"})
            self._req_user_id = uid
            token = self._create_session(uid)
            invalidate_admin_caches()
            return self._send_json(
                201,
                {"user": {"id": uid, "username": username, "realName": "", "role": "user"}},
                [self._make_session_cookie(token)],
            )

        if path == "/api/auth/login":
            if not check_rate_limit(self._client_ip()):
                return self._send_json(429, {"error": "请求过于频繁，请稍后再试"})
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            username = str(data.get("username", "")).strip()
            password = str(data.get("password", ""))
            if not username or not password:
                return self._send_json(400, {"error": "请输入用户名和密码"})
            with _db_lock, get_conn() as conn:
                row = conn.execute(
                    "SELECT id, username, real_name, password_hash, role, is_banned FROM users WHERE username = ?",
                    (username,),
                ).fetchone()
            if not row or not verify_password(password, str(row["password_hash"])):
                return self._send_json(401, {"error": "用户名或密码错误"})
            if int(row["is_banned"] or 0) == 1:
                return self._send_json(403, {"error": "该账号已被封禁，请联系管理员"})
            uid = int(row["id"])
            now = int(time.time())
            with _db_lock, get_conn() as conn:
                conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now, uid))
            self._req_user_id = uid
            token = self._create_session(uid)
            return self._send_json(
                200,
                {"user": {"id": uid, "username": str(row["username"]), "realName": str(row["real_name"]), "role": str(row["role"] or "user")}},
                [self._make_session_cookie(token)],
            )

        if path == "/api/auth/logout":
            token = self._get_session_token()
            if token:
                with _db_lock, get_conn() as conn:
                    revoke_sessions(conn, int(time.time()), token_hash=hash_token(token))
            return self._send_json(200, {"ok": True}, [self._make_session_cookie("", max_age=0)])

        if path == "/api/admin/users":
            admin = self._require_admin()
            if not admin:
                return
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            username = str(data.get("username", "")).strip()
            password = str(data.get("password", ""))
            role = str(data.get("role", "user")).strip()
            if role not in ("user", "admin"):
                return self._send_json(400, {"error": "无效的角色"})
            if not USERNAME_RE.match(username):
                return self._send_json(400, {"error": "用户名需为 2–32 位中英文、数字、下划线或短横线"})
            if len(password) < 6 or len(password) > 128:
                return self._send_json(400, {"error": "密码长度需在 6–128 位之间"})
            pw_hash = hash_password(password)
            now = int(time.time())
            try:
                with _db_lock, get_conn() as conn:
                    cur = conn.execute(
                        "INSERT INTO users(username, password_hash, role, is_banned, created_at, last_login_at) VALUES (?, ?, ?, 0, ?, 0)",
                        (username, pw_hash, role, now),
                    )
                    uid = int(cur.lastrowid)
                    conn.execute(
                        """
                        INSERT INTO user_state(user_id, progress_json, prefs_json, custom_subjects_json, updated_at)
                        VALUES (?, '{}', 'null', '[]', ?)
                        """,
                        (uid, now),
                    )
            except sqlite3.IntegrityError:
                return self._send_json(409, {"error": "该用户名已被注册"})
            write_audit_log(admin, "user_create", username, {"userId": uid, "role": role})
            invalidate_admin_caches()
            return self._send_json(201, {"ok": True, "user": {"id": uid, "username": username, "role": role}})

        m_ban = re.match(r"^/api/admin/users/(\d+)/ban$", path)
        if m_ban:
            admin = self._require_admin()
            if not admin:
                return
            target_id = int(m_ban.group(1))
            if target_id == int(admin["id"]):
                return self._send_json(400, {"error": "不能封禁当前管理员自己"})
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            banned = 1 if bool(data.get("banned")) else 0
            with _db_lock, get_conn() as conn:
                row = conn.execute("SELECT username FROM users WHERE id = ?", (target_id,)).fetchone()
                if not row:
                    return self._send_json(404, {"error": "用户不存在"})
                if banned == 1:
                    revoke_sessions(conn, int(time.time()), user_id=target_id)
                conn.execute("UPDATE users SET is_banned = ? WHERE id = ?", (banned, target_id))
            write_audit_log(admin, "user_ban" if banned else "user_unban", str(row["username"]), {"userId": target_id})
            invalidate_admin_caches()
            return self._send_json(200, {"ok": True, "isBanned": bool(banned)})

        m_pw = re.match(r"^/api/admin/users/(\d+)/reset-password$", path)
        if m_pw:
            admin = self._require_admin()
            if not admin:
                return
            target_id = int(m_pw.group(1))
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            new_pw = str(data.get("password", ""))
            if len(new_pw) < 6 or len(new_pw) > 128:
                return self._send_json(400, {"error": "新密码长度需在 6–128 位之间"})
            pw_hash = hash_password(new_pw)
            with _db_lock, get_conn() as conn:
                row = conn.execute("SELECT username FROM users WHERE id = ?", (target_id,)).fetchone()
                if not row:
                    return self._send_json(404, {"error": "用户不存在"})
                conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (pw_hash, target_id))
                if target_id != int(admin["id"]):
                    revoke_sessions(conn, int(time.time()), user_id=target_id)
            write_audit_log(admin, "password_reset", str(row["username"]), {"userId": target_id})
            return self._send_json(200, {"ok": True})

        m_role = re.match(r"^/api/admin/users/(\d+)/role$", path)
        if m_role:
            admin = self._require_admin()
            if not admin:
                return
            target_id = int(m_role.group(1))
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            role = str(data.get("role", "")).strip()
            if role not in ("user", "admin"):
                return self._send_json(400, {"error": "无效的角色"})
            if target_id == int(admin["id"]) and role != "admin":
                return self._send_json(400, {"error": "不能取消当前管理员自己的权限"})
            with _db_lock, get_conn() as conn:
                row = conn.execute("SELECT username FROM users WHERE id = ?", (target_id,)).fetchone()
                if not row:
                    return self._send_json(404, {"error": "用户不存在"})
                conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, target_id))
            write_audit_log(admin, "role_change", str(row["username"]), {"userId": target_id, "role": role})
            invalidate_admin_caches()
            return self._send_json(200, {"ok": True, "role": role})

        m_reset = re.match(r"^/api/admin/users/(\d+)/reset-progress$", path)
        if m_reset:
            admin = self._require_admin()
            if not admin:
                return
            target_id = int(m_reset.group(1))
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            subject_id = str(data.get("subjectId", "all")).strip() or "all"
            now_ms = int(time.time() * 1000)
            with _db_lock, get_conn() as conn:
                u_row = conn.execute("SELECT username FROM users WHERE id = ?", (target_id,)).fetchone()
                if not u_row:
                    return self._send_json(404, {"error": "用户不存在"})
                s_row = conn.execute("SELECT progress_json, custom_subjects_json, account_reset_at FROM user_state WHERE user_id = ?", (target_id,)).fetchone()
                try:
                    pmap = json.loads(s_row["progress_json"]) if s_row else {}
                except Exception:
                    pmap = {}
                if not isinstance(pmap, dict):
                    pmap = {}
                empty_prog = {
                    "answers": {},
                    "bookmarks": [],
                    "bookmarksUpdatedAt": now_ms,
                    "examHistory": [],
                    "round": 1,
                    "roundHistory": [],
                    "clearedAt": now_ms,
                    "hardResetAt": now_ms,
                }
                if subject_id == "all":
                    custom = json.loads(s_row["custom_subjects_json"]) if s_row else []
                    subject_ids = set(pmap.keys())
                    subject_ids.update(str(s["id"]) for s in load_browse_bank(conn) + custom
                                       if isinstance(s, dict) and s.get("id"))
                    for sid in subject_ids:
                        pmap[sid] = dict(empty_prog)
                else:
                    pmap[subject_id] = dict(empty_prog)
                account_reset_at = now_ms if subject_id == "all" else int(s_row["account_reset_at"] if s_row else 0)
                conn.execute(
                    """
                    INSERT INTO user_state(user_id, progress_json, prefs_json, custom_subjects_json, updated_at, account_reset_at)
                    VALUES (?, ?, 'null', '[]', ?, ?)
                    ON CONFLICT(user_id) DO UPDATE SET
                        progress_json = excluded.progress_json,
                        updated_at = excluded.updated_at,
                        account_reset_at = excluded.account_reset_at
                    """,
                    (target_id, json.dumps(pmap, ensure_ascii=False), now_ms, account_reset_at),
                )
            write_audit_log(admin, "progress_reset", str(u_row["username"]), {"userId": target_id, "subjectId": subject_id})
            invalidate_admin_caches()
            return self._send_json(200, {"ok": True})

        if path == "/api/admin/bank/reset":
            admin = self._require_admin()
            if not admin:
                return
            with _db_lock, get_conn() as conn:
                conn.execute("DELETE FROM bank_overrides WHERE id = 1")
            write_audit_log(admin, "bank_reset", "default")
            invalidate_admin_caches()
            return self._send_json(200, {"ok": True})

        return self._send_json(404, {"error": "接口不存在"})

    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        t0 = self._init_write_ctx()
        try:
            if not self._check_origin():
                return
            m_del = re.match(r"^/api/admin/users/(\d+)$", path)
            if m_del:
                admin = self._require_admin()
                if not admin:
                    return
                target_id = int(m_del.group(1))
                if target_id == int(admin["id"]):
                    return self._send_json(400, {"error": "不能删除当前管理员自己"})
                with _db_lock, get_conn() as conn:
                    row = conn.execute("SELECT username FROM users WHERE id = ?", (target_id,)).fetchone()
                    if not row:
                        return self._send_json(404, {"error": "用户不存在"})
                    conn.execute("DELETE FROM users WHERE id = ?", (target_id,))
                write_audit_log(admin, "user_delete", str(row["username"]), {"userId": target_id})
                invalidate_admin_caches()
                return self._send_json(200, {"ok": True})
            return self._send_json(404, {"error": "接口不存在"})
        finally:
            emit_write_log(
                "DELETE",
                path,
                self._last_status,
                self._req_user_id,
                self._req_bytes,
                (time.monotonic() - t0) * 1000,
            )

    def do_PUT(self) -> None:
        path = urlparse(self.path).path
        t0 = self._init_write_ctx()
        try:
            if not self._check_origin():
                return
            self._handle_put(path)
        finally:
            emit_write_log(
                "PUT",
                path,
                self._last_status,
                self._req_user_id,
                self._req_bytes,
                (time.monotonic() - t0) * 1000,
            )

    def _handle_put(self, path: str) -> None:
        note_route = re.fullmatch(r"/api/admin/users/([0-9]{1,18})/note", path)
        if note_route:
            admin = self._require_admin()
            if not admin:
                return
            target = int(note_route.group(1))
            data, err = self._read_json()
            if err or data is None or not isinstance(data.get("note"), str) or not isinstance(data.get("previous"), str):
                return self._send_json(400, {"error": "备注参数无效"})
            note = data["note"].strip()
            if len(note) > 500 or has_emoji(note) or any(
                ch != "\n" and unicodedata.category(ch) in ("Cc", "Cs") for ch in note
            ):
                return self._send_json(400, {"error": "备注限 500 字，请移除表情和特殊控制字符"})
            with _db_lock, get_conn() as conn:
                row = conn.execute("SELECT username FROM users WHERE id = ?", (target,)).fetchone()
                if not row:
                    return self._send_json(404, {"error": "用户不存在"})
                updated = conn.execute(
                    "UPDATE users SET admin_note = ? WHERE id = ? AND admin_note = ?",
                    (note, target, data["previous"]),
                )
                if not updated.rowcount:
                    return self._send_json(409, {"error": "备注已被更新，请重新打开用户详情后编辑"})
            write_audit_log(admin, "user_note_update", row["username"], {"userId": target})
            return self._send_json(200, {"adminNote": note})

        if path == "/api/auth/profile":
            user = self._get_current_user()
            if not user:
                return self._send_json(401, {"error": "未登录"}, [("Connection", "close")])
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            raw_name = data.get("realName")
            if not isinstance(raw_name, str):
                return self._send_json(400, {"error": "请输入有效的真实姓名"})
            if has_emoji(raw_name):
                return self._send_json(400, {"error": "姓名不能包含表情符号"})
            real_name = raw_name.strip()
            if len(real_name) > 64 or any(unicodedata.category(ch) in ("Cc", "Cs") for ch in raw_name):
                return self._send_json(400, {"error": "姓名最多 64 个字符，且不能包含控制字符"})
            with _db_lock, get_conn() as conn:
                conn.execute("UPDATE users SET real_name = ? WHERE id = ?", (real_name, user["id"]))
            user["realName"] = real_name
            return self._send_json(200, {"user": user})

        if path == "/api/sync":
            user = self._get_current_user()
            if not user:
                return self._send_json(401, {"error": "未登录"})
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})

            if "userId" in data and (type(data["userId"]) is not int or data["userId"] != user["id"]):
                return self._send_json(409, {"error": "账号已切换，请重新登录"})
            cli_progress = data.get("progressMap") if isinstance(data.get("progressMap"), dict) else {}
            cli_prefs = data.get("prefs") if isinstance(data.get("prefs"), dict) else None
            cli_custom = data.get("customSubjects") if isinstance(data.get("customSubjects"), list) else []
            now = int(time.time() * 1000)

            with _db_lock, get_conn() as conn:
                row = conn.execute(
                    "SELECT progress_json, prefs_json, custom_subjects_json, account_reset_at FROM user_state WHERE user_id = ?",
                    (user["id"],),
                ).fetchone()
                srv_progress = json.loads(row["progress_json"]) if row else {}
                srv_prefs = json.loads(row["prefs_json"]) if row else None
                srv_custom = json.loads(row["custom_subjects_json"]) if row else []

                merged_progress, merged_prefs, merged_custom = merge_user_state(
                    srv_progress, srv_prefs, srv_custom,
                    cli_progress, cli_prefs, cli_custom,
                    base_bank=load_browse_bank(conn) if any(
                        isinstance(prog, dict) and prog.get("browse")
                        for progress in (srv_progress, cli_progress) for prog in progress.values()
                    ) else None,
                    account_reset_at=int(row["account_reset_at"]) if row else 0,
                )

                conn.execute(
                    """
                    INSERT INTO user_state(user_id, progress_json, prefs_json, custom_subjects_json, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(user_id) DO UPDATE SET
                        progress_json = excluded.progress_json,
                        prefs_json = excluded.prefs_json,
                        custom_subjects_json = excluded.custom_subjects_json,
                        updated_at = excluded.updated_at
                    """,
                    (
                        user["id"],
                        json.dumps(merged_progress, ensure_ascii=False),
                        json.dumps(merged_prefs, ensure_ascii=False),
                        json.dumps(merged_custom, ensure_ascii=False),
                        now,
                    ),
                )
            invalidate_admin_caches()
            return self._send_json(
                200,
                {
                    "ok": True,
                    "updatedAt": now,
                    "state": {
                        "progressMap": merged_progress,
                        "prefs": merged_prefs,
                        "customSubjects": merged_custom,
                        "userId": user["id"],
                    },
                },
            )

        if path == "/api/admin/bank":
            admin = self._require_admin()
            if not admin:
                return
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            if has_emoji(data.get("subjects")):
                return self._send_json(400, {"error": "题库不能包含表情符号"})
            subjects, v_err = validate_bank_subjects(data.get("subjects"))
            if v_err or subjects is None:
                return self._send_json(400, {"error": v_err or "题库校验失败"})
            now_ms = int(time.time() * 1000)
            total_q = sum(len(s.get("questions") or []) for s in subjects)
            with _db_lock, get_conn() as conn:
                cur_row = conn.execute("SELECT version FROM bank_overrides WHERE id = 1").fetchone()
                new_ver = (int(cur_row["version"]) + 1) if cur_row else 1
                conn.execute(
                    """
                    INSERT INTO bank_overrides(id, subjects_json, version, updated_at, updated_by)
                    VALUES (1, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        subjects_json = excluded.subjects_json,
                        version = excluded.version,
                        updated_at = excluded.updated_at,
                        updated_by = excluded.updated_by
                    """,
                    (json.dumps(subjects, ensure_ascii=False), new_ver, now_ms, str(admin["username"])),
                )
            write_audit_log(admin, "bank_update", f"v{new_ver}", {"subjects": len(subjects), "questions": total_q})
            invalidate_admin_caches()
            return self._send_json(
                200,
                {"ok": True, "version": new_ver, "updatedAt": now_ms, "updatedBy": str(admin["username"])},
            )

        if path == "/api/admin/system":
            admin = self._require_admin()
            if not admin:
                return
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})
            changes = {}
            if has_emoji(data.get("announcement")):
                return self._send_json(400, {"error": "公告不能包含表情符号"})
            if "allowRegistration" in data:
                val = bool(data.get("allowRegistration"))
                set_system_config("allowRegistration", val)
                changes["allowRegistration"] = val
            if isinstance(data.get("announcement"), dict):
                raw_ann = data["announcement"]
                tone = str(raw_ann.get("tone") or "info")
                if tone not in ("info", "warning", "success"):
                    tone = "info"
                ann_obj = {
                    "enabled": bool(raw_ann.get("enabled")),
                    "text": str(raw_ann.get("text") or "").strip()[:300],
                    "tone": tone,
                    "updatedAt": int(time.time() * 1000),
                }
                set_system_config("announcement", ann_obj)
                changes["announcement"] = ann_obj
            write_audit_log(admin, "system_update", "config", changes)
            invalidate_admin_caches()
            return self._send_json(200, get_public_config_payload())

        return self._send_json(404, {"error": "接口不存在"})


def main() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), TikuHandler)
    print(f"tiku-sync listening on http://{HOST}:{PORT}, db={DB_PATH}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
