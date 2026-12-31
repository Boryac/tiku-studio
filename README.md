<div align="center">

<img src="docs/images/banner.png" alt="Tiku Studio v3.2" width="100%" />

# Tiku Studio

**面向考试冲刺的在线刷题、高效背题与学习管理工作台**

智能安排每天该复习什么 · 汇总大家都容易错的题 · 一张 A4 纸塞下整本重点 · 带可视化管理后台

[![Version](https://img.shields.io/badge/version-v3.2.0-2563EB?style=flat-square&labelColor=0B0D14)](#版本演进)
[![Subjects](https://img.shields.io/badge/题库规模-415_题-22C55E?style=flat-square&labelColor=0B0D14)](#题库内容概览)
[![React](https://img.shields.io/badge/React-19.1-00B8FF?style=flat-square&labelColor=0B0D14)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&labelColor=0B0D14)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Backend-Python_3_Stdlib-10B981?style=flat-square&labelColor=0B0D14)](server/tiku_sync_server.py)

[功能预览](#界面与效果一览) · [能帮你做什么](#能帮你做什么) · [A4 速记打印](#a4-考前速记打印) · [题库概览](#题库内容概览) · [技术文档（开发/部署）](#系统架构与同步协议)

</div>

---

## 界面与效果一览

| 刷题工作台预览 | 今日战报导出（1080×2160） |
| :---: | :---: |
| <img src="docs/images/ui-preview.png" alt="Tiku Studio 刷题界面预览" width="580" /> | <img src="docs/images/daily-report-sample.png" alt="今日战报 PNG 导出样例" width="215" /> |

| A4 四色极限紧凑速记单（单张可塞 ~400 题） | 可视化管理后台（2.5D 立体知识舱） |
| :---: | :---: |
| <img src="docs/images/a4-compact-preview.png" alt="A4 四色极限紧凑速记单" width="320" /> | <img src="docs/images/admin-bi-preview.png" alt="管理后台 BI 面板演示图" width="560" /> |

> 说明：战报与管理后台预览图均为演示样例数据，不包含任何真实用户或隐私信息。

---

## 能帮你做什么

### 1. 更聪明的刷题与背题体验
- **自动排好复习节奏**：结合考试日期智能安排每天要复习的题目，避免“临考前堆成山”，也会自动识别反复出错的“顽固题”。
- **重点星标（`★ 重点`）**：老师划的重点或高频必考题会在题干旁和答题卡题号格上亮起醒目星标，一眼锁定核心题。
- **主观题口诀 + 挖空背诵**：63 道简答/论述题都配好了顺口速记口诀与采分关键词；支持“先遮住答案自己背 → 看提示 → 对答案”三段式背题。
- **填空不用死抠字眼**：支持常见同义词、缩写别名和多空乱序判分，部分答对也会给出提示；数学公式清晰排版，不再是一堆看不懂的符号。
- **「蒙对」也不放过**：做题后点一下「蒙对」，系统会自动把它加入重点复习，防止考试时真正掉坑。
- **避坑词高亮**：自动标出题干里的“不属于 / 不正确 / 必须 / 唯一”等容易看漏的限定词。

### 2. 「大家易错」群体避坑本
- 自动汇总所有人做错最多的题目（按去重后的真实人数排序，防单人重复刷错），直接告诉你**哪道题最容易丢分**、**大家最容易误选哪个选项**。
- 可一键切换「我的错题 | 大家易错」，还能勾选「仅未掌握」专攻还没拿下的高频难题。

### 3. A4 考前速记打印
专为考前快速扫读和纸质打印设计，提供 **「正常易读版」** 和 **「极限紧凑版」** 两种模式，重点强化了单张纸容纳度：
- **4 种紧凑排版方案**：
  1. **单科单纸**：单独选一科，配合「自动压进 1 张」按钮，自动匹配最合适的字号、栏数和边距。
  2. **多科单纸 · 合流**：多选科目连续行内混排，消灭一切空行与页边留白，一张 A4 最多可塞下 **400+ 道题**。
  3. **一张多区 · 独立**：用细实线把 1 张 A4 纸切分成互不干扰的区域（方便折叠或裁切），支持**横向条带 / 竖向分栏 / 四象限折叠**（选 3 科时第 4 格自动填入「`★ 重点与错题急救区`」）。
  4. **多科分页 · 各 1 张**：多选科目一键批量打印，每科自动从新的一页开始。
- **四色区分，不占多余空间**：深黑粗体**题干**、钴蓝**答案**、翠绿 **`^口诀`**、红底黄星 + 浅黄荧光底 **`★重点`**；也可一键切换为「黑白省墨」模式。
- **灵活可调**：纵向/横向、边距 `1.5–4mm`、分栏 `2–5 栏`、字号 `4–6pt`、按题型/重点/错题/收藏筛选；打印时在浏览器弹窗关闭「页眉和页脚」、勾选「背景图形」即可保留颜色标注。

### 4. 多端同步与冲刺小工具
- **账号云同步**：登录即可在电脑、平板、手机间自动同步做题进度、错题、收藏和复习计划；支持设置个人姓名资料；断网也能照常刷，联网后自动补传。
- **多样化冲刺模式**：顺序刷题、智能复习、随机洗牌、错题本（桌面支持双栏浏览）、收藏夹、背题模式、仿真模拟考试（支持草稿续考与题型得分雷达图）。
- **趣味与辅助工具**：60 秒闪电战、通勤语音听题、智能动态卡组、概念关联图谱、今日战报 PNG 导出、深浅色双主题切换。

### 5. 可视化管理后台（`/bi/admin`）
- **数据总览面板**：一屏看清总人数、今日活跃、累计作答、综合正确率、2.5D 立体知识舱视图、近 14 天趋势与运行检查清单。
- **错题排行与分布**：按科目/题型查看全站易错题、做错人数、最常误选选项与错因分布，支持导出表格与一键跳转改题。
- **云端大题库实时维护**：直接在网页里增删改题目、答案、口诀和 `★ 重点` 星标，支持 JSON 批量导入导出；保存后全站刷新立即生效，**不丢失任何人的做题进度**。
- **用户与系统管理**：新建账号、查看单人进度、清空记录、重置密码、封禁/解封（立即下线）、删除账号；支持全站顶部公告、注册开关、操作记录查询和一键下载完整数据库备份。

---

## 题库内容概览

| 科目 | 简称 | 单选 | 多选 | 判断 | 填空 | 简答/论述/计算 | 合计 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 计算机视觉 | `CV` | 60 | 0 | 39 | 54 | 40 | **193** |
| 大语言模型原理与应用 | `LLM` | 30 | 0 | 30 | 15 | 14 | **89** |
| 自然语言处理 | `NLP` | 59 | 1 | 43 | 21 | 9 | **133** |
| **总计** | — | **149** | **1** | **112** | **90** | **63** | **415** |

- 63 道主观题已配备速记口诀与采分点关键词。
- 12 道计算/公式题（共 55 处公式）已完成 KaTeX 严格校验排版。
- 支持通过管理后台实时修订与标星，也支持从 Markdown 笔记导入自定义题库。

---

<br />

## —— 以下为技术与开发文档 ——

---

## 系统架构与同步协议

<p align="center">
  <img src="docs/images/architecture.png" alt="Tiku Studio 系统架构" width="100%" />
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
    Note over UI,Local: 断网保持 offline，指数退避重试 (2s/5s/15s/30s)
    UI->>API: 2. 600ms 防抖或联网恢复 → PUT /bi/api/sync
    API->>API: 3. 校验 Origin/Referer 白名单 + HttpOnly Session + 封禁态
    API->>DB: 4. 读取云端 user_state 快照
    API->>API: 5. merge_subject_progress() 字段级 LWW-v4 合并
    Note right of API: 追加式去重 revlog · 模考 complete 优先 · smartDecks 合并
    API->>DB: 6. 原子写回最新状态并刷新统计缓存
    API-->>UI: 7. 返回合并后权威 state + updatedAt
    UI->>Local: 8. 覆盖本地并 clearDirty(userId)，状态置为 synced
```

---

## 技术栈与目录结构

- **前端**：React 19 · TypeScript 5.8 · Vite 6 · Tailwind CSS v4 · ECharts 5 · KaTeX · ts-fsrs · Motion · Fuse.js · cmdk · vaul · Sonner · vite-plugin-pwa
- **后端**：Python 3 标准库（零第三方依赖）· `scrypt` 密码哈希 · HttpOnly Cookie 会话 · SQLite WAL 模式
- **路由与解耦**：`/bi/` 为学生刷题前台，`/bi/admin` 通过 `React.lazy` 独立分包懒加载，前台零体积增加

```text
tiku/
├── docs/images/                  # README 视觉资产（横幅、架构图、界面、战报、A4、后台）
├── public/                       # PWA 图标资源 (icon.svg / pwa-192.png / pwa-512.png)
├── server/
│   └── tiku_sync_server.py       # 零依赖认证、LWW-v4 同步、大家易错、云端题库与后台 API
├── src/
│   ├── admin/                    # /bi/admin 懒加载后台（2.5D 立体知识舱、BI、题库、用户、系统）
│   │   ├── AdminApp.tsx          # 三段式悬浮顶栏与主题变量
│   │   ├── AdminOverview.tsx     # 数据总览 BI 面板
│   │   ├── KnowledgeBayStage.tsx # 纯矢量 2.5D 等距立体知识舱
│   │   ├── BalanceDiagram.tsx    # 定制 SVG 掌握/错题平衡图
│   │   ├── AdminWrongRank.tsx    # 全站错题分布与排行榜
│   │   ├── AdminBankManager.tsx  # 云端题库 CRUD / 重点星标 / 实时 KaTeX 预览
│   │   ├── AdminUserManager.tsx  # 用户管理、封禁、改密、单人进度详情与重置
│   │   ├── AdminSystemPanel.tsx  # 公告、注册开关、SQLite 备份下载与操作日志
│   │   ├── AdminLogin.tsx        # 独立管理员登录页
│   │   ├── EChartBox.tsx         # 响应式 ECharts 容器
│   │   └── adminApi.ts           # 后台 REST API 客户端
│   ├── components/               # 刷题前台核心组件
│   │   ├── CheatSheetModal.tsx   # A4 双版面 / 4 种紧凑方案 / 四色标注打印导出
│   │   ├── QuestionCard.tsx      # 题卡（支持 ★ 重点星、填空容错、置信度与错因）
│   │   ├── QuestionGridDrawer.tsx# 答题卡抽屉（题号格左上角展示重点星）
│   │   ├── AccountProfileForm.tsx# 账号姓名资料设置
│   │   ├── SettingsModal.tsx     # 响应式设置中心（桌面双栏 / 移动抽屉）
│   │   ├── AnalyticsModal.tsx    # 统计看板、True Retention、52 周热力图与战报
│   │   ├── MathText.tsx          # KaTeX 多定界符公式 + 避坑词高亮渲染
│   │   └── ...                   # 模考、闪电战、听题、图谱、智能卡组、分栏错题本等
│   ├── data/
│   │   ├── exams.ts              # 统一考期配置
│   │   └── subjects.json         # 标准化 415 题题库（内容哈希稳定 UID）
│   ├── hooks/
│   │   ├── useFullscreen.ts      # 全屏控制与手势保护
│   │   └── useQuizStore.ts       # 状态管理、云端题库覆写、revlog 与离线同步队列
│   ├── styles/
│   │   └── borv-tokens.css       # Borv-stl 令牌与 A4 双模式/多区打印样式
│   ├── types/quiz.ts             # 领域类型定义（含 isKeyPoint / Revlog / SmartDeck）
│   └── utils/                    # API、FSRS 调度、判分、战报 PNG、Markdown 导题等
└── vite.config.ts                # Vite + PWA Workbox 构建配置
```

---

## 本地开发与快速启动

### 1. 启动前端
```bash
npm install
npm run dev
```
访问 `http://localhost:5173/bi/`（后台为 `http://localhost:5173/bi/admin`）。

### 2. 启动后端同步服务（可选，开启账号与后台功能）
```bash
export TIKU_DB_PATH="./local-data/tiku.db"
export TIKU_ADMIN_USER="admin"
export TIKU_ADMIN_PASSWORD="change_me_please"
python3 server/tiku_sync_server.py
```
> 安全说明：管理员账号密码通过服务端环境变量在初始化时以 `scrypt` 哈希写入 SQLite，源码与仓库中不保存任何明文凭据。

### 3. 类型检查与生产构建
```bash
npx tsc --noEmit
npm run build
```

---

## REST API 契约

所有接口经由 `/bi/api/` 转发至 `server/tiku_sync_server.py`，写操作均校验 `Origin/Referer` 同源白名单。

| 分类 | 方法与路径 | 鉴权 | 说明 |
| :--- | :--- | :---: | :--- |
| 健康检查 | `GET /api/health` | 公开 | 返回服务状态与合并协议版本 (`lww-v4`) |
| 公开配置 | `GET /api/public/config` | 公开 | 下发注册开关与前台顶部公告配置 |
| 云端题库 | `GET /api/bank` | 公开 | 获取云端修订版题库（保留原 `uid`） |
| 认证 | `POST /api/auth/{register,login,logout}` / `GET /api/auth/me` | Cookie | `scrypt` 鉴权、封禁态拦截、更新最近登录时间 |
| 账号资料 | `GET/PUT /api/profile` | 登录态 | 读取/更新用户姓名资料 |
| 云端同步 | `GET/PUT /api/sync` | 登录态 | LWW-v4 双向合并进度、偏好、`revlog` 与自定义题库 |
| 大家易错 | `GET /api/crowd-wrong?subjectId=` | 登录态 | 按去重用户数与 Wilson 下界返回单科易错题统计（匿名无 PII） |
| 后台 BI | `GET /api/admin/overview` / `GET /api/admin/wrong-rank` | 管理员 | 全站 KPI、14 天趋势、时段分布、各科对比、错题排行榜 |
| 后台题库 | `GET/PUT /api/admin/bank` / `POST /api/admin/bank/reset` | 管理员 | 校验并实时发布云端题库覆盖层，或一键还原默认题库 |
| 后台用户 | `GET/POST /api/admin/users` / `DELETE /api/admin/users/:id` | 管理员 | 用户搜索筛选、新建、删除 |
| 后台操作 | `POST /api/admin/users/:id/{ban,reset-password,role,reset-progress}` | 管理员 | 封禁（立即清会话）、改密、提降权、按科/全科重置进度 |
| 系统与备份 | `GET/PUT /api/admin/system` / `GET /api/admin/backup` / `GET /api/admin/audit-logs` | 管理员 | 公告与注册开关、SQLite 在线快照下载、操作审计日志 |

---

## 部署与运维要点

- **Nginx 静态资源与防白屏策略**：
  - `/bi/assets/` 建议配置 `try_files $uri =404;` 与 `Cache-Control: public, max-age=31536000, immutable`；
  - `/bi/`、`/bi/index.html`、`/bi/sw.js`、`/bi/registerSW.js`、`/bi/manifest.webmanifest` 建议配置 `Cache-Control: no-cache, no-store, must-revalidate`，避免发版后旧 Service Worker 请求已删除哈希资源导致白屏。
- **数据安全**：SQLite 开启 WAL 模式，配合在线 `Connection.backup()` 一键快照导出与每日定时备份。
- **开源与隐私**：仓库已脱敏，不含任何真实域名、服务器地址、个人课表或明文凭据；生产部署可通过环境变量 `TIKU_ALLOWED_HOST` 配置同源白名单域名。

---

## 版本演进

- **`v3.2.0`**：
  - **A4 考前速记打印引擎重构**：支持正常易读版 + 极限紧凑流式版（**单科单纸 / 多科单纸合流 / 一张多区独立折叠 / 多科分页**）、四色区分与重点黄底标注、KaTeX 行内压平与一键「自动压进 1 张」。
  - **重点星标（`★ 重点`）体系**：题卡、答题卡题号格与后台题库编辑器全链路打通，更新 5 道大模型主观题答案并同步云端题库 `v2`。
  - **账号姓名资料与竖屏顶栏优化**：新增账号真实姓名设置；修复竖屏手机端错题模式切换胶囊重叠问题。
  - **稳定性修复**：修复 `App.tsx` 早返回后调用 Hooks 触发的已登录白屏（React #310），优化 Nginx 缓存与 `404` 资产回退策略。
- **`v3.1.0`**：新增 `/bi/admin` 独立管理后台与 BI 数据中心（2.5D 等距立体知识舱、定制 SVG 平衡图、云端题库维护、用户封禁/改密/删号、系统公告、注册开关、在线 `.db` 备份与审计日志）。
- **`v3.0.0`**：融合开源刷题/记忆项目最佳实践（LWW-v4、`revlog` 真实留存率、52 周热力图、90 天负载均衡、智能动态卡组与无损突击、概念图谱、Markdown 导题、分栏错题本、大家易错榜、响应式设置中心）。
- **`v2.x`**：引入 FSRS 考期压缩、填空容错/部分得分、主观题速记口诀与三段式挖空、KaTeX 计算题公式排版、信号橙战报 PNG、离线脏队列与 Origin 安全防护。
- **`v1.0`**：多科目刷题工作台初版与云同步上线。
