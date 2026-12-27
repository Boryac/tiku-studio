#!/usr/bin/env python3
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
from collections import Counter, defaultdict
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HOST = os.environ.get("TIKU_HOST", "127.0.0.1")
PORT = int(os.environ.get("TIKU_PORT", "4310"))
DB_PATH = os.environ.get("TIKU_DB_PATH", "/var/lib/tiku-sync/tiku.db")
COOKIE_NAME = "tiku_session"
SESSION_TTL = 30 * 24 * 3600
MAX_BODY_BYTES = 5 * 1024 * 1024
LARGE_PAYLOAD_BYTES = 1024 * 1024
ALLOWED_PROD_HOST = "fzpkt.boryac.me"
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1"})
USERNAME_RE = re.compile(r"^[\w\-\u4e00-\u9fa5]{2,32}$")

_db_lock = threading.Lock()
_rate_lock = threading.Lock()
_rate_buckets: dict[str, list[float]] = defaultdict(list)
_crowd_lock = threading.Lock()
_crowd_cache: dict[str, tuple[float, dict]] = {}
CROWD_CACHE_TTL = 30.0
VALID_ERROR_TAGS = frozenset({"concept", "formula", "misread", "careless"})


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
            CREATE TABLE IF NOT EXISTS user_state (
                user_id INTEGER PRIMARY KEY,
                progress_json TEXT NOT NULL,
                prefs_json TEXT NOT NULL,
                custom_subjects_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
            """
        )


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
    if scheme == "https" and hostname == ALLOWED_PROD_HOST and port in (None, 443):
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


def merge_subject_progress(srv: dict, cli: dict) -> dict:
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
    return out


def merge_user_state(
    srv_progress: dict,
    srv_prefs: dict | None,
    srv_custom: list,
    cli_progress: dict,
    cli_prefs: dict | None,
    cli_custom: list,
) -> tuple[dict, dict | None, list]:
    merged_progress: dict[str, dict] = {}
    for sid in set(srv_progress.keys()) | set(cli_progress.keys()):
        s_val = srv_progress.get(sid) if isinstance(srv_progress.get(sid), dict) else {}
        c_val = cli_progress.get(sid) if isinstance(cli_progress.get(sid), dict) else {}
        merged_progress[sid] = merge_subject_progress(s_val, c_val)

    merged_prefs = None
    if isinstance(srv_prefs, dict) or isinstance(cli_prefs, dict):
        merged_prefs = {**(srv_prefs or {}), **(cli_prefs or {})}

    custom_by_id: dict[str, dict] = {}
    for item in (srv_custom or []) + (cli_custom or []):
        if isinstance(item, dict) and item.get("id"):
            custom_by_id[str(item["id"])] = item
    merged_custom = list(custom_by_id.values())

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
        self._send_json(403, {"ok": False, "error": "forbidden_origin"})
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
                SELECT u.id, u.username, s.expires_at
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
            user = {"id": int(row["id"]), "username": str(row["username"])}
            self._req_user_id = user["id"]
            return user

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
                    {"progressMap": {}, "prefs": None, "customSubjects": [], "updatedAt": 0},
                )
            return self._send_json(
                200,
                {
                    "progressMap": json.loads(row["progress_json"]),
                    "prefs": json.loads(row["prefs_json"]),
                    "customSubjects": json.loads(row["custom_subjects_json"]),
                    "updatedAt": int(row["updated_at"]),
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
        if path == "/api/auth/register":
            if not check_rate_limit(self._client_ip()):
                return self._send_json(429, {"error": "请求过于频繁，请稍后再试"})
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
                        "INSERT INTO users(username, password_hash, created_at) VALUES (?, ?, ?)",
                        (username, pw_hash, now),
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
            return self._send_json(
                201,
                {"user": {"id": uid, "username": username}},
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
                    "SELECT id, username, password_hash FROM users WHERE username = ?",
                    (username,),
                ).fetchone()
            if not row or not verify_password(password, str(row["password_hash"])):
                return self._send_json(401, {"error": "用户名或密码错误"})
            uid = int(row["id"])
            self._req_user_id = uid
            token = self._create_session(uid)
            return self._send_json(
                200,
                {"user": {"id": uid, "username": str(row["username"])}},
                [self._make_session_cookie(token)],
            )

        if path == "/api/auth/logout":
            token = self._get_session_token()
            if token:
                with _db_lock, get_conn() as conn:
                    conn.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))
            return self._send_json(200, {"ok": True}, [self._make_session_cookie("", max_age=0)])

        return self._send_json(404, {"error": "接口不存在"})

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
        if path == "/api/sync":
            user = self._get_current_user()
            if not user:
                return self._send_json(401, {"error": "未登录"})
            data, err = self._read_json()
            if err or data is None:
                return self._send_json(400, {"error": err or "参数错误"})

            cli_progress = data.get("progressMap") if isinstance(data.get("progressMap"), dict) else {}
            cli_prefs = data.get("prefs") if isinstance(data.get("prefs"), dict) else None
            cli_custom = data.get("customSubjects") if isinstance(data.get("customSubjects"), list) else []
            now = int(time.time() * 1000)

            with _db_lock, get_conn() as conn:
                row = conn.execute(
                    "SELECT progress_json, prefs_json, custom_subjects_json FROM user_state WHERE user_id = ?",
                    (user["id"],),
                ).fetchone()
                srv_progress = json.loads(row["progress_json"]) if row else {}
                srv_prefs = json.loads(row["prefs_json"]) if row else None
                srv_custom = json.loads(row["custom_subjects_json"]) if row else []

                merged_progress, merged_prefs, merged_custom = merge_user_state(
                    srv_progress, srv_prefs, srv_custom,
                    cli_progress, cli_prefs, cli_custom,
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
            invalidate_crowd_cache()
            return self._send_json(
                200,
                {
                    "ok": True,
                    "updatedAt": now,
                    "state": {
                        "progressMap": merged_progress,
                        "prefs": merged_prefs,
                        "customSubjects": merged_custom,
                    },
                },
            )

        return self._send_json(404, {"error": "接口不存在"})


def main() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), TikuHandler)
    print(f"tiku-sync listening on http://{HOST}:{PORT}, db={DB_PATH}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
