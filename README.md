<div align="center">

<img src="docs/images/banner.png" alt="Tiku Studio v3.0" width="100%" />

# Tiku Studio

**面向期末冲刺的多科目刷题、FSRS 间隔重复记忆调度与云同步工作台**

[![Version](https://img.shields.io/badge/version-v3.0.0-D8FF2B?style=flat-square&labelColor=0B0D14)](#版本演进)
[![React](https://img.shields.io/badge/React-19.1-00B8FF?style=flat-square&labelColor=0B0D14)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&labelColor=0B0D14)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.3-646CFF?style=flat-square&labelColor=0B0D14)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat-square&labelColor=0B0D14)](https://tailwindcss.com/)
[![Backend](https://img.shields.io/badge/Backend-Python_3_Stdlib-10B981?style=flat-square&labelColor=0B0D14)](server/tiku_sync_server.py)
[![Database](https://img.shields.io/badge/Database-SQLite_WAL-0000FF?style=flat-square&labelColor=0B0D14)](server/tiku_sync_server.py)

[视觉预览](#视觉预览) · [核心特性](#核心特性) · [题库规模](#题库规模) · [系统架构](#系统架构与同步协议) · [目录结构](#目录结构) · [快速开始](#快速开始) · [API 契约](#rest-api-契约) · [部署与运维](#部署与运维) · [版本演进](#版本演进)

</div>

---

## 视觉预览

| 界面预览（Borv-stl 日间光感玻璃） | 今日战报导出（信号橙工业仪表盘 · 1080×2160） |
| :---: | :---: |
| <img src="docs/images/ui-preview.png" alt="Tiku Studio 登录与视觉预览" width="580" /> | <img src="docs/images/daily-report-sample.png" alt="今日战报 PNG 导出样例" width="215" /> |

> 说明：左侧为登录界面预览，右侧为 `src/utils/dailyReportPng.ts` 基于真实数据结构渲染的导出生效示例（数据为演示样例）。

---

## 核心特性

### 1. 记忆调度与精准判分
- **FSRS 考期压缩、确定性 Fuzzing 与 90 天负载均衡**：基于 `ts-fsrs` 调度复习间隔，自动读取 `src/data/exams.ts` 考期表并动态限制 `maximum_interval`（确保 `due` 落在考前一天 `22:00` 之前）；内置分段确定性 Fuzzing（`2.5–7d / 7–20d / 20+d`）、按钮单调性保护（`Good ≥ Hard + 1`, `Easy ≥ Good + 1`）、90 天负载均衡（避开高峰日）及水蛭顽固题（Leech）自动识别。
- **逻辑学习日与专注计时**：默认凌晨 `04:00` 跨日（`rolloverHour = 4`），支持自动暂停（切后台 / 5 分钟静默）与单题 `60s` 计时上限，支持一键搁置（当日隐藏）与挂起（长期移出队列）。
- **填空题容错与部分得分判分**：内置 CV / NLP / LLM 双向同义词与缩写别名表（`CNN`、`ReLU`、`NMS`、`IoU`、`RoPE`、`LoRA`、`RAG`、`RLHF`、`DPO`、`MoE`、`KV Cache`、`CoT`、`ToT`、`ZeRO` 等），支持多空乱序匹配、非数字词编辑距离 `≤ 1` 容错、逐空部分得分（`部分对 k/N`）、答错轻抖动反馈、连错 3 次自动揭示答案，以及中文 IME 组合输入防误提交。
- **选项动态洗牌**：按 `(uid, round)` 使用确定性 Mulberry32 PRNG 打乱选项顺序，自动跳过含位置依赖词（`以上都对 / A和B / 上述` 等）的题目。
- **主观题口诀与三段式线索挖空**：全部 63 道简答/论述题配备速记口诀；支持 Logseq 风格 `{{cloze 答案 \\ 提示}}` 与三段式渐进揭示（`1. 遮罩 → 2. 提示 → 3. 全显`），严格保护 KaTeX 公式块不被拆碎。
- **自信度校准、错因归类与 30 步撤销**：答题后可一键标记 `蒙对`（自动按 `Rating.Hard` 缩短 FSRS 间隔并加入错题本作为隐性错题）或展开 `秒懂 / 模糊 / 蒙的`；答错后支持 `概念 / 公式 / 审题 / 手滑` 微标签归因；斩题 / 搁置 / 挂起提供 5 秒 Toast 撤销与临时 `Ctrl/Cmd+Z` 快捷键。
- **避坑词高亮雷达**：在 `MathText` 渲染管线中仅对非数学公式文本高亮否定与限定词（`不属于 / 不正确 / 唯一 / 必须 / 非线性` 等），支持开关与 XSS 安全转义。

### 2. 多模态冲刺、知识图谱与公式渲染
- **KaTeX 计算题分步排版**：支持 `$$...$$`、`$...$`、`\[...\]`、`\(...\)` 与裸下标/上标安全兜底；块级公式包裹在独立可横向滚动 `.borv-math-block` 卡片中。
- **智能动态卡组与无损突击（Cram）**：内置预设与自定义过滤卡组（顽固题、隐性蒙对、错因标签、近 N 天错题、题型筛选），支持无损突击模式（记录 `revlog` 与 `cramCount` 而不污染 FSRS 长期排期）。
- **概念关联图谱**：基于 ECharts 力导向图展示跨题知识点关联与掌握度色阶，支持 `1–3 跳` 邻域聚焦、Logseq 风格 `+ / -` 反向链接筛选以及按概念簇一键开刷。
- **桌面端 14:10 错题本分栏视图**：错题模式下支持主从分栏快速筛选（顽固 / 蒙对 / 错因标签）、右侧公式与口诀详情预览及一键斩题 / 跳转。
- **Markdown 笔记导题**：支持 `#card` / 标题 / 列表、缩进答案块、`key:: value` 元数据、KaTeX 公式与 `{{cloze 答案 \\ 提示}}` 语法直接解析为内容哈希稳定 UID 自定义题库。
- **60 秒闪电战 / 通勤听题 / A4 救命纸**：快节奏连击训练与五声音阶音效、`Web Speech API + MediaSession` 锁屏播报、`@media print` 双栏黑白高密度 A4 打印导出。
- **两阶段仿真期末模考**：支持本地草稿自动续考、不可变试卷快照（`ExamSnapshotItem[]`）、客观题自动判分 + 主观题待自评（`pending_review → complete`）以及分题型得分率雷达图。
- **统计看板、True Retention 与 52 周热力图**：提供基于追加式 `revlog` 的 Young/Mature 真实留存率、日均负荷预估、52 周 GitHub 风格学习热力图、2×2 自信度校准矩阵、错因分布、24h/72h 遗忘雷达与信号橙战报 PNG 导出。

### 3. 工程质量与跨端体验
- **内容哈希稳定 UID**：每道题目拥有 `${sid}-h-${sha256[:8]}` 稳定标识及三层无损迁移（精确 UID → `legacyUid` → Dice `≥ 0.78` 题干相似度）。
- **精简交互与响应式**：Borv-stl 双主题（日间光感 / 暗黑电光），二级钻取式设置菜单（`冲刺工具 / 刷题偏好 / 数据与重刷`），PWA 离线缓存，手机竖屏与平板/桌面横屏适配，无多余文案干扰。
- **零外部依赖云同步（LWW-v4）**：Python 3 标准库实现认证、`scrypt` 密码哈希、Origin/Referer 白名单防跨站、SQLite WAL 存储及 `LWW-v4` 合并（支持追加式去重 `revlog` 合并、两阶段模考状态收敛与自定义智能卡组同步）。

---

## 题库规模

| 科目 | 代码 | 单选 | 多选 | 判断 | 填空 | 主观/计算 | 合计 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 计算机视觉 | `cv` | 60 | 0 | 39 | 54 | 40 | **193** |
| 大语言模型原理与应用 | `llm` | 30 | 0 | 30 | 15 | 14 | **89** |
| 自然语言处理 | `nlp` | 59 | 1 | 43 | 21 | 9 | **133** |
| **总计** | — | **149** | **1** | **112** | **90** | **63** | **415** |

- 63 道主观题已精编速记口诀与核心采分点关键词（`mnemonic: { rhyme, keywords }`）。
- 12 道计算/公式题（共 **55 处**公式）已通过 KaTeX 严格模式校验（`throwOnError: true`）。

---

## 系统架构与同步协议

<p align="center">
  <img src="docs/images/architecture.png" alt="Tiku Studio v3.0 系统架构" width="100%" />
</p>

### 离线优先 LWW-v4 双向同步时序

```mermaid
sequenceDiagram
    autonumber
    participant UI as Client SPA (React 19)
    participant Local as localStorage + IndexedDB
    participant API as Python Sync Server
    participant DB as SQLite WAL (tiku.db)

    UI->>Local: 1. 作答/复盘写入本地与 revlog 并 markDirty(userId)
    Note over UI,Local: 断网时保持 offline 状态，指数退避重试 (2s/5s/15s/30s)
    UI->>API: 2. 600ms 防抖或联网恢复 → PUT /bi/api/sync
    API->>API: 3. 校验 Origin/Referer 白名单 + HttpOnly Session
    API->>DB: 4. 读取云端 user_state 快照
    API->>API: 5. merge_subject_progress() 字段级 LWW-v4 合并
    Note right of API: 追加式去重 revlog · 模考 complete 优先 · smartDecks 合并
    API->>DB: 6. 原子写回最新状态
    API-->>UI: 7. 返回合并后权威 state + updatedAt
    UI->>Local: 8. 覆盖本地并 clearDirty(userId)，状态置为 synced
```

---

## 目录结构

```text
tiku/
├── docs/images/                  # README 视觉资产（横幅、架构图、战报样例、界面预览）
├── public/                       # PWA 图标资源 (icon.svg / pwa-192.png / pwa-512.png)
├── scripts/
│   └── add_mnemonics.py          # 63 道主观题速记口诀注入脚本
├── server/
│   └── tiku_sync_server.py       # Python 3 零依赖认证与 LWW-v4 同步服务
├── src/
│   ├── components/
│   │   ├── AnalyticsModal.tsx    # ECharts 统计看板、True Retention、52 周热力图与战报
│   │   ├── AudioFlashcardModal.tsx # 通勤听题语音播报 (Web Speech + MediaSession)
│   │   ├── AuthGate.tsx          # 登录/注册门禁
│   │   ├── BlitzModal.tsx        # 60 秒闪电战
│   │   ├── CheatSheetModal.tsx   # A4 双栏救命纸预览与打印导出
│   │   ├── ConceptGraphModal.tsx # ECharts 概念关联图谱与邻域/反链筛选
│   │   ├── DataManagerModal.tsx  # JSON 备份导入/导出与 Markdown 笔记导题
│   │   ├── DotMatrixRing.tsx     # 点阵环形进度指示器
│   │   ├── ExamModal.tsx         # 两阶段仿真模考、草稿续考与雷达图结算
│   │   ├── ExamScheduleModal.tsx # 期末考试安排与倒计时
│   │   ├── MathText.tsx          # KaTeX 多定界符公式 + 避坑词安全高亮渲染器
│   │   ├── MobileDock.tsx        # 移动端底部悬浮操作栏（含全屏切换）
│   │   ├── PostAnswerBar.tsx     # 紧凑把握度校准与错因标签栏
│   │   ├── QuestionCard.tsx      # 核心题卡（单/多/判/填/部分得分/搁置挂起/自评）
│   │   ├── QuestionGridDrawer.tsx# 桌面/移动端题卡网格抽屉 (Vaul)
│   │   ├── RedoCenterModal.tsx   # 四级重刷与清空中心
│   │   ├── SearchModal.tsx       # 全局模糊搜题 (Fuse.js + cmdk, ⌘K)
│   │   ├── SmartDeckModal.tsx    # 动态智能过滤卡组与无损突击 (Cram)
│   │   ├── SubjectSidebar.tsx    # 桌面侧边栏（科目、配额、模式、题型）
│   │   ├── SubjectiveCloze.tsx   # 主观题三段式线索挖空（公式块保护）
│   │   └── WrongBookSplitView.tsx# 桌面端 14:10 错题本主从分栏视图
│   ├── data/
│   │   ├── exams.ts              # 统一考期数据源
│   │   └── subjects.json         # 标准化 415 题题库（内容哈希 UID）
│   ├── hooks/
│   │   ├── useFullscreen.ts      # 跨端全屏 + 边缘返回手势屏蔽 + 手机竖屏锁
│   │   └── useQuizStore.ts       # 状态管理、revlog、30 步撤销、离线队列与云同步
│   ├── styles/
│   │   └── borv-tokens.css       # Borv-stl 设计令牌、公式卡片与 A4 打印样式
│   ├── types/quiz.ts             # 领域类型定义（Revlog / SmartDeck / ExamSnapshot）
│   ├── utils/
│   │   ├── api.ts                # REST API 客户端
│   │   ├── dailyReportPng.ts     # 信号橙工业仪表盘战报 PNG 渲染器
│   │   ├── fluidBackdrop.ts      # 动态流体背景画布
│   │   ├── fsrsScheduler.ts      # ts-fsrs 封装、Fuzzing、90 天负载均衡与 Leech 检测
│   │   ├── grading.ts            # 客观题与填空题智能容错/部分得分判分
│   │   ├── markdownImporter.ts   # Markdown 笔记（#card / KaTeX / Cloze）导题解析器
│   │   ├── migrateProgress.ts    # 三层无损进度迁移
│   │   ├── offlineQueue.ts       # IndexedDB 离线脏标记与指数退避
│   │   ├── optionShuffle.ts      # 确定性选项洗牌与位置依赖检测
│   │   ├── pacingEngine.ts       # 考期倒计时每日配额算法
│   │   ├── shortcutManager.ts    # IME 组合态守卫与临时 Ctrl/Cmd+Z 撤销绑定
│   │   ├── smartDeck.ts          # 智能卡组过滤引擎与概念共现图谱构建
│   │   ├── soundSynth.ts         # Web Audio 合成音效（含 combo 五声音阶）
│   │   └── studyClock.ts         # 4AM 逻辑学习日、60s 计时上限与空闲自动暂停
│   ├── App.tsx                   # 主应用与二级设置菜单
│   └── main.tsx                  # 应用入口
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 技术栈一览

| 层级 | 技术选型 | 用途 |
| :--- | :--- | :--- |
| **前端框架** | React 19 + TypeScript 5.8 + Vite 6 | SPA 构建、代码分包与类型安全 |
| **样式与动效** | Tailwind CSS v4 + Motion + Borv-stl | 玻璃拟态、双主题、圆弧过渡与 `prefers-reduced-motion` |
| **记忆算法** | `ts-fsrs` v4.6 | FSRS 间隔重复调度与保留率预测 |
| **公式渲染** | `katex` v0.16 | 块级/行内数学公式排版与严格校验 |
| **数据可视化** | `echarts` v5.6 + HTML5 Canvas | 统计看板、雷达图、遗忘曲线与战报 PNG |
| **搜索与交互** | `fuse.js` + `cmdk` + `vaul` + `sonner` | 全局模糊搜题、底部抽屉与通知提示 |
| **离线与构建** | `vite-plugin-pwa` + `terser` | Service Worker 缓存（58 项 precache） |
| **后端与存储** | Python 3 stdlib + SQLite WAL | 零外部依赖认证、限流与 LWW-v4 合并 |

---

## 快速开始

### 前端开发与构建

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 类型检查与生产构建
npx tsc --noEmit
npm run build

# 本地预览生产产物
npm run preview
```

### 后端服务启动

```bash
# 直接使用 Python 3 标准库运行（无需 pip 安装第三方包）
python3 server/tiku_sync_server.py
```

### 环境变量

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `TIKU_HOST` | `127.0.0.1` | 后端监听地址 |
| `TIKU_PORT` | `4310` | 后端监听端口 |
| `TIKU_DB_PATH` | `/var/lib/tiku-sync/tiku.db` | SQLite WAL 数据库路径 |

---

## REST API 契约

Nginx 将 `/bi/api/*` 反向代理至 `http://127.0.0.1:4310/api/*`。所有 `POST / PUT` 写接口均执行 **Origin / Referer 白名单校验**（跨站请求返回 `403 forbidden_origin`）并输出结构化 JSON stderr 日志。

| 方法 | 路径 | 鉴权 | 说明 |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/health` | 公开 | 健康检查，返回 `{"ok": true, "merge": "lww-v4"}` |
| `POST` | `/api/auth/register` | 公开（限流） | 注册账号并签发 30 天 `HttpOnly; Secure; SameSite=Lax` Cookie |
| `POST` | `/api/auth/login` | 公开（限流） | 登录校验（`scrypt`）并创建会话 |
| `POST` | `/api/auth/logout` | Session | 销毁当前会话并清除 Cookie |
| `GET` | `/api/auth/me` | Session | 获取当前登录用户信息 |
| `GET` | `/api/sync` | Session | 拉取云端完整 `progressMap / prefs / customSubjects` |
| `PUT` | `/api/sync` | Session | 提交本地状态，执行字段级 `LWW-v4` 合并（含 `revlog` 追加去重）并返回权威快照 |

---

## 部署与运维

- **反向代理**：Nginx 托管 `/bi/` 静态构建产物（`alias` + `try_files $uri $uri/ /bi/index.html`），并将 `/bi/api/*` 代理至本地同步服务
- **静态资源**：`/var/www/tiku-bi/`
- **后台服务**：`tiku-sync.service`（`/opt/tiku-sync/server.py`，由 `systemd` 守护）
- **数据库备份**：`/etc/cron.d/tiku-sync-backup` 每日 `03:30` 执行 SQLite online `.backup` 并 gzip 轮转保留 7 天（`/var/backups/tiku-sync/`）

---

## 版本演进

| 版本 | 核心里程碑 |
| :---: | :--- |
| **v1.0** | 三科 415 题数字化与校对、Borv-stl 双主题、基础刷题与模考 |
| **v2.0** | 账号体系与 SQLite LWW-v3 云同步、内容哈希 UID 无损迁移、63 道主观题速记口诀、全屏防误触手势屏蔽 |
| **v2.1** | 填空容错判分、FSRS 考期压缩、选项洗牌、主观题采分点挖空、考期动态配额、避坑词高亮 |
| **v2.2** | 自信度校准矩阵、错因归类、A4 救命纸打印、磨耳朵语音播报、遗忘临界雷达、仿真加权模考 |
| **v2.3** | IndexedDB 离线队列与 4 态同步、Backend Origin 白名单与自动备份 cron、60s 闪电战、KaTeX 公式卡片排版、二级设置菜单精简与信号橙工业仪表盘战报 PNG |
| **v3.0** | LWW-v4 追加式 `revlog` 同步、FSRS 确定性 Fuzzing / 90 天负载均衡 / 水蛭检测、4AM 逻辑日与 60s 专注计时、IME 守卫与 30 步 `Ctrl/Cmd+Z` 撤销、多空部分得分填空、三段式线索挖空、两阶段快照模考、True Retention 与 52 周热力图、智能卡组（无损突击）、概念关联图谱、Markdown 导题与 14:10 错题本分栏 |

---

<div align="center">

<sub>Tiku Studio · React 19 · ts-fsrs · KaTeX · SQLite WAL</sub>

</div>
