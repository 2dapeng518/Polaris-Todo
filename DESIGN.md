---
name: Polaris
description: 本地优先的 Windows 11 待办应用——夜墨昼瓷的安静界面，一个青绿信号色
colors:
  signal-teal-night: "#5EEAD4"
  signal-teal-day: "#0F766E"
  on-signal-night: "#07110F"
  on-signal-day: "#FFFFFF"
  star-violet: "#A78BFA"
  night-ink-950: "#080A0F"
  night-ink-900: "#0D1018"
  night-ink-800: "#12161F"
  night-ink-700: "#1E2430"
  night-panel: "#10141C"
  night-sidebar: "#05070B"
  day-panel: "#FFFFFF"
  day-sidebar: "#ECEBE6"
  night-text: "#E8ECF4"
  night-text-secondary: "#9AA4B2"
  night-text-tertiary: "#7A8494"
  day-paper-50: "#F4F3EF"
  day-paper-100: "#FBFAF7"
  day-paper-200: "#E5E1D8"
  day-paper-300: "#D2CEC3"
  day-text: "#14120F"
  day-text-secondary: "#5F5A51"
  day-text-tertiary: "#6B655B"
  attention-night: "#FBBF24"
  attention-day: "#B45309"
  danger-night: "#FB7185"
  danger-day: "#BE123C"
typography:
  display:
    fontFamily: "Manrope Variable, Noto Sans SC Variable, Segoe UI Variable Display, sans-serif"
    fontSize: "34px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  heading:
    fontFamily: "Manrope Variable, Noto Sans SC Variable, Segoe UI Variable Display, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Inter Variable, Noto Sans SC Variable, Segoe UI Variable Text, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  body-small:
    fontFamily: "Inter Variable, Noto Sans SC Variable, Segoe UI Variable Text, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter Variable, Noto Sans SC Variable, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.06em"
  mono-metric:
    fontFamily: "Geist Mono Variable, Noto Sans SC Variable, Cascadia Code, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 400
    fontFeature: "tabular-nums"
rounded:
  element: "6px"
  control: "8px"
  component: "12px"
  container: "16px"
  pill: "999px"
spacing:
  xxs: "2px"
  xs: "4px"
  sm: "8px"
  control: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.signal-teal-night}"
    textColor: "{colors.on-signal-night}"
    typography: "{typography.body-small}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "28px"
  button-primary-hover:
    backgroundColor: "{colors.signal-teal-night}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.night-text-secondary}"
    typography: "{typography.body-small}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "28px"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.night-text-secondary}"
    typography: "{typography.body-small}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "36px"
  nav-item-active:
    backgroundColor: "{colors.night-ink-800}"
    textColor: "{colors.night-text}"
  card:
    backgroundColor: "{colors.night-ink-900}"
    textColor: "{colors.night-text}"
    rounded: "{rounded.component}"
    padding: "16px"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.night-text-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
    height: "20px"
  input-inline:
    backgroundColor: "transparent"
    textColor: "{colors.night-text}"
    typography: "{typography.body}"
    rounded: "0px"
    height: "28px"
---

# Design System: Polaris

## Overview

**Creative North Star: "Still Point at Night"**

Polaris 是一天中最安静的那个点。它借夜空的沉着与好纸的清晰：一颗星用来定位，一个青绿信号用来行动，其余全部退让。夜是冷墨，日晨暖瓷，四角星是两边共同的常量。界面应该像一件做得好的桌面工具——精确、温暖，从不装饰。

系统的张力是**技术精度被人性的安静软化**。密到好用，静到能在里面思考。六个主题（夜阑、暮蓝、松墨、昼白、暖砂、天蓝）不是六个皮肤，而是同一套材质在冷/暖两个温度带上的六种落点；信号色的色相在所有主题中保持一致，主题改的只是画布温度。

**Key Characteristics:**
- 一个信号色（青绿）承担所有动作与成功；琥珀只做注意力；星紫只属于品牌标
- **表面优先**：静态块用「实色表面 + 双层柔阴影」分层，1px 线只留给控件边界、面板内分割与侧栏托盘
- 层级由字号与字重承担，不靠色块堆叠；阴影只表达「浮起」，不做装饰
- 夜墨与昼瓷是两种材质，不是互为反色
- 键盘是一等公民：每个自绘控件都有可见焦点环

## Colors

夜与昼的两套中性温度 + 一个恒定的青绿信号，是本系统全部的颜色故事。

### Primary
- **Signal Teal / 信号青**（夜 `#5EEAD4`，日 `#0F766E`）：唯一的主行动色。主按钮、完成勾选、进度环、活动导航图标、成功状态都用它。它在任意一屏上的占比应该很小——出现即意味着「这里可以行动」。
- **On Signal**（夜 `#07110F`，日 `#FFFFFF`）：信号色上的文字与图标，保证对比度。

### Tertiary
- **Star Violet / 星紫**（`#A78BFA`）：只属于品牌标与空状态构图的渐变终点，不是 UI 强调色。任何按钮、导航、勾选框都不允许使用紫。

### Neutral
- **Night Ink / 夜墨**（`#080A0F` → `#0D1018` → `#12161F` → `#1E2430`）：深色主题的画布、卡片、输入与边框阶梯。冷调，不是纯黑。
- **Day Porcelain / 昼瓷**（`#F4F3EF` → `#FBFAF7` → `#E5E1D8` → `#D2CEC3`）：浅色主题的画布、卡片、输入与边框阶梯。暖调，不是纯白。
- **Night Text**（`#E8ECF4` / `#9AA4B2` / `#7A8494`）与 **Day Text**（`#14120F` / `#5F5A51` / `#6B655B`）：三级文字，前景永远从对应的材质阶梯里取。
- **Attention**（夜 `#FBBF24`，日 `#B45309`）与 **Danger**（夜 `#FB7185`，日 `#BE123C`）：提醒/临期与破坏性/逾期。琥珀永远不是主行动色。

### Surface Ladder / 表面阶梯

界面只有四级表面：**画布**（`--bg`）→ **内联卡**（`--surface-1`：任务分组、设置卡、日历格）→ **浮起面**（`--panel-bg`：快速添加、菜单、详情）→ **模态**（`--panel-bg` + 三级阴影）。表面一律**实色**：半透明面叠在画布上会透出色温，卡片永远「脏」一点。深色阶梯为 `#080A0F` → `#13161E` → `#181C25`；浅色为 `#F4F3EF` → `#FFFFFF`（内联卡与浮起面同白，靠阴影层级区分）。每级必须差出一档肉眼可辨的亮度——近黑画布上 2% 的白只有 1–2 个 RGB 点，读不出分层。

### Named Rules
**The One Star, One Signal Rule.** 青绿是动作与成功，琥珀是注意力，紫色只属于品牌标。同一屏里不允许出现第二个强调色；品牌渐变只出现在星标与空状态，绝不上按钮、导航或勾选框。

**The Night and Day, Not Inverted Rule.** 深色是冷墨、浅色是暖瓷，两者是独立调过的材质。永远不要用一个模式反色得到另一个模式。

**The ICS Semantic Pair Rule.** 订阅事件的「休 / 班」色（`#E5484D` / `#10B981` 系）只用于日历事件条的内容分类，不进入 UI 强调色，也不随主题变化——它们编码的是日历内容本身，不是界面动作。

## Typography

**Display Font:** Manrope Variable（中文回退 Noto Sans SC Variable）
**Body Font:** Inter Variable（中文回退 Noto Sans SC Variable）
**Label/Mono Font:** Geist Mono Variable（数字、日期、时间、计数）

**Character:** Manrope 的几何骨架给标题一点棱角，Inter 在正文里保持中性可读，Noto Sans SC 承担全部中文，Geist Mono 只做数据纹理——计数、时间戳、日期。这四者的分工是这套系统字体的全部性格。

### Hierarchy

字号只有一条阶梯，全部落在 14 个 token 上（`globals.css` 的 `--type-*`）。层级先看字号，再看字重，最后看颜色；同一屏最多三层。

- **Display**（600，34px，1.15，-0.02em）：视图标题（今天 / 日历 / 统计）。一屏只有一个。
- **Heading**（600，24px，1.2，-0.02em）：详情标题、欢迎标题。
- **Page**（600，20px，1.3，-0.01em）：设置页标题、桌面小组件标题。
- **Subheading**（600，18px，1.35，-0.01em）：提醒标题、关于页品牌字。
- **Title**（600，16px，1.4）：空状态标题、卡片标题、窗口标题。
- **Lead**（400/600，15px，1.5）：对话框标题、品牌名、紧凑头部标题。
- **Body**（400，14px，1.5）：任务标题、正文、命令面板输入。
- **备注正文**（400，15px，1.75）：富文本阅读口径；h1 / h2 / h3 用 20 / 18 / 16px、1.35 行高、600 字重。沉浸书写正文 18px / 1.9，标题 28 / 24 / 20px。
- **Body Small**（400，13px，1.5）：导航项、设置行、日历 chip、描述。分组区头升为 600、0.04em。
- **Compact**（400/600，12px，1.5）：菜单行、控件值、按钮、次级控件文字。
- **Caption / Label / Mono Metric**（400/600，11px）：时间戳、元数据、分区小标签、计数与日期。中文标签字距 0.04–0.06em，英文大写可用 0.1–0.12em。
- **Micro Numeric**（400/600，10px）：数字角标、图表轴、年格与迷你月历数字。只给数字与拉丁字符，不承担中文句子。
- **Keycap**（400/600，9px）：`kbd` 键帽与时间轴时刻，仅拉丁/数字。

微调档不是新层级：10px 的数字角标仍是 Caption 的语义，只是住进了 16px 高的格子；9px 的键帽仍是 Label 的语义，只是住进了 18px 高的键帽。任何一个档位都不允许出现 10.5 / 11.5 / 12.5 / 14.5 / 15.5 / 17 / 21 这类半像素碎档。

### Named Rules

**The One Ramp Rule.** `font-size` 只能引用 `--type-*` token，不写裸值。`npm run verify:type` 守着 14 档 token、引用完整性、以及 400/500/600 三档字重；新增尺寸先改设计系统，再加 token。

**The Type Carries Hierarchy Rule.** 层级由字号、字重与字距承担，不靠色块、边框或阴影堆叠。如果一段文字需要靠加框才能被发现，说明层级没做对。

**The Three Weights Rule.** 字重只有 400（正文）/ 500（中等强调、指标）/ 600（标题、标签、数字强调）。不用 650、700；600 不够醒目时，先加大字号或换颜色，不要继续加粗。

**The Eleven Floor Rule.** 中文永远不小于 11px；9/10px 只给拉丁字母与数字（键帽、图表轴、日历网格里的数字）。Manrope 永远不小于 18px（更小尺寸下它的性格就消失了）。

## Layout

8px 基础网格，12px 是紧凑控件的例外。窗口最小宽度 980px，标题栏高 48px，侧栏展开 252px / 收窄 60px（展开与收窄共用同一个宽度变量，网格首列与侧栏同源）。

主界面是「侧栏 + 内容」两列：侧栏承载视图、项目、标签与设置入口；内容区自上而下是标题行、快速添加、任务列表。宽屏（≥1180px）时任务详情是右侧内联列，窄于 1180px 变成模态抽屉——这是本系统唯一的主要响应式切换点，其余断点（1100 / 960 / 900 / 800 / 720）只做密度与排布的微调。

内容测度：列表与设置 960px（1440 视口起 1040px）；数据视图（日历 / 矩阵 / 统计）1120px（1440 起 1280px、1760 起 1440px）。页面左右留白固定 32px（`--shell-gutter`），测度只放宽宽度，不放大字号与行高。

密度节奏：导航项 36px、按钮 28px 高；任务行约 60px（标题 + 元数据两行、纵向 padding 8），紧凑档（≤620px 高）收紧到 55.5px；区块间距 24px，页面级呼吸 32–48px。日历与统计这类数据视图允许更密的网格，但不改变字号阶梯。

## Elevation & Depth

**Surface-first，线只给控件。** 静态块（任务分组、设置卡、空态）用「实色表面 + 双层柔阴影」分层，不画描边；1px 线只保留在必须界定控件的地方：按钮/输入/键帽的边界、面板内的组头分割、侧栏托盘的右缘。阴影只表达高度，不做装饰：内联卡一层贴近的柔影，浮起面（快速添加、菜单、详情）加重，模态（命令面板、确认框、欢迎页）最重。系统没有玻璃拟态，内容表面永远不透明；模糊只允许出现在遮罩层。

### Surface Depth / 窗口深度

深色主题分「托盘 + 纸面」：侧栏 `--sidebar-bg` 比画布暗一档，配一条 6% 极淡右线；主区是画布，任务分组各自是一块 `--surface-1` 面板。浅色主题保留整张暖瓷纸：侧栏只比画布略深，线几乎无感，结构靠白卡浮起。两种材质各自成立，不是互为反色——同一块均匀的黑在任何主题里都读不出窗口深度。

### Shadow Vocabulary

双层结构：贴近的 contact shadow 定边界，大扩散的 ambient shadow 表达高度。所有阴影都是低透明度、无硬边，禁止「一圈均匀黑边」式的旧式投影。

- **Level 1**（`--shadow-1`，白+柔双层）：任务分组、设置卡、空态等内联卡。
- **Level 2**（`--shadow-2`）：快速添加、Toast 等浮起面。
- **Level 3**（`--shadow-3`）：命令面板、确认框、欢迎页等模态。

### Named Rules

**The Shadow Is Height Rule.** 阴影只回答「它比画布高多少」，不参与装饰。同一个面上不允许叠加第二种阴影词汇；行、按钮、输入框没有阴影。

**The Line Is Control Rule.** 1px 线属于控件边界（输入、按钮、键帽）与必要分割（组头、侧栏托盘），不属于卡片轮廓。卡片靠表面与阴影分开，不靠描边。

## Shapes

圆角阶梯：2px（拖拽落点）→ 3px（日历 chip、进度条）→ 4px（日期格、复选框）→ 6px（小控件、色板、日历数据格）→ 8px（按钮、行、导航项、字段 sm）→ 10px（搜索框、字段 lg、编辑器外壳）→ 14px（卡片、菜单、快速添加、浮层）→ 18px（模态）→ 999px（只给标签与状态 pill）。

### Inner Radius / 内嵌子控件

容器里的子控件（菜单行、工具按钮、键帽、图表格子）用 7 / 5 / 4 / 3 / 2px 五档，规则是**比所在容器小 2–4px**，不单独用于卡片：7px 住在 10–12px 容器里（菜单行、笔记工具钮），5px 是键帽与年份格，4px 是代码片段、复选框与日期选择器格子，3px 是进度条与日历事件 chip，2px 是拖拽落点与导航 active 指示条。子控件圆角永远小于父容器，视觉上才不会出现「双层圆角打架」。

任务行永远不是胶囊；卡片圆角不超过 18px。边框策略：静态卡与面板无描边（表面 + 阴影分层）；输入框 1px 常规边框、聚焦转信号色；主按钮无边框，次按钮与破坏性按钮 1px 可见边框；侧栏与面板内的组头用 1px 分割线。

几何语言以「四角星 + 圆角矩形」为骨架：星形只出现在品牌标、空状态构图与完成勾选的动效里，其余形状都是安静的圆角矩形。

## Components

### Buttons
- **Shape:** 8px 圆角（`--radius-control`），28px 高。
- **Primary (main surface):** 信号青实底 + on-signal 文字，`0 12px` 内边距，12px/600 字重；悬停用 `filter: brightness(1.06)` 提亮，不用换色。主表面只留一个实心主按钮（如快速添加的「添加」）。
- **Popover primary:** 紧凑浮层里的提交（标签「保存」、日期「确定」）用 accent tint：`rgba(accent, .14)` 底 + `rgba(accent, .4)` 描边 + `--accent` 文字，悬停加深到 `.22`；不在小卡里压实心深色块。与矩阵编辑的「保存」同一语言。
- **Popover close:** 多选浮层（标签）的退出用标题行右上角 ×，不再在底部放「完成」；「保存」本身是提交，保存后自动收起。只选已有标签时点 × / 外侧 / Esc 收起，选择已即时生效。
- **Secondary / Ghost:** 透明底 + `--text-secondary` 文字，悬停时出现 `--hover` 表面，1px 可见边框只用于需要界定的场合；浮层里的清除 / 取消走这一档。
- **Focus:** 焦点环颜色必须与所在表面不同色；信号色实底按钮的焦点环用 `on-accent` 并内缩（`outline-offset: -3px`），避免环压在按钮外缘显得像第二层边框。Tint 按钮用默认 accent 外环。
- **Disabled:** 文字按钮用 `--surface-2`（次要按钮用透明底）+ `--text-tertiary`，`cursor: not-allowed`，**不整颗降 opacity**——整颗透明度会把实心底色和文字一起稀释，白字落在浅薄荷上几乎不可读。只有纯图标控件才允许用 opacity 表达禁用。

### Chips / Tags
- **Style:** 透明或表面色底、1px 常规边框、999px 胶囊（唯一允许胶囊的元素）、11px/600 标签字。
- **State:** 选中时换信号色描边与文字；优先级 chip 用「形状 + 文字 + 颜色」三重编码，绝不只靠颜色。
- **Priority chip:** 16px 高、行高同值，同色 10% 底、无描边。高度是 content-visibility 占位与列表锚定的基准，chip 不许撑行。

### Task Detail / 详情栏

详情栏是「标题 → 属性行 → 正文 → 内容分区 → 托盘」五段，任何两段都不允许共用同一套字号/颜色/形状；正文是唯一会伸缩的区域：

- **Title:** 24px/600 display，最多三行（88px），顶格。收起按钮浮在右上角（28px；宽屏列落在标题栏下沿之下），不单留一条头部。
- **Property row:** 标题下一条 28px 行。有值的属性（截止 / 时间 / 提醒 / 重复 / 标签 / 项目 / 优先级）各占一枚胶囊：28px、`--radius-control` 8px 圆角、12/600 `--text-secondary`，图标 + 读数，字段名只给读屏；日期/时间读数用 12px Geist Mono + tabular。标签是唯一保留 999px 胶囊的属性（24px、11/600、1px 边框）。没填的属性不占位置，收进行尾 28px 的「＋」，点开是菜单（32px 行、13px/400 secondary）。逾期只染截止胶囊（`--warning`），已设提醒用 `--accent`。胶囊多时自动折行，右端两个 26px 工具按钮（正文格式「Aa」/ 沉浸书写）靠右留在首行。
- **Notes:** 无边框纸面，撑满属性行与底部托盘之间的全部高度（下限 200px），是详情里唯一的内层滚动区；15px/1.75，文字与标题左缘对齐，悬停一层 `--hover` 浅底（左右各出血 10px）。
- **Floating toolbar:** 格式工具栏平时不出现；点「Aa」后作为浮层盖在纸面的上缘或下缘——开在光标的另一侧，不盖住正在改的文字。实色 `--panel-bg` + 1px `--line-strong` + `--shadow-2`、10px 圆角、26px 工具按钮（7px 圆角）；打开与收起都不挤动正文。沉浸书写里同一根工具栏改回常规流并钉底。
- **Section header**（附件 / 子任务）：13px/600 `--text-secondary`、0.04em，上边距 12px。
- **Tray:** 正文下方一条 1px `--line` 分隔 + 28px 行，两个 ghost 入口（子任务 / 附件，12/600 tertiary）。分区为空时默认收起，有内容才展开并带计数（「子任务 1/3」「附件 2」）；也能手动收起，把高度让给正文。
- **Action button**（添加附件）：24px、7px 圆角、12/600、1px 边框。
- **Chip / option**（弹层里的项目、重复预设、标签）：24px、999px 胶囊、11/600、1px 边框。形状（胶囊 vs 圆角矩形）是「选项 vs 按钮」的第一信号，11 vs 12px 是第二信号。
- **Footer:** 删除 11/400 tertiary（hover danger）、保存状态居中（出错时 danger + 重试）、Esc 提示 11/400 tertiary。

### Cards / Containers
- **Corner Style:** 14px（内容卡、任务分组、菜单）/ 18px（模态）。空态不画面板，无圆角需求。
- **Background:** `--surface-1`（实色）；浮起面用 `--panel-bg`。
- **Border:** 无。卡片靠表面亮度差 + `--shadow-1` 分层。
- **Task section:** 每个分组（今天要做 / 无截止 / 已完成）是一块 14px 圆角面板：`--surface-1` 实色底、`--shadow-1`、组头下 1px 分割线。行 hover 只换表面色，不补边框——面板已有阴影边界，行再描边会读成「盒中盒」。
- **Shadow Strategy:** `--shadow-1`（见 Elevation & Depth）。
- **Internal Padding:** 16–24px（`--space-md` / `--space-lg`）。

### Desktop Widget / 桌面小组件
- **Window:** 宽 360 DIP。尺寸四档：自适应（默认，窗口贴着内容走，最高 640）/ 紧凑 300 / 标准 460 / 舒展 640（固定高度）；不做自由缩放，改档位时保持底边不动；自适应档内容变高时同样底边不动往上长，顶边快越出屏幕时改成顶边不动往下长。底边 8px 拖拽带可在固定档之间预览，松手吸附到最近档位（顶边不动），等于从自适应改回固定高度。
- **Card:** 14px 圆角 + `--surface-1` 实色；因为背景是不可控的壁纸，**这是唯一允许 1px `--line-strong` 边界的卡片**，帮助从桌面 wallpaper 上分离；阴影用 `0 10px 26px rgba(var(--shadow-rgb), .42)`，不用玻璃/模糊。固定档下卡片填满窗口；自适应档卡片只有内容那么高，窗口外只留 8px 阴影余量。
- **Header:** 拖动区，`cursor: grab`，两行：第一行是 11px `--text-tertiary` 日期和右侧四个 28px 图标（添加任务 / 尺寸菜单 / 打开 Polaris / 关闭）；第二行「今天」20px display + accent 计数、12px/600 `--danger` 的「逾期 n」（没有逾期时不出现），右端 11px Geist Mono 的「完成 x/y」。头部底边是一条 2px 进度线（`--line` 轨道 / `--accent` 填充），同时充当与列表的分隔线。双击标题栏在自适应 → 紧凑 → 标准 → 舒展间循环。
- **Rows:** 单行、约 32px：13px 标题在左（超长省略），11px 截止读数靠右；项目用 6px 色点放在标题前（名称进 title）。今天到期的任务排最前，读数只写时刻；逾期任务收成一行同高的「逾期 n」分组（`--danger` 13px/600 + 右端 chevron），点开才展开，展开后的行只染 due 文案（`--danger`），标题不染红，读数不再重复「已逾期」。今天之后最多三条「接下来」，用 11px 分段标签隔开。勾选是 18px 圆形按钮，hover 才显示对勾。
- **No footer:** 完成进度与逾期计数都在头部，打开主窗口用头部图标，卡片不再有页脚。
- **Empty / Error:** 空态两句（状态 + 邀请）+ 「添加任务」tint 按钮（叫出主窗并聚焦快速添加）；失败只给一句 `--danger` 文案 + 重试按钮，不做常驻状态灯或「已同步」提示。
- **Settings:** 常规页里小组件单独成卡（启动项另成「启动与窗口」一张）：卡内第一行是「在桌面显示」开关，「尺寸」是它下面的从属子行——缩进并带一条 1px `--line-strong` 引导线，与父行之间不画分隔线。开关关着时子行整体变淡（opacity 0.5）、分段控件禁用、描述换成「打开小组件后生效」，状态同时由位置、禁用态和文字表达，不只靠颜色；开与关两种状态行数相同，拨动开关不改变卡片高度。尺寸说明跟随所选档位（「适合什么日子」），不向用户展示各档的高度数字。

### Stats / 统计
- **Panels:** 关键数字四张卡与下面两张面板用同一套卡语言（`--surface-1` + `--shadow-1` + 14px 圆角）。7 天趋势的柱子按项目颜色分段堆叠（口径见 `lib/stats.ts` 的 `segmentTrend`）：区间内完成数前三的项目各保留自己的颜色，其余并成斜纹的「其他」；「无项目」用 `--text-tertiary`、排在最上面，区间里只有它一类时改用 `--accent`，免得整排灰柱像禁用态。段与段之间留 2px 空隙露出面板底色。今天之外的柱子把色段压暗到 0.62 不透明度，指针或键盘焦点落上去恢复原色；今天的日期标签用 `--accent`。图例放在面板标题行里、不另占一行（统计页在默认窗口高度下刚好排满），只在柱子不止一种颜色时出现。零值留 3px `--line-strong` 基线。
- **Drill-down:** 每个数字背后都是任务，所以数字可以点进「已完成」：今日 / 本周 / 累计三张卡、趋势图的每一天、项目分布的每一行。按时完成率没有对应的筛选，保持普通卡片；计数为 0 的卡片和没有记录的日期也不可点。可点不靠描边表达：卡片与行只在悬停时铺一层 `--hover`，右端一枚常驻的淡色 chevron 说明可以点，悬停时亮起并右移 2px。趋势图用一层透明的按日按钮盖在柱子与折线上面，整列都是点击范围；悬停时整列铺底，折线上对应的点放大。
- **Filter notice:** 跳到「已完成」后，筛选写在副标题那一行（「12月8日完成 · 4 项」），右端一枚绝对定位的 24px 幽灵 × 负责清除。不做成胶囊（胶囊只属于标签），也不撑高标题行，清除前后标题不跳动。带着筛选进来时完成区直接展开。

### Inputs / Fields
- **Style:** 快速添加是「无边框输入 + 实色容器」——输入框本身透明、0 边框，容器纯 `--panel-bg` + 14px 圆角 + `--shadow-2`；搜索框与工具按钮用 4% tint 底、无边框。
- **Focus:** 容器不换边框，加一圈 12% accent 的柔光晕并保持阴影，不使用硬描边。
- **Error:** 破坏性文案用 `--danger`，配合文字说明，不单独用红框。
- **Date popover:** 「确定」把选择器草稿写入文本并收起；「清除」同时清掉草稿和文本里的日期片段，只有两者都不存在时才禁用，清完**保持面板打开**、焦点回日期网格，方便继续挑另一个日子。

### About Page / 关于页

关于页是品牌唯一可以「居中说话」的地方，其余设置页都保持左对齐的行式布局：

- **Brand card:** 居中的晶体星（56px）→ `Polaris`（34px/600 display，−0.02em）与 mono 版本胶囊同行 → 一句话定位（14px/400 `--text-secondary`，`text-wrap: balance`）→ 一句补充（13px/400 `--text-tertiary`，最宽 42ch）→ 许可（11px/400 tertiary）。整张卡只有文字层级，不铺渐变底、不加分割线。
- **Stack & notices:** 同一张定义表，每行「名目 / 内容」两列，名目列固定 4em（11px/600 tertiary、0.04em），内容 13px/400 `--text`。第一行是技术栈：一排 24px 胶囊（1px `--line`、999px、11px/600 secondary），品牌标识只取单色路径（Simple Icons，CC0）随文字色渲染——不使用彩色 logo，一个信号色的界面里彩色标识会抢戏；标识仅用于说明用了哪些技术，商标归各项目。第二行指向随安装包附带的第三方声明（路径用 12px mono）：字体、图标等全部组件的许可都在 `NOTICE` 与 `licenses/` 里，OFL / MIT 只要求声明随分发附上，关于页不逐项罗列。
- **Update row:** 标题与右侧按钮在同一行并垂直居中，状态落第二行。状态行永远渲染：还没有结论时是一句中性的引导，点击检查前后这一行的高度不变，下面的卡片不跳动。不用通用的整列居中行，否则状态留空时按钮会低于标题。

### Data & Backup / 数据与备份

这一页的零抖动契约（与关于页更新行同源，冒烟按页面高度全等门控）：

- **Feedback slot:** 三张卡底部各有一枚常驻反馈槽（`.backup-feedback`，一行 18px 永远占住）。状态/错误进槽、被下个动作清空都不改变卡高，下面的卡片不跳动；命中动作时才挂 `data-backup-feedback` 与 role。超长单行省略，完整文案在 `title`。备份卡里导出 / 导入 / 立即备份 / 周期共用一个槽，导出卡里 CSV / ICS 共用一个槽，值随动作切换。
- **Backup card:** 所有备份相关的事同住一张卡，卡名只叫「备份」：顶部是自动备份的状态（份数与最近时间）与两个动作「立即备份」「查看备份…」，中间是周期 / 用量 / 配额三行网格，底部一道分隔线之后是「手动备份与恢复」一行（「导出备份」是全页唯一的主按钮，「导入备份」次之）。手动与自动挨在一起，两个「现在就备份」和两个导入入口的区别一眼可辨；导出 / 导入 / 立即备份 / 周期四种动作共用卡底的一枚常驻反馈槽。CSV / ICS 不是备份、也导不回来，单独成卡放在其后——不和备份混在一起。
- **Width-stable labels:** 忙闲文案（导出备份 ↔ 正在导出…、立即备份 ↔ 正在备份…）与配额读数（`N GB` ↔ 留空）走占宽叠层（`.label-stack`）：同格叠放全部候选串，外层宽度恒等于最宽的一条，只切 visibility。换字不改变按钮/读数宽度，邻居不横移。叠层 `aria-hidden`，可访问名走按钮 `aria-label` / 滑块 `aria-valuetext`。
- **Quota grid:** 自动备份卡的周期 / 用量 / 配额三行共用一个三列网格（`.backup-grid`：标签 / 控件 / 读数），行本身 `display: contents`。用量条与配额滑块同住控件列，所以天然等长、左右边缘对齐——不靠手调宽度。读数列宽取两行读数里较宽的一条，两行读数右缘因此对齐：配额读数是「∞ 无限制」开关在前、数值在后（整体右对齐），数值的右缘落在上一行用量读数的右缘上。切到无限制时数值留空、只有开关高亮，开关与读数都不横移（选中态只换颜色，不加粗字重——字重一变胶囊就变宽）。三行标签都是纯文字（不带图标），左缘对齐。
- **双条分工:** 用量条与滑块是两种东西，不许长成一个样。用量条 = 只读示态：8px 平涂 `--ring-track` 轨（不用 inset 描边），填充与颜色只表达用量（≥80% warning、≥100% danger；轨上 80% 处一道淡刻度标出转黄的阈值，不限配额时收起），读数整句跟着染色、完整说明在 `title`：用量读数一行说尽「已用 X · N%」，接近上限 / 已暂停时占比换成状态短句，不限配额时只说「已用 X」；配额数值只在配额行出现一次。滑块 = 可拖控件：4px 细轨、拇指左侧 accent 填充（位置经 `--quota-fill` 内联注入）、18px 实色拇指 + 「∞ 无限制」描边 chip（Phosphor Infinity 图标 + 文案，不用 emoji；选中态 accent 淡底）；填充与拇指恒 accent，不随用量变色——状态只在上面那条说。
- **Restore-default button:** 「恢复默认」常驻渲染、非自定义位置时禁用：按钮组不因状态切换增减一颗。
- **Data location row:** 路径后面紧跟一枚图标「复制」按钮（复制的就是这串路径，贴着它才好认）；右上角的动作组只留文字按钮：打开目录 / 恢复默认 / 更改位置…。
- **Auto backup header:** 右侧两枚描边按钮「立即备份」+「查看备份…」。立即备份不看周期，直接往自动备份目录写一份完整备份；达到空间配额时主进程拒写，原因落进卡底反馈槽，不伪装成功。副标题只报份数与最近备份时间——周期由卡片里的分段控件自己说，不重复。自动备份失败时，副标题的位置换成一行警告（`.auto-backup-failure`，单行省略、全文进 `title`、`role="alert"`）：「上次自动备份失败（时间）：原因」，下一次成功写入后恢复成副标题——同样不改变卡高。
- **Progress in the slot:** 导入 / 导出 / 立即备份进行期间，进度以「正在导出… 43%」落在对应卡的常驻反馈槽（或对话框的槽）里，不另起进度条、不改变卡高；做完换成结果文案。进度由主进程推送（`backup:progress`），收尾一定有一次完成事件。
- **Import confirm:** 导入分两步——先选文件（或点列表某一行的「导入」）看到预览，再确认。确认框（`ConfirmDialog`，`danger={false}`，确认按钮不着危险色）写明「将导入这份备份：N 个任务、N 个项目、N 个附件。导入只新增，不覆盖现有数据」；备份带应用设置时下面多一个勾选框「同时恢复应用设置」，默认勾选。
- **Backup list dialog:** 每一行是时间、大小、内容（「N 个任务 · N 个附件」，读不到清单时退回「含附件 / 旧版 · 无附件」）与三个动作。用量超过配额八成时，列表顶部多出一行：左边「已用 X / 配额 Y」，右边「清理旧备份（N 份）」；点它先确认（写明删几份、释放多少、最新一份会保留）再执行。
- **Restore entry on first run:** 首启欢迎页在按钮组下方用一道细线隔出一行安静的链接「换电脑或重装过？从备份恢复」（11px secondary，悬停转 accent）。点它同样算完成欢迎页，然后直接打开数据与备份页。只在换电脑或数据目录被清空时用得上——同机重装不会丢数据，欢迎页也不会再出现。

### Navigation
- **Style:** 36px 高、8px 圆角、10px 内边距、13px 正文；默认 `--text-secondary`。
- **Active:** `--text` + accent 9% 淡底（无描边），图标转信号青、计数提亮——形状、颜色、文字三重编码。不用左侧指示条：竖条会与圆角底框错位，读成两层选中态。
- **Collapsed:** 收窄到 60px 时只留图标与项目彩点，导航标签进 `title` 与可访问名。

### Signature: Task Row
任务行是系统最重要的复合组件：左侧 18–20px 圆形勾选框（边框 3:1 对比，完成时信号青实底 + 白色对勾 + 标题划线），中间标题 14px 正文 + 下方 11px 元数据行（日期、项目彩点、优先级、重复标记），右侧悬停才出现的操作。行内永远没有阴影，悬停只加 `--hover` 表面色；完成状态同时改变勾选、划线、颜色三个通道。

提醒在元数据行里只占一个**相对量**读数：提前 N 分钟 / N 小时 / N 天，或「截止时」；绝对提醒时刻留在 `title` 里备查，不再把第二个时钟并排放在截止时间旁边。已完成任务不显示提醒——它不会再响。

今天 / 即将到来允许一个独立的「仅提醒」分组：没有截止、只有提醒的任务按提醒时间落入，组头沿用 Section 语言，行不标逾期；有截止的任务仍按截止分桶，不重复，也不因为提醒跨视图。

### Signature: Progress Ring
今日完成进度环：实线信号青，轨道用 `--ring-track`，环内用 mono 数字显示「完成/总数」。它是「今天」视图右上角的锚点，只出现在这里。完整头部的进度环左侧有一条 1px 竖线，把「搜索/排序/更多」与「进度」分成动作组与状态块；紧凑头部共用裸环，不套胶囊。

### Empty State
一块 420px 宽、居中的无面板空态：星标 32px → 状态句 16px/600 → 行动句 13px → 可选按钮；无面、无线、无影（实现口径，`.empty-state`）。空屏不是留白事故，是一个有落点的邀请。

### Iconography
单一图标库：**Phosphor**（MIT，线性风格为主），不与其他图标库或 emoji 混用。图标默认继承 `--text-secondary`；活动导航图标与提醒铃用信号青。完成勾选是唯一允许的自绘描边动效。图标尺寸随文字（行内 12–14px、导航 16px、空状态 20px）；图标按钮必须有可访问名，装饰图标 `aria-hidden="true"`。打开面板的工具栏图标（日历/标签/优先级等）用 `--accent-wash` 底 + `--accent` 图标，其余图标保持中性。

**The Weight Follows Size Rule.** 粗细跟着尺寸走：14px 及以下的图标自动用 bold（Regular 的线缩到这个尺寸会发虚），16px 及以上用 regular；小图标线粗一点、大图标线细一点，同排时视觉重量才相等。带内部细节的图标（日历里的日期数字）加粗后会糊，小尺寸换成同库里没有细节的同义图标。同一行、同一组按钮里的图标必须同一种粗细。

## Do's and Don'ts

### Do:
- **Do** 用信号青表示「可以行动」与「已完成」，一屏最多一个强调色。
- **Do** 用实色表面 + 双层柔阴影给静态块分层；1px 线只给控件边界与必要分割。
- **Do** 深色用托盘 + 纸面分层，浅色用一张暖瓷纸；表面阶梯每级至少差一档肉眼可辨的亮度。
- **Do** 让层级由字号/字重/字距承担；中文不小于 11px，Manrope 不小于 18px。
- **Do** 用 `--type-*` 字阶 token；字重只用 400 / 500 / 600，9/10px 只留给拉丁字母与数字。
- **Do** 为每个自绘控件提供可见焦点环，且焦点环颜色与所在表面不同。
- **Do** 用颜色 + 形状 + 文字三重编码状态（完成、优先级、项目）。
- **Do** 在深色主题用冷墨、浅色主题用暖瓷，六主题共享同一信号色相。
- **Do** 给破坏性操作留撤销路径，给图标按钮写可访问名。

### Don't:
- **Don't** 把品牌渐变（青→紫）用到按钮、导航、勾选框或任何非品牌标的地方。
- **Don't** 用纯黑 `#000000` 或纯白 `#FFFFFF` 做页面背景。
- **Don't** 给行、按钮、输入框加阴影；阴影只表达面的高度，不做装饰。不要玻璃拟态或背景模糊（模糊只给遮罩）。
- **Don't** 让一个视图出现第二个强调色；琥珀只做注意力，紫只做品牌与低优先级。
- **Don't** 给任务行做胶囊圆角，卡片圆角不超过 18px。
- **Don't** 做连续的装饰性动画；加载指示器是唯一允许的循环动画。
- **Don't** 用 overshoot 弹簧作用于密集任务列表。
- **Don't** 只靠颜色表达状态，或用假状态灯（「已连接 / 保存中 / 已保存」）编造中间态。
- **Don't** 写裸 `font-size` 或 10.5 / 11.5 / 12.5 这类半像素字号，也别用 650 / 700 字重——加粗解决不了层级，只会让界面更吵。