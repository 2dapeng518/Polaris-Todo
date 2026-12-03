// 示例任务数据集（首启种子与「载入示例任务」共用的唯一来源）。
// 0.49.0 起示例集改为「操作指引」：第 1 步到第 10 步，每条任务是一个可执行
// 的动作，备注告诉你点哪里、会看到什么。名称格式统一为「第 N 步 · 动作」，
// 英文为「Step N · Action」。
//
// 纯数据模块：双语字段（zh/en）、固定 ID、相对日期偏移——真正的时刻由
// 调用方注入 now 换算，入库与断言都不在这里。
//
// 固定 ID（guide-step-N）是幂等键：重复载入只补缺失的步骤，绝不覆盖。
// 旧版功能演示示例（sample-task-*）在载入时会被整体清掉（见
// LEGACY_SAMPLE_TASK_IDS），所以升级用户点一次「载入示例」即可换成新指引。
//
// 步骤顺序：所有步骤展示日都是今天 23:59（不会一导入就逾期），列表在同
// 截止时刻下按创建时间倒序——入库时按 index 依次往前 1 秒，第 1 步最新，
// 因此在「今天」视图中从第 1 步到第 10 步顺序排列。第 1、2 步给高优先级，
// 让「四象限」里也有内容。

export type SampleLang = { title: string; notes: string; subtasks?: string[] }

export type SampleTask = {
  /** 幂等键（guide-step-N，跨版本稳定）。 */
  id: string
  zh: SampleLang
  en: SampleLang
  /** 相对今天的日偏移；null = 无日期任务。 */
  dayOffset: number | null
  /** 截止时刻（本地墙钟）。 */
  hour: number
  minute?: number
  /** 计划时间段：相对同一天的起止钟点（与 due 同日）。 */
  startHour?: number
  startMinute?: number
  endHour?: number
  endMinute?: number
  /** 全天标记（展示忽略钟点）。 */
  allDay?: boolean
  /** 跨天全天/时间段的结束日偏移（相对今天）。 */
  endDayOffset?: number
  remind?: { dayOffset: number; hour: number; minute?: number }
  recurrenceRule?: string
  /** 重复推进锚点：'completion' 演示按完成日推进；缺省按到期日。 */
  recurrenceAnchor?: 'due' | 'completion'
  /** 'polaris' | 'personal' —— 示例项目键，入库时按名称解析/创建。 */
  project: 'polaris' | 'personal'
  priority: 0 | 1 | 2 | 3
  tags?: { zh: string; en: string }[]
  completed?: boolean
  /** 已完成任务的完成时刻（相对今天的日偏移）：统计趋势用。 */
  completedDayOffset?: number
  /** 前 N 个子任务初始为完成态（演示项目进度）。 */
  subtaskDone?: number
  /** 软删进回收站（相对今天的日偏移）；非空即不出现在活跃列表。 */
  deletedDayOffset?: number
}

export type SampleProject = { key: 'polaris' | 'personal'; color: string; sortOrder: number }

export const SAMPLE_PROJECTS: Record<SampleProject['key'], { zh: string; en: string } & SampleProject> = {
  polaris: { key: 'polaris', zh: 'Polaris', en: 'Polaris', color: '#5EEAD4', sortOrder: 0 },
  personal: { key: 'personal', zh: '个人', en: 'Personal', color: '#A78BFA', sortOrder: 1 }
}

// 0.48.x 及更早的「功能演示」示例 ID：载入新示例集时先整体清掉，避免旧文案
// 与新指引混在一起。只删这些固定 ID，用户自己建的任务不受影响。
export const LEGACY_SAMPLE_TASK_IDS: readonly string[] = [
  'sample-task-1',
  'sample-task-2',
  'sample-task-3',
  'sample-task-4',
  'sample-task-5',
  'sample-task-6',
  'sample-task-7',
  'sample-task-8',
  'sample-task-9',
  'sample-task-10',
  'sample-task-11',
  'sample-task-12',
  'sample-task-13',
  'sample-task-14',
  'sample-task-15',
  'sample-task-16',
  'sample-task-17',
  'sample-task-18',
  'sample-task-19',
  'sample-task-20',
  'sample-task-21',
  'sample-task-22',
  'sample-task-23',
  'sample-task-attachment'
]

const SAME_DAY_END = { dayOffset: 0, hour: 23, minute: 59 } as const

export const SAMPLE_TASKS: readonly SampleTask[] = [
  {
    id: 'guide-step-1',
    zh: {
      title: '第 1 步 · 新建一条任务',
      notes:
        '点顶部的「添加任务」，或者直接按 N，写下任意一件事回车。\n也可以一次写全：「明天下午3点 交报告 #个人 !高」——时间、项目和优先级会被自动认出来。'
    },
    en: {
      title: 'Step 1 · Create a task',
      notes:
        'Click Add task at the top, or just press N, type anything and hit Enter.\nYou can also write it all at once: "Submit report tomorrow 3pm #Personal !high" — the date, project and priority are recognized for you.'
    },
    ...SAME_DAY_END,
    project: 'polaris',
    priority: 3
  },
  {
    id: 'guide-step-2',
    zh: {
      title: '第 2 步 · 打开详情，改个截止时间',
      notes:
        '点任务标题，右侧会打开详情。点「截止」那一行，用弹出来的月历选个时间，改完自动保存。\n详情底部还能拖文件、粘贴截图，下面已经放了一个示例附件。'
    },
    en: {
      title: 'Step 2 · Open the details, change the due time',
      notes:
        'Click a task title to open its details. Click the Due row, pick a time on the calendar that appears, and the change is saved automatically.\nThe bottom of the details accepts dropped files and pasted screenshots — there is a sample attachment below.'
    },
    ...SAME_DAY_END,
    project: 'polaris',
    priority: 3
  },
  {
    id: 'guide-step-3',
    zh: {
      title: '第 3 步 · 设一个提醒',
      notes:
        '在详情的「提醒」行选「提前 10 分钟」「1 小时后」或自己挑时间。\n时间一到会弹出提醒窗；Polaris 要开着才会响。这条的提醒设在明天 09:00。'
    },
    en: {
      title: 'Step 3 · Set a reminder',
      notes:
        'In the details, open Remind and pick 10 minutes before, in 1 hour, or a time of your own.\nA reminder window pops up when it is time — Polaris has to be running. This one is set for tomorrow at 09:00.'
    },
    ...SAME_DAY_END,
    remind: { dayOffset: 1, hour: 9 },
    project: 'personal',
    priority: 0
  },
  {
    id: 'guide-step-4',
    zh: {
      title: '第 4 步 · 放进项目，贴上标签',
      notes:
        '详情里的「项目」选一个；「标签」输入名字回车就建好并贴上。\n侧栏点项目或标签可以跨视图筛选。这条已经放进 Polaris 项目，并贴了「入门」标签。'
    },
    en: {
      title: 'Step 4 · Put it in a project, add a tag',
      notes:
        'Pick a project in the details; type a name under Tags and press Enter to create and attach it.\nClick a project or tag in the sidebar to filter across views. This one is already in the Polaris project with the "getting-started" tag.'
    },
    ...SAME_DAY_END,
    project: 'polaris',
    priority: 0,
    tags: [{ zh: '入门', en: 'getting-started' }]
  },
  {
    id: 'guide-step-5',
    zh: {
      title: '第 5 步 · 拆成几个子任务',
      notes:
        '详情底部的「子任务」里输入一步按一次回车，可以连着加好几条。\n勾掉一项，任务行会显示「1/3」这样的进度。',
      subtasks: ['打开详情面板', '加一条自己的子任务', '勾掉一项看进度']
    },
    en: {
      title: 'Step 5 · Break it into subtasks',
      notes:
        'Under Subtasks at the bottom of the details, type a step and press Enter — add as many as you like.\nTick one off and the task row shows progress like "1/3".',
      subtasks: ['Open the detail panel', 'Add a subtask of your own', 'Tick one off and watch the progress']
    },
    ...SAME_DAY_END,
    project: 'personal',
    priority: 0
  },
  {
    id: 'guide-step-6',
    zh: {
      title: '第 6 步 · 完成它，再撤销试试',
      notes:
        '点任务左边的圆圈就能完成，完成的任务会收进「已完成」折叠区。\n按 Ctrl+Z，或者点底部出现的「撤销」，就能把它放回来。'
    },
    en: {
      title: 'Step 6 · Complete it, then undo',
      notes:
        'Click the circle on the left to complete a task; completed ones fold into the Completed section.\nPress Ctrl+Z, or click Undo at the bottom, to put it back.'
    },
    ...SAME_DAY_END,
    project: 'personal',
    priority: 0
  },
  {
    id: 'guide-step-7',
    zh: {
      title: '第 7 步 · 设成每天重复',
      notes:
        '在详情的「重复」里选「每天」。完成当前这条后，明天的那条会自动出现。\n同一处还能选「从哪天算」：按到期日，或者按你实际完成的那天。'
    },
    en: {
      title: 'Step 7 · Make it repeat daily',
      notes:
        'Open Repeat in the details and pick Daily. When you complete this one, tomorrow\'s copy appears by itself.\nThe same row lets you count from the due date or from the day you actually finish it.'
    },
    ...SAME_DAY_END,
    recurrenceRule: 'FREQ=DAILY',
    project: 'polaris',
    priority: 0
  },
  {
    id: 'guide-step-8',
    zh: {
      title: '第 8 步 · 在日历里看安排',
      notes:
        '左侧切到「日历」，再选「周」或「日」视图：这条任务会摆成 18:00–19:00 的时间块。\n空白处拖拽可以新建，拖动块能改时间，拖下缘能改时长。'
    },
    en: {
      title: 'Step 8 · See it on the calendar',
      notes:
        'Switch to Calendar on the left, then pick the Week or Day view: this task becomes an 18:00–19:00 block.\nDrag empty space to create, drag a block to move it, drag its bottom edge to resize.'
    },
    ...SAME_DAY_END,
    startHour: 18,
    startMinute: 0,
    endHour: 19,
    endMinute: 0,
    project: 'polaris',
    priority: 0
  },
  {
    id: 'guide-step-9',
    zh: {
      title: '第 9 步 · 用命令面板快速跳转',
      notes:
        '按 Ctrl+K 打开命令面板：搜任务、切八个视图、换主题、新建任务都在这里。\n随手输一个词试试；N 新建，Ctrl+Z 撤销。'
    },
    en: {
      title: 'Step 9 · Jump around with the command palette',
      notes:
        'Press Ctrl+K to open the command palette: search tasks, switch the eight views, change theme or create a task — all in one place.\nType a word and see; N creates, Ctrl+Z undoes.'
    },
    ...SAME_DAY_END,
    project: 'personal',
    priority: 0
  },
  {
    id: 'guide-step-10',
    zh: {
      title: '第 10 步 · 删除，再从回收站恢复',
      notes:
        '删掉这条任务后，去侧栏「回收站」可以把它恢复。\n「彻底删除」和「清空回收站」都会再确认一次；回收站里的任务保留 30 天。'
    },
    en: {
      title: 'Step 10 · Delete it, then restore from Trash',
      notes:
        'Delete this task, then open Trash in the sidebar to restore it.\nDelete forever and Empty trash both ask once more; trashed tasks stay for 30 days.'
    },
    ...SAME_DAY_END,
    project: 'personal',
    priority: 0
  }
]
