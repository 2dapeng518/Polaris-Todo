# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

<!-- Electron 桌面应用：渲染层是 Chromium + React，视觉语言按 web 处理；
     产品只发布 Windows 11 构建，见 Operating Context。 -->

## Users

Windows 11 个人用户，用 Polaris 管理自己每天的工作与生活待办。典型处境：不想把任务清单交给需要注册账号的云服务，希望数据留在自己的机器上（或自己指定的网盘同步文件夹里）；常用键盘，讨厌需要鼠标点来点去的界面；装好之后希望它安静地待在托盘里，需要时一个全局热键就能唤起。

## Product Purpose

Polaris 是一个本地优先的 Windows 11 待办应用：任务存在本机 SQLite 文件里，不需要账号，默认不联网。它提供八个视图（今天 / 即将到来 / 日历 / 四象限 / 全部任务 / 已完成 / 统计 / 回收站）、中英双语的输入驱动自然语言快速添加、日历套件（年 / 月 / 周 / 日 / 日程 / 多日 / 多周）、子任务与标签、提醒与重复、富文本备注与附件，以及托盘驻留、全局热键与后台自动更新。成功的样子是：用户装好之后几乎想不起它，但它一直在。

## Positioning

三件事同时成立，而同类产品通常只能占其中一两件：

1. **本地优先、数据自持**——数据在用户自己的 SQLite 文件里，没有账号体系、没有云同步服务；要上云由用户自己的网盘客户端完成，数据目录可整体迁移。
2. **原生 Windows 桌面手感**——托盘、全局热键、原生窗口控件、单实例设置窗口、静默自更新，都是桌面应用该有的样子，而不是套壳网页。
3. **本地 MCP 可调用**——应用内置本地 MCP 服务，外部 AI 或自动化工具可以读写任务，这是纯 web 待办产品无法诚实提供的机制。

## Operating Context

- 目标平台 Windows 11；NSIS 一键安装到当前用户目录（`%LOCALAPPDATA%\Programs`），无需管理员权限。
- 自动更新走 GitHub Releases（后台差量下载、退出时静默安装）；安装包未签名，首次运行可能出现 SmartScreen 提示。
- 应用常驻托盘，全局热键默认 `Ctrl+Alt+P`；托盘菜单固定四项：打开 / 设置 / 检查更新 / 退出。
- 数据目录默认在 Electron userData，可迁移到任意文件夹（包括网盘同步目录）；指针文件 `data-location.json` 位于默认数据目录根。
- 自动备份写数据目录 `backups/` 的完整 ZIP（manifest + `attachments/`），保留最近 21 份；周期可配（关闭 / 每 12 小时 / 每 24 小时 / 每 3 天 / 每 7 天，默认每 24 小时）。空间软配额默认 30GB（可设「不限」）：用量到 80% 提醒，到 100% 暂停新的自动备份，不自动删旧。数据库损坏时改名隔离后重建，绝不静默覆盖。
- 开发与验证：`npm run dev` / `build` / `smoke` / `typecheck` / `verify:themes|datetime|pure` / `check:brands`；无 ESLint、Prettier、vitest，测试层是 verify 脚本加真实 UI 冒烟。

## Capabilities and Constraints

- 八个视图与侧栏工作流分组；已完成区默认折叠；项目六色与标签筛选互斥。
- 快速添加解析是**输入驱动**的中英双语（与界面语言无关），可识别截止时间、时间段、项目、优先级，并给出可撤销 chip。
- 任务多选：长按或 Shift/Ctrl 进入多选，支持批量删除；批量条覆盖在页脚，不改变列表高度。
- 命令面板（`Ctrl+K`）：搜任务标题、项目名与备注正文并标出命中来源；也能切视图、新建任务或项目、快切主题。
- 重复任务：每天 / 工作日 / 每周 / 每月 / 每年；推进锚点可选**按到期日**或**按完成日**——后者以完成那一刻重新起算，提前与逾期完成都不漂移。
- 日历七个子视图共享锚点日；月/周/日任务块按项目颜色着色；支持拖拽创建/移动/改时长。天气**明确不做**（依赖持续联网，与本地优先冲突）；外部日历支持只读订阅叠加（URL 源 + 本地 .ics，失败保留旧缓存，事件不参与任务列表/搜索/统计，没有启用 URL 源时零请求）与 ICS 导入/导出。
- 数据层：better-sqlite3（WAL），迁移按 `PRAGMA user_version` 顺序追加，已发布迁移块不改；时间戳统一 ISO UTC，日分组与格式化在渲染层。
- 进程边界：`src/main` 唯一特权进程；renderer 在 `contextIsolation` + `sandbox` 下运行，无 Node；IPC 契约链为 `shared/types.ts` → `preload/index.ts` → `main/ipc.ts`（zod 校验）→ `main/db.ts`。
- 附件：单文件 20MB、单任务 20 个；图片走自定义协议 `polaris-attachment://`，SVG 不进预览白名单。
- 备份：完整 ZIP 备份（schema v1–v7 兼容，当前导出 v7）覆盖项目、任务、回收站、子任务、标签关联、计划时间段与附件字节；导出导入都走流式读写，导入只新增不覆盖，附件按 id 补缺，缺失文件计入结果。旧版 JSON 备份（v1–v4）仍可导入，只是不含附件。
- 首启引导：全新库首次启动生成十步操作指引示例（固定 ID `guide-step-N`），只在新库生成一次；没有手动载入示例的入口。
- 设置窗口：独立单例子窗口，七个分区——外观 / 常规 / 快捷键 / 日历 / 数据与备份 / 本地 MCP 服务 / 关于（固定最后）；关闭是隐藏而非销毁，再次打开即时呈现。
- 双语：所有用户面文案走 `src/shared/i18n/` 字典，禁止硬编码单语字符串；MCP 工具名与描述保持英文；CSV 表头不本地化。
- 版本按 SemVer，行为变化在同一提交里递增 `package.json` + lockfile；README 中英双语镜像同步。
- 仓库有品牌词守卫（`npm run check:brands`）：跟踪文件、提交说明与 tag 中不得出现被禁止的品牌名称。

## Brand Commitments

- 产品名 **Polaris**，界面中不翻译；中文副名「北极星」出现在完整品牌标里。
- 品牌标为「晶体星」：深蓝浅色版用于浅色环境、冰蓝深色版用于深色环境；透明 PNG 资产在 `build/brand/`，程序图标由 `npm run make:icon` 从同一套品牌 PNG 派生（大尺寸带 POLARIS + 北极星字标，小尺寸与托盘用纯星标）。
- 界面主色是青绿信号色，六个主题（三深三浅）共用同一信号色相；品牌标不改变界面主色。
- 声音：安静、克制、准确；不用营销腔，不编造状态（不做「已连接 / 保存中 / 已保存」假状态灯）。
- 许可证 MIT；第三方字体（Inter / Manrope / Noto Sans SC / Geist Mono，SIL OFL 1.1）与图标（Phosphor，MIT）的声明随安装包提供。

## Evidence on Hand

- `README.md` / `README.en.md`：功能一览、安装与更新说明、快速添加识别规则，是用户面事实的权威。
- `docs/screenshots/`：六主题 × 中英文的真实界面截图（主界面、日历、详情、四象限、统计、设置、命令面板等）。
- `design-system/polaris-design/SKILL.md` 与 `references/`：视觉决策权威（一颗四角星、一个青绿信号色、夜冷墨日暖瓷、Manrope/Inter/Noto Sans SC/Geist Mono）。
- `build/brand/`：品牌标透明 PNG（logo/mark × light/dark），`build/icon.png|ico|icns`：程序图标。
- `docs/日历套件实施计划-2026-11-25.md`：日历套件实施计划。
- 不存在：用户访谈、客户案例、付费/定价数据、性能基准；未来工作不得编造。

## Product Principles

1. **数据不出机器是默认。** 任何需要持续联网或外部服务的功能，先证明不违背本地优先，再谈做不做。
2. **安静优先于表达。** 界面不抢注意力；状态必须真实，宁可没有提示，也不编造中间态。
3. **键盘是主路径，鼠标是补充。** 每个高频动作都要有键位，焦点管理属于功能而不是装饰。
4. **桌面应用的完整性。** 托盘、全局热键、单实例、自更新、数据可迁移，这些不是加分项而是产品本体。
5. **双语与文档是交付物。** 用户面文案走字典、README 双镜像、行为变化同提交涨版本——漏了这些就等于没做完。

## Accessibility & Inclusion

- 主题对比度按 WCAG AA 校验（`npm run verify:themes`），焦点环不得与所在表面同色。
- 动画遵循 `prefers-reduced-motion`（`MotionConfig reducedMotion="user"`）；焦点陷阱与恢复、图标按钮必有可读 label、装饰图标 `aria-hidden`。
- 图标命中区不小于 24px（WCAG 2.5.8），窗口最小宽度 980px 保证横向空间。