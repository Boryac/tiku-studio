# Tiku Studio v2.3

多科目期末刷题与 FSRS 间隔重复云同步系统（React 19 + Vite 6 + Tailwind CSS v4 + KaTeX + ECharts + Python SQLite LWW-v3）。

## 核心特性

- **多科目与稳定 UID**：涵盖计算机视觉（193 题）、大语言模型原理与应用（89 题）、自然语言处理（133 题），共 415 题及 63 道主观题速记口诀；所有题目基于内容哈希 UID 实现无损进度迁移。
- **公式渲染**：全面支持 `$$...$$`、`$...$`、`\[...\]`、`\(...\)` KaTeX 渲染与可横向滚动公式卡片，12 道计算/公式题已完成分步排版。
- **精准记忆与复习**：
  - `ts-fsrs` 调度并自动联动考期上限（考前一天 `22:00` 前）
  - 填空题同义词映射、多空乱序匹配与轻量编辑距离容错
  - 选项动态洗牌（自动跳过位置依赖选项）
  - 主观题采分点挖空背诵与口诀渐进提示
  - 题干避坑词高亮、把握度校准（隐性错题自动回炉）与错因标签
- **多模态与冲刺工具**：
  - 60 秒闪电战（键盘极速连击 + 渐进音效）
  - 通勤听题语音播报（Web Speech API + MediaSession）
  - A4 双栏救命纸打印/PDF 导出
  - 学习统计看板、24h/72h 遗忘临界雷达与每日战报 PNG
  - 仿真期末模考（权重计分 + 主观题自评 + 分题型雷达图）
- **账户与云同步**：Python 标准库后端（`scrypt` 密码哈希、HttpOnly Session、Origin/Referer 白名单校验、SQLite WAL + 字段级 LWW-v3 合并），前端支持离线变更队列与指数退避重试。
- **跨端体验**：Borv-stl 视觉风格（日间光感 / 暗黑电光），二级折叠设置菜单，PWA 离线缓存，手机竖屏与平板/桌面横屏适配。

## 本地开发

```bash
npm install
npm run dev
```

生产构建与类型检查：

```bash
npx tsc --noEmit
npm run build
```

## 服务端运行

```bash
python3 server/tiku_sync_server.py
```

默认监听 `127.0.0.1:4310`，可通过环境变量 `TIKU_HOST`、`TIKU_PORT`、`TIKU_DB_PATH` 配置。
