// 纯函数快速校验层：quick-add 解析 / 回收站保留期 / 重复规则 / CSV 导出 /
// 附件限制与文件名清洗真值表，外加应用内快捷键注册表的不变量。
// 与 verify-datetime 同一套路 —— Node type-stripping 直接 import shared 纯函数、
// 注入固定时钟，不启动 Electron，秒级反馈；与 README「测试」一节的本地关口一致。
// 用法：node scripts/verify-pure.mjs
//
// ⚠️ 同步维护：本脚本的表逐字移植自 src/main/harness/assertions.ts 的
// runParseAssertions()（中文语法表 / 英文语法表 / 误报反例 / 撤销与不变量 / 格式表）、
// runRetentionAssertions()（保留期边界表）、runRecurrenceAssertions()（月度钳制表 +
// nextOccurrence 注入时钟表，含逾期 3 年不断链用例）、runCustomRecurrenceAssertions()
// （parse/build 往返表）。CSV 导入功能已移除；导出表（escaping/逐字全文/优先级
// 映射/回收站过滤）与 smoke.ts 的 csvExportWorks 守卫互为镜像，改一处另一处跟着改。
// harness 里的原断言保留不动（E2E 仍跑），两处任何一处改表，另一处必须跟着改，
// 否则快速层与 E2E 层会各自为政。
//
// 时区钉死 Asia/Shanghai：中文格式表（formatParsedDue）的期望字面量按 UTC+8 墙钟
// 书写（与 harness 运行机一致）；解析表两侧都是本地墙钟，本与时区无关，钉死后
// 整个脚本在任何机器 / CI 上都确定性复现。Node 支持运行时改 process.env.TZ。
process.env.TZ = 'Asia/Shanghai'

// quickAddParse.ts 经 './i18n' 目录式 import 引用词典，plain Node 解析不了；
// 先注册解析钩子再动态 import（静态 import 会被提升到 register 之前）。
import { register } from 'node:module'
register('./ts-resolve-hooks.mjs', import.meta.url)
const { dismissKeys, formatParsedDue, formatQuickAddDueToken, parseQuickAdd, pruneDismissed } = await import('../src/shared/quickAddParse.ts')
const { isPurgeable } = await import('../src/shared/retention.ts')
// recurrence 经同一套 ts-resolve-hooks 解析（'rrule' 包依赖由钩子/Node 默认解析接住）。
const { buildCustomRecurrence, nextMonthlyClamped, nextOccurrence, parseCustomRecurrence } = await import('../src/shared/recurrence.ts')
const { CSV_EXPORT_HEADERS, buildCsvExport, csvExportFromBackup, csvField, formatCsvDue } = await import('../src/shared/csvExport.ts')
const { buildIcsExport, icsDate, icsEscape, icsExportFromBackup, icsFold, icsInstant } = await import('../src/shared/icsExport.ts')
const { isAutoBackupFileName } = await import('../src/shared/backupNames.ts')
const { isUnsafeArchivePath } = await import('../src/shared/backupPaths.ts')
const { BACKUP_CLEANUP_TARGET_RATIO, planBackupCleanup, shouldSkipAutoBackup } = await import('../src/shared/backupPolicy.ts')
const { MCP_CLIENT_TEMPLATES, MCP_SERVER_KEY, maskMcpTokenForDisplay } = await import('../src/shared/mcpClients.ts')
const { parseIcs } = await import('../src/shared/icsImport.ts')
const { expandCalendarEvents } = await import('../src/shared/calendarEvents.ts')
const { isWidgetTaskOverdue, selectUpcomingWidgetTasks, selectWidgetTasks, widgetDayProgress } = await import('../src/shared/widgetData.ts')
const {
  ATTACHMENT_MAX_BYTES,
  attachmentExtension,
  formatFileSize,
  guessMimeType,
  isAttachmentOverLimit,
  isPreviewableImage,
  sanitizeAttachmentName
} = await import('../src/shared/attachments.ts')
// 详情弹层的纯展示/预设助手：列表提醒 meta 与详情共用同一套相对量文案，
// 快捷截止必须只向后推；两者都是无 DOM 的纯函数，放进秒级校验层。
const { relativeTime, reminderSummary } = await import('../src/renderer/src/components/detail/summary.ts')
const { quickDuePreset } = await import('../src/renderer/src/components/detail/presets.ts')
const { taskTimeBucket } = await import('../src/renderer/src/lib/dates.ts')

let fail = 0
const assert = (cond, msg) => { if (!cond) { fail++; console.log('  FAIL ' + msg) } else console.log('  PASS ' + msg) }

// 固定时钟：2026-11-12（周四）10:30，与 harness 完全一致。
const now = new Date(2026, 10, 12, 10, 30, 0)
const projects = [
  { id: 'p1', name: '工作' },
  { id: 'p2', name: '生活' },
  { id: 'p3', name: '工作项目' },
  { id: 'p4', name: 'Side Project' },
  { id: 'p5', name: 'Polaris' }
]
const ctx = { now, projects, dismissed: new Map() }
const local = (value) => {
  if (!value) return null
  const d = new Date(value)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

console.log('=== 中文语法真值表（固定时钟 2026-11-12 10:30） ===')
// [input, expectedTitle, expectedLocalDue, expectedProjectId]
// 期望值一律写死字面量，不经被测函数反算。
const table = [
  ['下周三下午3点交季度报告 #工作', '交季度报告', '2026-11-18 15:00', 'p1'],
  ['明天交周报', '交周报', '2026-11-13 23:59', null],
  ['后天上午10点半开评审会', '开评审会', '2026-11-14 10:30', null],
  ['交报告，明天', '交报告', '2026-11-13 23:59', null],
  ['明天前给我', '给我', '2026-11-13 23:59', null],
  ['今天之内交报告', '交报告', '2026-11-12 23:59', null],
  ['今天的会议材料', '今天的会议材料', null, null],
  ['今晚8点看电影', '看电影', '2026-11-12 20:00', null],
  ['明早7点跑步', '跑步', '2026-11-13 07:00', null],
  ['明早开会', '开会', '2026-11-13 07:00', null],
  ['明晚12点睡', '睡', '2026-11-14 00:00', null],
  ['半夜1点睡觉', '睡觉', '2026-11-13 01:00', null],
  ['夜里2点喂奶', '喂奶', '2026-11-13 02:00', null],
  ['晚上3点开会', '开会', '2026-11-13 03:00', null],
  ['晚上11点交报告', '交报告', '2026-11-12 23:00', null],
  ['今晚2点', '', '2026-11-13 02:00', null],
  ['明晚1点', '', '2026-11-14 01:00', null],
  ['今晚24点交报告', '交报告', '2026-11-13 00:00', null],
  ['明早期青花瓷鉴定', '明早期青花瓷鉴定', null, null],
  ['周五交周报', '交周报', '2026-11-13 23:59', null],
  ['本周五开会', '开会', '2026-11-13 23:59', null],
  ['本周三开会', '本周三开会', null, null],
  ['下下周一开会', '开会', '2026-11-23 23:59', null],
  ['星期天买菜', '买菜', '2026-11-15 23:59', null],
  ['周天买菜', '买菜', '2026-11-15 23:59', null],
  ['礼拜天买菜', '买菜', '2026-11-15 23:59', null],
  ['下礼拜天体检', '体检', '2026-11-22 23:59', null],
  ['周3体检', '体检', '2026-11-18 23:59', null],
  ['下个星期三评审', '评审', '2026-11-18 23:59', null],
  ['周六福买对戒', '周六福买对戒', null, null],
  ['周一围新剧追一下', '周一围新剧追一下', null, null],
  ['下周日程安排', '下周日程安排', null, null],
  ['今日志导出', '今日志导出', null, null],
  ['记得下周日程安排', '记得下周日程安排', null, null],
  ['本周三场比赛', '本周三场比赛', null, null],
  ['下周三个人来面试', '下周三个人来面试', null, null],
  ['本周三点半开会', '本周三点半开会', null, null],
  ['下周三点开会', '下周三点开会', null, null],
  ['周一到周五值班', '周一到周五值班', null, null],
  ['3点到5点值班', '值班', '2026-11-12 15:00', null],
  ['15:00到17:00 评审', '评审', '2026-11-12 15:00', null],
  ['11月20日交报告', '交报告', '2026-11-20 23:59', null],
  ['十一月二十日聚餐', '聚餐', '2026-11-20 23:59', null],
  ['1月1日复盘', '复盘', '2027-01-01 23:59', null],
  ['2027年1月5日复盘', '复盘', '2027-01-05 23:59', null],
  ['2月29日体检', '体检', '2028-02-29 23:59', null],
  ['2025年10月1日补记', '补记', '2025-10-01 23:59', null],
  ['2月30日开会', '2月30日开会', null, null],
  ['13月1日开会', '13月1日开会', null, null],
  ['2026-11-20 交材料', '交材料', '2026-11-20 23:59', null],
  ['2026-11-20T15:00 发布', '2026-11-20T15:00 发布', null, null],
  ['15号交房租', '15号交房租', null, null],
  ['下午3点开会', '开会', '2026-11-12 15:00', null],
  ['下午三点半取快递', '取快递', '2026-11-12 15:30', null],
  ['十点一刻开会', '开会', '2026-11-13 10:15', null],
  ['3点一刻开会', '开会', '2026-11-12 15:15', null],
  ['两点钟开会', '开会', '2026-11-12 14:00', null],
  ['上午 10点开会', '开会', '2026-11-13 10:00', null],
  ['明天上午12点开会', '开会', '2026-11-13 12:00', null],
  ['早上12点开会', '早上12点开会', null, null],
  ['3点开会', '开会', '2026-11-12 15:00', null],
  ['7点起床', '起床', '2026-11-13 07:00', null],
  ['三点开会', '三点开会', null, null],
  ['改一点样式', '改一点样式', null, null],
  ['3点注意事项', '3点注意事项', null, null],
  ['明天上午13点开会', '上午13点开会', '2026-11-13 23:59', null],
  ['9点60分', '9点60分', null, null],
  ['3点15分钟', '3点15分钟', null, null],
  ['5点半价门票', '5点半价门票', null, null],
  ['10点差5分开会', '10点差5分开会', null, null],
  ['沪指涨1.5点', '沪指涨1.5点', null, null],
  ['上午10点光景', '上午10点光景', null, null],
  ['15:00 站会', '站会', '2026-11-12 15:00', null],
  ['站会：15:00', '站会', '2026-11-12 15:00', null],
  ['站会 9:00', '站会 9:00', null, null],
  ['版本号 1:20', '版本号 1:20', null, null],
  ['晚上买菜', '买菜', '2026-11-12 20:00', null],
  ['买牛奶 明天下午', '买牛奶', '2026-11-13 15:00', null],
  ['下午茶', '下午茶', null, null],
  ['下午的报告', '下午的报告', null, null],
  ['交报告 #工作', '交报告', null, 'p1'],
  ['交报告#工作', '交报告', null, 'p1'],
  ['＃工作 下周三下午3点交季度报告', '交季度报告', '2026-11-18 15:00', 'p1'],
  ['#工作项目 排期', '排期', null, 'p3'],
  ['#Side Project 写文档', '写文档', null, 'p4'],
  ['学习 C# #工作', '学习 C#', null, 'p1'],
  ['买菜😀#工作', '买菜😀', null, 'p1'],
  ['#工作#生活 买东西', '#生活 买东西', null, 'p1'],
  ['C#开发教程', 'C#开发教程', null, null],
  ['issue#123', 'issue#123', null, null],
  ['#123 崩溃', '#123 崩溃', null, null],
  ['#不存在 做事', '#不存在 做事', null, null],
  ['交报告 #工作明天', '交报告 #工作明天', null, null],
  ['写周报 !高 #工作', '写周报', null, 'p1'],
  ['修 bug ！中', '修 bug', null, null],
  ['太棒了!高兴', '太棒了!高兴', null, null],
  ['明天 !9', '!9', '2026-11-13 23:59', null],
  ['一周三次的健身计划', '一周三次的健身计划', null, null],
  ['每周三例会', '每周三例会', null, null],
  ['例会 每周三', '例会 每周三', null, null],
  ['下周三个方案对比', '下周三个方案对比', null, null],
  ['补充第3点', '补充第3点', null, null],
  ['报销 上周三', '报销 上周三', null, null],
  ['3天后交方案', '3天后交方案', null, null],
  ['周末大扫除', '周末大扫除', null, null],
  ['把下周三的报告提前', '把下周三的报告提前', null, null],
  ['梳理本周的任务清单', '梳理本周的任务清单', null, null],
  ['预约周五的牙医', '预约周五的牙医', null, null],
  ['周五那份稿要改', '周五那份稿要改', null, null],
  ['记得下周三交报告', '记得交报告', '2026-11-18 23:59', null],
  ['明天交报告 周五', '交报告 周五', '2026-11-13 23:59', null],
  ['明天 交报告 下午3点', '交报告', '2026-11-13 15:00', null],
  ['晚上 明天3点开会', '晚上 开会', '2026-11-13 15:00', null],
  ['交报告。明天。', '交报告', '2026-11-13 23:59', null],
  ['交报告 明天！', '交报告', '2026-11-13 23:59', null],
  ['明天下午3点', '', '2026-11-13 15:00', null],
  ['#工作', '', null, 'p1'],
  ['买牛奶', '买牛奶', null, null],
  ['冒烟测试 1763000000000', '冒烟测试 1763000000000', null, null],
  ['重复提示 1763000000000', '重复提示 1763000000000', null, null],
  ['重复冒烟 1763000000000', '重复冒烟 1763000000000', null, null]
]
for (const [input, wantTitle, wantDue, wantProject] of table) {
  const result = parseQuickAdd(input, ctx)
  const got = [result.title, local(result.dueAt), result.projectId]
  const ok = got[0] === wantTitle && got[1] === wantDue && got[2] === wantProject
  const want = JSON.stringify([wantTitle, wantDue, wantProject])
  assert(ok, `「${input}」→ ${want}` + (ok ? '' : `（实得 ${JSON.stringify(got)}）`))
}

console.log('=== 区间语法：3点到5点 → startAt/endAt（日历套件 P2.4） ===')
{
  // 与 src/main/harness/assertions.ts 的区间表逐字同步——改一处另一处必须跟着改。
  // [input, expectedTitle, expectedLocalStart, expectedLocalEnd, expectedLocalDue]
  const rangeTable = [
    ['3点到5点值班', '值班', '2026-11-12 15:00', '2026-11-12 17:00', '2026-11-12 15:00'],
    ['15:00到17:00 评审', '评审', '2026-11-12 15:00', '2026-11-12 17:00', '2026-11-12 15:00'],
    ['明天下午3点到5点半开会', '开会', '2026-11-13 15:00', '2026-11-13 17:30', '2026-11-13 15:00'],
    ['今晚8点到10点看电影', '看电影', '2026-11-12 20:00', '2026-11-12 22:00', '2026-11-12 20:00'],
    ['晚上11点到凌晨1点值守', '值守', '2026-11-12 23:00', '2026-11-13 01:00', '2026-11-12 23:00'],
    ['3点半到5点复盘', '复盘', '2026-11-12 15:30', '2026-11-12 17:00', '2026-11-12 15:30'],
    ['明天 9:00-10:30 晨会', '晨会', '2026-11-13 09:00', '2026-11-13 10:30', '2026-11-13 09:00']
  ]
  for (const [input, wantTitle, wantStart, wantEnd, wantDue] of rangeTable) {
    const r = parseQuickAdd(input, ctx)
    const got = [r.title, local(r.startAt), local(r.endAt), local(r.dueAt)]
    assert(
      got[0] === wantTitle && got[1] === wantStart && got[2] === wantEnd && got[3] === wantDue,
      `「${input}」→ ${JSON.stringify([wantTitle, wantStart, wantEnd, wantDue])}` +
        (got.every((v, i) => v === [wantTitle, wantStart, wantEnd, wantDue][i]) ? '' : `（实得 ${JSON.stringify(got)}）`)
    )
  }
  // 区间误报反例：守卫拒绝/非法输入整段留在标题，不产生任何时间字段。
  const rangeNegatives = [
    ['第3点到第4点', '第3点到第4点'],
    ['沪指涨1.5点', '沪指涨1.5点'],
    ['上午10点光景', '上午10点光景']
  ]
  for (const [input, wantTitle] of rangeNegatives) {
    const r = parseQuickAdd(input, ctx)
    assert(
      r.title === wantTitle && r.dueAt === null && r.startAt === null && r.endAt === null,
      `「${input}」整段留在标题（实得 ${JSON.stringify([r.title, r.dueAt, r.startAt, r.endAt])}）`
    )
  }
  // 英文区间：终点无 am/pm 继承起点的半日制；24 小时制同样识别。
  const enRangeTable = [
    ['sync 3pm to 5pm', 'sync', '2026-11-12 15:00', '2026-11-12 17:00'],
    ['sync 3pm-5pm', 'sync', '2026-11-12 15:00', '2026-11-12 17:00'],
    // 起点 10:00 早于时钟 10:30：无显式日期时按既有规则整体顺延一天。
    ['demo 10am to 12pm', 'demo', '2026-11-13 10:00', '2026-11-13 12:00'],
    ['standup 10:00-11:30', 'standup', '2026-11-13 10:00', '2026-11-13 11:30'],
    // 前导 at 属于区间本身：避免与「at 3pm」散钟点部分重叠后两者一起被丢。
    ['meeting at 3pm to 5pm', 'meeting', '2026-11-12 15:00', '2026-11-12 17:00'],
    ['at 3:30pm to 4:30pm', '', '2026-11-12 15:30', '2026-11-12 16:30']
  ]
  for (const [input, wantTitle, wantStart, wantEnd] of enRangeTable) {
    const r = parseQuickAdd(input, ctx)
    const got = [r.title, local(r.startAt), local(r.endAt)]
    assert(
      got[0] === wantTitle && got[1] === wantStart && got[2] === wantEnd,
      `「${input}」→ ${JSON.stringify([wantTitle, wantStart, wantEnd])}（实得 ${JSON.stringify(got)}）`
    )
  }
}

console.log('=== 取消识别：覆盖标记、扛住标点合并 ===')
const dismissCtx = (keys) => ({ now, projects, dismissed: new Map(keys.map((key) => [key, 1])) })
{
  const r = parseQuickAdd('交报告 下周三 #工作', dismissCtx(['project|#工作']))
  assert(
    r.projectId === null && r.title === '交报告 #工作' && local(r.dueAt) === '2026-11-18 23:59',
    '取消 #工作 后项目回到标题、日期照常识别' + `（实得 ${JSON.stringify([r.title, local(r.dueAt), r.projectId])}）`
  )
}
{
  const r = parseQuickAdd('下周三下午3点交季度报告 #工作', dismissCtx(['weekday|下周三', 'clockCn|下午3点', 'project|#工作']))
  assert(
    r.dueAt === null && r.projectId === null && r.title === '下周三下午3点交季度报告 #工作',
    '全部取消后整串原样保留' + `（实得 ${JSON.stringify(r.title)}）`
  )
}
{
  const r = parseQuickAdd('#工作，买菜', dismissCtx(['project|#工作']))
  assert(r.projectId === null && r.title === '#工作，买菜', '取消的标记旁落标点不复活 chip' + `（实得 ${JSON.stringify(r.title)}）`)
}

console.log('=== 优先级落到字段而非默默归零 ===')
for (const [input, want] of [
  ['写周报 !高', 3],
  ['写周报 !中', 2],
  ['写周报 !低', 1],
  ['写周报 !3', 3],
  ['写周报 !1', 1],
  ['写周报', 0],
  ['太棒了!高兴', 0]
]) {
  const got = parseQuickAdd(input, ctx).priority
  assert(got === want, `「${input}」优先级 ${want}` + (got === want ? '' : `（实得 ${got}）`))
}

console.log('=== 重名项目本身是日期词：不猜、不吃日期 ===')
{
  const dupProjects = [...projects, { id: 'd1', name: '明天' }, { id: 'd2', name: '明天' }]
  const r = parseQuickAdd('交报告 #明天', { now, projects: dupProjects, dismissed: new Map() })
  assert(
    r.dueAt === null && r.title === '交报告 #明天' && r.projectId === null && r.notices.length === 1,
    '两个同名「明天」项目：整串保留 + 恰一条提示' + `（实得 ${JSON.stringify([r.title, r.dueAt, r.projectId, r.notices.length])}）`
  )
}

console.log('=== 全角项目名两侧归一化匹配 ===')
{
  const wideProjects = [
    { id: 'w1', name: '项目１' },
    { id: 'w2', name: '第２组' }
  ]
  for (const [input, want] of [
    ['排期 #项目1', 'w1'],
    ['排期 #项目１', 'w1'],
    ['开会 #第2组', 'w2']
  ]) {
    const got = parseQuickAdd(input, { now, projects: wideProjects, dismissed: new Map() }).projectId
    assert(got === want, `「${input}」→ ${want}` + (got === want ? '' : `（实得 ${got}）`))
  }
}

console.log('=== 撤销记账按「可识别次数」而非裸子串 ===')
{
  const guarded = parseQuickAdd('明天交报告 明天的会议材料', ctx)
  assert(
    (guarded.candidateCounts.get('relative|明天') ?? 0) === 1,
    '被守卫挡下的「明天的」不计入次数' + `（实得 ${JSON.stringify([...guarded.candidateCounts])}）`
  )
  const held = dismissKeys(['relative|明天'], new Map(), guarded.candidateCounts)
  const afterEdit = pruneDismissed('明天交报告 的会议材料', held)
  const stillHeld = parseQuickAdd('明天交报告 的会议材料', { now, projects, dismissed: afterEdit })
  assert(afterEdit.has('relative|明天') && stillHeld.dueAt === null, '编辑标题后已取消的日期不复活')
  const twice = parseQuickAdd('明天交报告 明天', ctx)
  const heldTwice = dismissKeys(['relative|明天'], new Map(), twice.candidateCounts)
  assert(
    heldTwice.get('relative|明天') === 2 && pruneDismissed('交报告 明天', heldTwice).size === 0,
    '两处真可识别：删掉一处即释放另一处'
  )
}

console.log('=== 确定性 fuzz：标题恒等于原串挖掉 token 区间 ===')
// 与 harness 同一组碎片、同一个 LCG 种子 —— 两边跑的是同一批 2000 条输入。
{
  const fragments = [
    '明天', '下周三', '下午3点', '15:00', '11月20日', '#工作', '!高', '交报告',
    '买牛奶', '。', '，', ' ', '本周三', '晚上', '3点15', '每周三', '第3点',
    '2月30日', '＃生活', '沪指涨1.5点', '开会', '😀', '上午10点光景'
  ]
  let seed = 20261112
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed % n
  }
  let bad = 0
  for (let i = 0; i < 2000; i += 1) {
    let input = ''
    const parts = 1 + rand(6)
    for (let j = 0; j < parts; j += 1) input += fragments[rand(fragments.length)]
    const result = parseQuickAdd(input, ctx)
    let rebuilt = ''
    let cursor = 0
    let prevEnd = -1
    for (const token of result.tokens) {
      if (
        token.start < prevEnd ||
        token.start < 0 ||
        token.end > input.length ||
        token.start >= token.end ||
        token.text !== input.slice(token.start, token.end)
      ) {
        bad++
      }
      prevEnd = token.end
      rebuilt += input.slice(cursor, token.start)
      cursor = token.end
    }
    rebuilt += input.slice(cursor)
    const want = result.tokens.length ? rebuilt.replace(/\s+/g, ' ').trim() : input.trim()
    if (result.title !== want || result.tokens.length > 4 || result.chips.length > 3) {
      bad++
      if (bad <= 3) console.log('    反例 ' + JSON.stringify({ input, title: result.title, want }))
    }
  }
  assert(bad === 0, `2000 条随机拼接：区间升序不重叠、标题守恒、token≤4 / chip≤3（违例 ${bad}）`)
}

console.log('=== 撤销状态机 fuzz：随机编辑下已取消字段保持取消 ===')
{
  let dismissSeed = 777
  const dismissRand = (n) => {
    dismissSeed = (dismissSeed * 1103515245 + 12345) % 2147483648
    return dismissSeed % n
  }
  const dismissBases = ['明天交报告', '下周三下午3点开会', '交报告 #工作', '晚上买菜', '11月20日体检']
  const tails = ['x', ' 备注', '。', '，', ' 明天', '']
  let bad = 0
  for (let i = 0; i < 300; i += 1) {
    const base = dismissBases[dismissRand(dismissBases.length)]
    const first = parseQuickAdd(base, ctx)
    if (!first.chips.length) continue
    const chip = first.chips[dismissRand(first.chips.length)]
    let held = dismissKeys(chip.tokenKeys, new Map(), first.candidateCounts)
    let text = base
    for (let step = 0; step < 4; step += 1) {
      text += tails[dismissRand(tails.length)]
      held = pruneDismissed(text, held)
      const after = parseQuickAdd(text, { now, projects, dismissed: held })
      for (const live of after.chips) {
        if (live.tokenKeys.some((key) => chip.tokenKeys.includes(key))) {
          bad++
          if (bad <= 3) console.log('    反例 ' + JSON.stringify({ base, text, chip: live.id }))
        }
      }
    }
  }
  assert(bad === 0, `300 组随机编辑序列：已取消的 chip 不复活（违例 ${bad}）`)
}

console.log('=== 长输入性能：每次按键都要跑解析 ===')
{
  const longInput = '明天下午3点 '.repeat(400)
  const started = Date.now()
  parseQuickAdd(longInput, ctx)
  const elapsed = Date.now() - started
  assert(elapsed <= 500, `${longInput.length} 字符长串解析 ≤500ms（实耗 ${elapsed}ms）`)
}

console.log('=== 截止日期格式真值表（zh-CN，UTC+8 墙钟字面量） ===')
// [截止值, 是否带时刻, 期望读数, 是否标逾期, 是否紧凑读数]
for (const [value, timeExplicit, want, markOverdue = true, compact = false] of [
  [null, true, '无日期'],
  [null, false, '无日期'],
  ['2026-11-18T07:00:00.000Z', true, '11月18日 15:00'],
  // 今天已过的时刻（本地 09:00 < 10:30）：与列表行 isOverdue 同步标逾期。
  ['2026-11-12T01:00:00.000Z', true, '已逾期 · 今天 09:00'],
  // 提醒/已完成上下文关掉前缀：时间读数不变，只是不再叫「逾期」。
  ['2026-11-12T01:00:00.000Z', true, '今天 09:00', false],
  // 今天还没到的时刻、以及只有日期没有时刻的今天：都不算逾期。
  ['2026-11-12T03:00:00.000Z', true, '今天 11:00'],
  ['2026-11-12T00:00:00.000Z', false, '今天'],
  ['2025-10-01T15:59:59.000Z', false, '已逾期 · 2025年10月1日 周三'],
  ['2025-10-01T15:59:59.000Z', false, '2025年10月1日 周三', false],
  ['2028-02-29T15:59:59.000Z', false, '2028年2月29日 周二'],
  // 紧凑读数（小组件的「今天」分组）：当天只留时刻，全天任务没有读数。
  ['2026-11-12T03:00:00.000Z', true, '11:00', true, true],
  ['2026-11-12T00:00:00.000Z', false, '', true, true],
  // 紧凑读数不改变逾期判断，也不改动其他日子的读数。
  ['2026-11-12T01:00:00.000Z', true, '已逾期 · 09:00', true, true],
  ['2026-11-18T07:00:00.000Z', true, '11月18日 15:00', true, true]
]) {
  const got = formatParsedDue(value, timeExplicit, now, undefined, undefined, markOverdue, compact)
  assert(got === want, `${value} → ${want}` + (got === want ? '' : `（实得 ${got}）`))
}
console.log('=== 日期 token 回卷真值表（日历按钮写入文本的格式） ===')
// 与 src/main/harness/assertions.ts 的 tokenTable 同步：期望 token 与回卷值
// 都用本地墙钟构造，不依赖机器时区。
{
  const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).toISOString()
  const tokenTable = [
    [at(2026, 12, 3, 14, 30), 'zh-CN', '2026年12月3日 14:30'],
    [at(2026, 12, 3, 14, 30), 'en', 'Dec 3, 2026 2:30pm'],
    [at(2026, 12, 3, 0, 30), 'zh-CN', '2026年12月3日 00:30'],
    [at(2026, 12, 3, 0, 0), 'en', 'Dec 3, 2026 12:00am'],
    [at(2027, 1, 5, 9, 5), 'zh-CN', '2027年1月5日 09:05'],
    [at(2026, 12, 31, 23, 59), 'en', 'Dec 31, 2026 11:59pm']
  ]
  for (const [iso, locale, want] of tokenTable) {
    const written = formatQuickAddDueToken(iso, locale)
    const back = parseQuickAdd(`写报告 ${written}`, { ...ctx, locale })
    const ok = written === want && back.dueAt === iso && back.title === '写报告'
    assert(ok, `${locale} ${written} 回卷` + (ok ? '' : `（期望 ${want} / ${JSON.stringify(back.dueAt)}）`))
  }
}

{
  const kept = pruneDismissed('#Polaris 写文档', new Map([['project|#polaris', 1]]))
  assert(kept.has('project|#polaris'), '文本还在则撤销保持')
  const released = pruneDismissed('交报告', new Map([['relative|明天', 1]]))
  assert(released.size === 0, '文本消失则撤销释放')
}

console.log('=== 英文语法真值表（41 条，固定时钟同上） ===')
// [input, title, localDue, priority, timeExplicit]
const enTable = [
  ['Call mom tomorrow 3pm', 'Call mom', '2026-11-13 15:00', 0, true],
  ['tomorrow 3pm', '', '2026-11-13 15:00', 0, true],
  ['tomorrow', '', '2026-11-13 23:59', 0, false],
  ['today', '', '2026-11-12 23:59', 0, false],
  ['day after tomorrow report', 'report', '2026-11-14 23:59', 0, false],
  ['standup tmr', 'standup', '2026-11-13 23:59', 0, false],
  ['tonight', '', '2026-11-12 20:00', 0, true],
  ['tonight 8pm', '', '2026-11-12 20:00', 0, true],
  ['standup friday', 'standup', '2026-11-13 23:59', 0, false],
  ['Monday review', 'review', '2026-11-16 23:59', 0, false],
  ['next friday demo', 'demo', '2026-11-20 23:59', 0, false],
  ['this friday demo', 'demo', '2026-11-13 23:59', 0, false],
  ['this monday demo', 'this monday demo', null, 0, false],
  ['on friday demo', 'demo', '2026-11-13 23:59', 0, false],
  ['gym sat 10am', 'gym', '2026-11-14 10:00', 0, true],
  ['gym sat', 'gym', '2026-11-14 23:59', 0, false],
  ['call 3pm', 'call', '2026-11-12 15:00', 0, true],
  ['call 3:30pm', 'call', '2026-11-12 15:30', 0, true],
  ['call 3 pm', 'call', '2026-11-12 15:00', 0, true],
  ['call at 3', 'call', '2026-11-12 15:00', 0, true],
  ['call at 15', 'call', '2026-11-12 15:00', 0, true],
  ['lunch noon', 'lunch', '2026-11-12 12:00', 0, true],
  ['sleep midnight', 'sleep', '2026-11-13 00:00', 0, true],
  ['run morning', 'run', '2026-11-13 09:00', 0, true],
  ['call afternoon', 'call', '2026-11-12 15:00', 0, true],
  ['dinner evening', 'dinner', '2026-11-12 20:00', 0, true],
  ['pay in 2 hours', 'pay', '2026-11-12 12:30', 0, true],
  ['pay in 30 minutes', 'pay', '2026-11-12 11:00', 0, true],
  ['pay in 3 days', 'pay', '2026-11-15 10:30', 0, true],
  ['pay in 2 weeks', 'pay', '2026-11-26 10:30', 0, true],
  ['party dec 25', 'party', '2026-12-25 23:59', 0, false],
  ['party december 25', 'party', '2026-12-25 23:59', 0, false],
  ['party 25 dec', 'party', '2026-12-25 23:59', 0, false],
  ['party 12/25', 'party', '2026-12-25 23:59', 0, false],
  ['jan 5 report', 'report', '2027-01-05 23:59', 0, false],
  ['report dec 25 2026', 'report', '2026-12-25 23:59', 0, false],
  ['写周报 !high', '写周报', null, 3, false],
  ['fix !med', 'fix', null, 2, false],
  ['fix !medium', 'fix', null, 2, false],
  ['fix !low', 'fix', null, 1, false],
  ['明天 3pm 开会', '开会', '2026-11-13 15:00', 0, true],
  ['Call mom tomorrow!', 'Call mom', '2026-11-13 23:59', 0, false]
]
for (const [input, wantTitle, wantDue, wantPriority, wantExplicit] of enTable) {
  const result = parseQuickAdd(input, ctx)
  const got = [result.title, local(result.dueAt), result.priority, result.timeExplicit]
  const ok = got[0] === wantTitle && got[1] === wantDue && got[2] === wantPriority && got[3] === wantExplicit
  const want = JSON.stringify([wantTitle, wantDue, wantPriority, wantExplicit])
  assert(ok, `「${input}」→ ${want}` + (ok ? '' : `（实得 ${JSON.stringify(got)}）`))
}

console.log('=== 英文误报反例（13 条）：整串原样留下 ===')
for (const input of [
  'May the force be with you',
  'sat down and read',
  'Sun Microsystems report',
  'march forward',
  'April is nice',
  'join 2 hours of calls',
  'call mom on friday please',
  'we sat together',
  'SAT scores',
  'good morning team',
  'good evening all',
  'Mon ami',
  'Sun Tzu'
]) {
  const r = parseQuickAdd(input, ctx)
  const ok = r.title === input && r.dueAt === null && r.priority === 0 && r.tokens.length === 0
  assert(ok, `「${input}」零消费` + (ok ? '' : `（实得 ${JSON.stringify([r.title, local(r.dueAt), r.priority, r.tokens.length])}）`))
}

console.log('=== 英文取消识别与中文同一套机制 ===')
{
  const r = parseQuickAdd('Call mom tomorrow 3pm', dismissCtx(['relative|tomorrow']))
  assert(
    r.title === 'Call mom tomorrow' && local(r.dueAt) === '2026-11-12 15:00' && r.chips.length === 1,
    '取消 tomorrow 后只剩 3pm' + `（实得 ${JSON.stringify([r.title, local(r.dueAt), r.chips.length])}）`
  )
}

console.log('=== 回收站保留期真值表（满 30 天即清，>= 边界） ===')
// [deletedAtIso, nowIso, 期望]。全部 ISO UTC 瞬间 + epoch 差，期望绝不经被测函数自算。
const retentionTable = [
  [null, '2026-11-12T00:00:00.000Z', false],
  // 刚删除（0 天）
  ['2026-11-12T00:00:00.000Z', '2026-11-12T00:00:00.000Z', false],
  // 29 天：还差一天
  ['2026-10-14T00:00:00.000Z', '2026-11-12T00:00:00.000Z', false],
  // 30 天差 1ms：不清
  ['2026-10-13T00:00:00.001Z', '2026-11-12T00:00:00.000Z', false],
  // 恰好满 30 天：即清（>= 边界）
  ['2026-10-13T00:00:00.000Z', '2026-11-12T00:00:00.000Z', true],
  // 30 天多 1ms：清
  ['2026-10-12T23:59:59.999Z', '2026-11-12T00:00:00.000Z', true],
  // 早已过期
  ['2025-01-01T00:00:00.000Z', '2026-11-12T00:00:00.000Z', true],
  // 未来时间戳：宁可留着，不误删
  ['2026-11-13T00:00:00.000Z', '2026-11-12T00:00:00.000Z', false],
  // 无法解析：一律 false
  ['not-a-date', '2026-11-12T00:00:00.000Z', false],
  ['', '2026-11-12T00:00:00.000Z', false],
  // 第二组时钟：证明 now 是注入的，跨年边界同样按 epoch 差算
  ['2026-12-03T00:00:00.000Z', '2027-01-01T00:00:00.000Z', false],
  ['2026-12-02T00:00:00.000Z', '2027-01-01T00:00:00.000Z', true]
]
for (const [deletedAt, nowIso, want] of retentionTable) {
  const got = isPurgeable(deletedAt, new Date(nowIso))
  assert(got === want, `isPurgeable(${JSON.stringify(deletedAt)}, ${nowIso}) = ${want}` + (got === want ? '' : `（实得 ${got}）`))
}

console.log('=== 重复规则：月度钳制真值表（本地墙钟，期望字面量） ===')
// 逐字移植 runRecurrenceAssertions()：nextMonthlyClamped 把 29–31 日钳到短月
// 最后一天而非跳月，保留时分秒毫秒，候选必须严格晚于 due 与 now。
{
  const at = (y, mo, d, h = 9, mi = 0, s = 0, ms = 0) => new Date(y, mo, d, h, mi, s, ms)
  const key = (d) =>
    d
      ? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}.${d.getMilliseconds()}`
      : 'null'
  // [due, now, 期望]
  const recurrenceClampTable = [
    // 31 日 → 平年 2 月钳到 28
    [at(2026, 0, 31), at(2026, 0, 31), '2026-2-28 9:0:0.0'],
    // 30 日 → 2 月同样钳到 28
    [at(2026, 0, 30, 8), at(2026, 0, 30, 8), '2026-2-28 8:0:0.0'],
    // 29 日 → 平年 2 月钳到 28
    [at(2026, 0, 29), at(2026, 0, 29), '2026-2-28 9:0:0.0'],
    // 闰年 2 月：31 日钳到 29
    [at(2028, 0, 31, 10), at(2028, 0, 31, 10), '2028-2-29 10:0:0.0'],
    // 31 日 → 4 月（30 天）钳到 30
    [at(2026, 2, 31), at(2026, 2, 31), '2026-4-30 9:0:0.0'],
    // 31 日 → 8 月（31 天）不钳
    [at(2026, 6, 31), at(2026, 6, 31), '2026-8-31 9:0:0.0'],
    // 跨年：12 月 31 → 次年 1 月 31
    [at(2026, 11, 31, 23, 59), at(2026, 11, 31, 23, 59), '2027-1-31 23:59:0.0'],
    // now 已过 due 落在月中：从 now 所在月取钳制日
    [at(2026, 0, 31), at(2026, 2, 15, 12), '2026-3-31 9:0:0.0'],
    // now 在 2 月且 due 是 31：2 月 28 仍晚于 now → 取 2 月 28
    [at(2026, 0, 31), at(2026, 1, 10, 12), '2026-2-28 9:0:0.0'],
    // 保留时分秒毫秒
    [at(2026, 0, 31, 18, 30, 45, 500), at(2026, 0, 31, 18, 30, 45, 500), '2026-2-28 18:30:45.500']
  ]
  for (const [due, clampNow, want] of recurrenceClampTable) {
    const got = key(nextMonthlyClamped(due, clampNow))
    assert(got === want, `nextMonthlyClamped(${key(due)}, ${key(clampNow)}) = ${want}` + (got === want ? '' : `（实得 ${got}）`))
  }
  // 超大 INTERVAL 会把候选月推出 JS Date 上限：必须返回 null，绝不能死循环。
  assert(
    nextMonthlyClamped(at(2026, 0, 1), at(2026, 0, 1), 4_000_000) === null,
    'nextMonthlyClamped 超大 INTERVAL 越界 → null（不死循环）'
  )
  assert(
    nextOccurrence(at(2026, 0, 1).toISOString(), 'FREQ=MONTHLY;INTERVAL=4000000', at(2026, 0, 1)) === null,
    'nextOccurrence 超大 INTERVAL → null（不死循环）'
  )

  console.log('=== 重复规则：nextOccurrence 注入时钟真值表（逾期 3 年不断链） ===')
  // 核心是「逾期很久不断链」：旧实现从 due 起逐个迭代、1000 次封顶，每天重复
  // 逾期约 2.7 年就静默返回 null。新实现 rule.after 直接跳到锚点之后。
  // [due（本地墙钟）, rule, now, 期望]
  const occurrenceTable = [
    // 每天重复逾期 3 年（2023-01-01 → 2026-01-01 共 1096 天 > 旧上限 1000）
    [at(2023, 0, 1, 9), 'FREQ=DAILY', at(2026, 0, 1, 8), '2026-1-1 9:0:0.0'],
    // 逾期 3 年且今天的时段已过 → 明天
    [at(2023, 0, 1, 9), 'FREQ=DAILY', at(2026, 0, 1, 10), '2026-1-2 9:0:0.0'],
    // 每周重复逾期 3 年：2023-01-02 是周一，2026-01-01（周四）之后是 01-05 周一
    [at(2023, 0, 2, 9), 'FREQ=WEEKLY', at(2026, 0, 1, 8), '2026-1-5 9:0:0.0'],
    // 每年 2 月 29 日：rrule 跳过非闰年（既有语义保留），2026 之后是 2028
    [at(2020, 1, 29, 9), 'FREQ=YEARLY', at(2026, 0, 1, 8), '2028-2-29 9:0:0.0'],
    // 每月预设逾期 3 年：钳制路径锚在 now 所在月，31 日不钳
    [at(2023, 0, 31, 9), 'FREQ=MONTHLY', at(2026, 0, 15, 8), '2026-1-31 9:0:0.0'],
    // 每月预设：now 在 2 月 → 钳到 28（预设 clamp 语义保留）
    [at(2023, 0, 31, 9), 'FREQ=MONTHLY', at(2026, 1, 15, 8), '2026-2-28 9:0:0.0'],
    // 自定义 INTERVAL=2：月末语义已与预设统一为钳制（产品拍板，不再分叉）。
    // now 落在非序列月 2 月 → 向上对齐到序列月 3 月，31 日不钳。期望值与旧
    // rrule 跳月路径巧合相同，但改注释钉的是新语义：2 月不是被「跳过」，
    // 而是本就不在 1 月出发的隔月序列里；真正的分叉用例见下方短月钳制组。
    [at(2023, 0, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2026, 1, 15, 8), '2026-3-31 9:0:0.0'],
    // 统一语义新增：INTERVAL=2 从 1 月 31 日出发 → 3 月 31 日 → 5 月 31 日
    //（链上两跳分别钉死，now=due 钉「完成当前实例」的第一跳）
    [at(2026, 0, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2026, 0, 31, 9), '2026-3-31 9:0:0.0'],
    [at(2026, 2, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2026, 2, 31, 9), '2026-5-31 9:0:0.0'],
    // 统一语义新增：now 落在非序列月 4 月 → 对齐到 5 月（序列锚定 due 所在月，
    // 不是从 now 所在月起算间隔）
    [at(2026, 0, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2026, 3, 10, 12), '2026-5-31 9:0:0.0'],
    // 统一语义新增：序列月命中 2 月（12 月 31 出发隔 2 月）→ 平年钳 28。
    // 旧 rrule 路径跳过 2/4/6 月直到 8 月 31（旧期望 2026-8-31），统一后不跳月。
    [at(2025, 11, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2025, 11, 31, 9), '2026-2-28 9:0:0.0'],
    // 统一语义新增：闰年 2 月钳 29（旧 rrule 路径同样整月跳过，旧期望 2028-8-31）
    [at(2027, 11, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2027, 11, 31, 9), '2028-2-29 9:0:0.0'],
    // 统一语义新增：30 天月也钳——7 月 31 隔 2 月到 9 月钳 30
    //（旧 rrule 路径跳过 9/11 月，旧期望 2027-1-31）
    [at(2026, 6, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2026, 6, 31, 9), '2026-9-30 9:0:0.0'],
    // 统一语义新增：对齐月的钳制日已过（now 在 9/30 下午）→ 沿序列再进一格
    // 到 11 月钳 30，而不是退回月频或跳年
    [at(2026, 6, 31, 9), 'FREQ=MONTHLY;INTERVAL=2', at(2026, 8, 30, 12), '2026-11-30 9:0:0.0'],
    // due 在未来：下一次实例严格晚于 due（完成当前实例不再生成它自己）
    [at(2026, 10, 20, 9), 'FREQ=DAILY', at(2026, 10, 12, 10), '2026-11-21 9:0:0.0'],
    // COUNT 耗尽：链合法终结，返回 null（UI 层拒绝 COUNT，这里是防御语义）
    [at(2023, 0, 1, 9), 'FREQ=DAILY;COUNT=5', at(2026, 0, 1, 8), 'null']
  ]
  for (const [due, rule, occNow, want] of occurrenceTable) {
    const got = key(nextOccurrence(due.toISOString(), rule, occNow))
    assert(got === want, `nextOccurrence(${key(due)}, ${rule}, ${key(occNow)}) = ${want}` + (got === want ? '' : `（实得 ${got}）`))
  }

  console.log('=== 重复规则：完成日锚点真值表（提前/逾期都从完成时刻起算） ===')
  // 逐字移植 runRecurrenceAssertions() 的完成日表：锚点取完成时刻（秒/毫秒归零），
  // 月频仍走短月钳制。固定完成时钟 2026-11-12 10:30:45.500（周四）。
  const completionNow = at(2026, 10, 12, 10, 30, 45, 500)
  const completionTable = [
    [at(2026, 10, 20, 9), 'FREQ=DAILY', completionNow, '2026-11-13 10:30:0.0'],
    [at(2026, 10, 1, 9), 'FREQ=DAILY', completionNow, '2026-11-13 10:30:0.0'],
    [at(2026, 10, 1, 9), 'FREQ=DAILY;INTERVAL=3', completionNow, '2026-11-15 10:30:0.0'],
    [at(2026, 10, 20, 9), 'FREQ=WEEKLY', completionNow, '2026-11-19 10:30:0.0'],
    [at(2026, 10, 9, 9), 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', completionNow, '2026-11-13 10:30:0.0'],
    [at(2026, 10, 9, 9), 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', at(2026, 10, 13, 10, 30, 45, 500), '2026-11-16 10:30:0.0'],
    [at(2026, 10, 1, 9), 'FREQ=MONTHLY', completionNow, '2026-12-12 10:30:0.0'],
    [at(2026, 0, 1, 9), 'FREQ=MONTHLY', at(2026, 0, 31, 10, 30, 45, 500), '2026-2-28 10:30:0.0'],
    [at(2026, 10, 1, 9), 'FREQ=YEARLY', completionNow, '2027-11-12 10:30:0.0']
  ]
  for (const [due, rule, completionTime, want] of completionTable) {
    const got = key(nextOccurrence(due.toISOString(), rule, completionTime, 'completion'))
    assert(
      got === want,
      `nextOccurrence(${key(due)}, ${rule}, ${key(completionTime)}, completion) = ${want}` +
        (got === want ? '' : `（实得 ${got}）`)
    )
  }

  // 空入参 → null，不抛错。
  assert(nextOccurrence(null, 'FREQ=DAILY', at(2026, 0, 1)) === null, 'nextOccurrence(null due) = null')
  assert(nextOccurrence(at(2026, 0, 1).toISOString(), null, at(2026, 0, 1)) === null, 'nextOccurrence(null rule) = null')
}

console.log('=== 自定义重复：parse/build 往返真值表 ===')
// 逐字移植 runCustomRecurrenceAssertions()：星期规范化排序与复杂子句拒绝。
{
  const parseCases = [
    ['FREQ=DAILY', 'DAILY', 1, []],
    ['FREQ=DAILY;INTERVAL=3', 'DAILY', 3, []],
    ['FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR', 'WEEKLY', 2, ['MO', 'WE', 'FR']],
    ['FREQ=MONTHLY;INTERVAL=2', 'MONTHLY', 2, []],
    ['FREQ=YEARLY', 'YEARLY', 1, []],
    [null, '', 0, []]
  ]
  for (const [rule, freq, interval, weekdays] of parseCases) {
    const parsed = parseCustomRecurrence(rule)
    if (rule === null) {
      assert(parsed === null, 'parseCustomRecurrence(null) = null' + (parsed === null ? '' : `（实得 ${JSON.stringify(parsed)}）`))
      continue
    }
    const ok =
      parsed &&
      parsed.freq === freq &&
      parsed.interval === interval &&
      JSON.stringify(parsed.weekdays) === JSON.stringify(weekdays)
    assert(ok, `parseCustomRecurrence(${rule}) = ${JSON.stringify({ freq, interval, weekdays })}` + (ok ? '' : `（实得 ${JSON.stringify(parsed)}）`))
  }
  const buildCases = [
    [{ freq: 'DAILY', interval: 1, weekdays: [] }, 'FREQ=DAILY'],
    [{ freq: 'DAILY', interval: 3, weekdays: [] }, 'FREQ=DAILY;INTERVAL=3'],
    [{ freq: 'WEEKLY', interval: 2, weekdays: ['FR', 'MO', 'WE'] }, 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR'],
    [{ freq: 'WEEKLY', interval: 1, weekdays: [] }, 'FREQ=WEEKLY'],
    [{ freq: 'MONTHLY', interval: 2, weekdays: ['MO'] }, 'FREQ=MONTHLY;INTERVAL=2']
  ]
  for (const [input, want] of buildCases) {
    const got = buildCustomRecurrence(input)
    assert(got === want, `buildCustomRecurrence(${JSON.stringify(input)}) = ${want}` + (got === want ? '' : `（实得 ${got}）`))
  }
  for (const complex of ['FREQ=MONTHLY;BYMONTHDAY=15', 'FREQ=DAILY;COUNT=5', 'FREQ=WEEKLY;BYSETPOS=1']) {
    const got = parseCustomRecurrence(complex)
    assert(got === null, `复杂子句拒绝：${complex}` + (got === null ? '' : `（实得 ${JSON.stringify(got)}）`))
  }
}

// ---------- 自动备份文件名校验（与 assertions.ts runBackupNameAssertions 逐字镜像） ----------
{
  const table = [
    ['polaris-auto-2026-11-19T02-00-00-000Z.json', true],
    ['polaris-auto-2026-01-01T00-00-00-000Z.json', true],
    ['polaris-auto-2026-11-19T02-00-00-000Z.zip', true],
    ['polaris-auto-2026-01-01T00-00-00-000Z.zip', true],
    ['', false],
    ['polaris-auto-.json', false],
    ['polaris-auto-.zip', false],
    ['polaris-auto-2026-11-19T02-00-00-000Z.json.tmp', false],
    ['polaris-auto-2026-11-19T02-00-00-000Z.JSON', false],
    ['polaris-auto-2026-11-19T02-00-00-000Z.ZIP', false],
    ['polaris-backup-2026-11-19T02-00-00-000Z.json', false],
    ['../polaris-auto-2026-11-19T02-00-00-000Z.json', false],
    ['..\\polaris-auto-2026-11-19T02-00-00-000Z.json', false],
    ['sub/polaris-auto-2026-11-19T02-00-00-000Z.json', false],
    ['polaris-auto-..2026-11-19T02-00-00-000Z.json', false],
    ['polaris-auto-2026-11-19T02:00:00.000Z.json', false],
    ['polaris-auto-2026-11-19T02-00-00-000Z.json\n', false],
    ['{SECRET_suhq3wqz}', false]
  ]
  for (const [name, want] of table) {
    const got = isAutoBackupFileName(name)
    assert(got === want, `备份文件名 ${JSON.stringify(name)} → ${want}` + (got === want ? '' : `（实得 ${got}）`))
  }
}

// ---------- ZIP 条目路径门禁（备份导入安全边界） ----------
{
  const table = [
    ['manifest.json', false],
    ['attachments/abc/def.png', false],
    ['../evil.txt', true],
    ['attachments/../../evil.txt', true],
    ['/abs/evil.txt', true],
    ['C:/evil.txt', true],
    ['C:\\evil.txt', true],
    ['attachments\\abc\\def.png', true],
    ['attachments//def.png', true],
    ['attachments/./def.png', true],
    ['attachments/a\u0000b', true],
    ['', true]
  ]
  for (const [name, want] of table) {
    const got = isUnsafeArchivePath(name)
    assert(got === want, `ZIP 路径 ${JSON.stringify(name)} → unsafe=${want}` + (got === want ? '' : `（实得 ${got}）`))
  }
}

// ---------- CSV 导出：契约表头 + escaping + 逐字全文（导入已移除，无回导圆环） ----------
{
  const q = '"'
  const esc = [
    ['plain', 'plain'],
    ['a,b', q + 'a,b' + q],
    ['say ' + q + 'hi' + q, q + 'say ' + q + q + 'hi' + q + q + q],
    ['line1\nline2', q + 'line1\nline2' + q],
    ['', '']
  ]
  for (const [input, want] of esc) {
    const got = csvField(input)
    assert(got === want, `csvField(${JSON.stringify(input)}) = ${JSON.stringify(want)}` + (got === want ? '' : `（实得 ${JSON.stringify(got)}）`))
  }
  const due = new Date(2026, 10, 20, 9, 5, 0).toISOString()
  assert(formatCsvDue(due) === '2026-11-20T09:05:00', 'formatCsvDue 本地墙钟补零' + (formatCsvDue(due) === '2026-11-20T09:05:00' ? '' : `（实得 ${formatCsvDue(due)}）`))
  const sample = {
    title: '圆环任务,带逗号',
    // 备注在库里已是富文本 HTML：CSV 必须剥掉标签，只导出可读文本。
    notes: '<p>备注含' + q + '引号' + q + ',逗号<br><strong>加粗</strong></p>',
    priority: 3,
    dueAt: due,
    completed: false,
    projectName: '圆环项目',
    tags: ['甲', '乙'],
    subtasks: ['步骤一', '步骤二']
  }
  const text = buildCsvExport([sample, { ...sample, title: '已完成件', completed: true, subtasks: [], tags: [], projectName: null, dueAt: null, priority: 0 }])
  assert(text.startsWith('\uFEFF' + CSV_EXPORT_HEADERS.join(',') + '\r\n'), '导出首行 BOM+契约表头')
  assert(text.endsWith('\r\n'), 'CRLF 行尾')
  const wantText = '\uFEFF' + [
    CSV_EXPORT_HEADERS.join(','),
    'task,"圆环任务,带逗号","备注含""引号"",逗号\n加粗",4,1,圆环项目,"甲,乙",active,2026-11-20T09:05:00,en,,',
    'task,步骤一,,4,2,,,active,2026-11-20T09:05:00,en,,',
    'task,步骤二,,4,2,,,active,2026-11-20T09:05:00,en,,',
    'task,已完成件,"备注含""引号"",逗号\n加粗",1,1,,,completed,,en,,'
  ].join('\r\n') + '\r\n'
  assert(text === wantText, '导出全文逐字相等：富文本备注剥标签/escaping/INDENT 子任务/标签逗号加引号/优先级 3→4/墙钟/完成态' + (text === wantText ? '' : `（实得 ${JSON.stringify(text)}）`))
  for (const p of [0, 1, 2, 3]) {
    const one = buildCsvExport([{ ...sample, priority: p, subtasks: [], tags: [], notes: '' }])
    const want = '\uFEFF' + CSV_EXPORT_HEADERS.join(',') + '\r\n' + `task,"圆环任务,带逗号",,${p + 1},1,圆环项目,,active,2026-11-20T09:05:00,en,,\r\n`
    const ok = one === want
    assert(ok, `优先级 ${p} → CSV ${p + 1}` + (ok ? '' : `（实得 ${JSON.stringify(one)}）`))
  }
  const assembled = csvExportFromBackup({
    projects: [{ id: 'p1', name: '装配项目' }],
    tasks: [
      { id: 't1', title: '活任务', notes: '', priority: 1, dueAt: null, completed: false, deletedAt: null, projectId: 'p1', tags: [{ name: '装配标签' }] },
      { id: 't2', title: '回收站任务', notes: '', priority: 0, dueAt: null, completed: false, deletedAt: '2026-11-19T00:00:00.000Z', projectId: null, tags: [] }
    ],
    subtasks: [{ taskId: 't1', title: '装配步骤' }]
  })
  const wantAssembled = '\uFEFF' + [
    CSV_EXPORT_HEADERS.join(','),
    'task,活任务,,2,1,装配项目,装配标签,active,,en,,',
    'task,装配步骤,,2,2,,,active,,en,,'
  ].join('\r\n') + '\r\n'
  const aok = assembled === wantAssembled
  assert(aok, 'csvExportFromBackup：过滤回收站 + 项目/标签/子任务 join' + (aok ? '' : `（实得 ${JSON.stringify(assembled)}）`))
}

// ---------- ICS 导出：escaping + UTC 即刻 + 全天排他 DTEND + 优先级 + 过滤 + 字节折叠 ----------
// 与 smoke.ts 的 icsExportWorks 守卫互为镜像，改一处另一处跟着改。
{
  const esc = [
    ['plain', 'plain'],
    ['a;b', 'a\\;b'],
    ['a,b', 'a\\,b'],
    ['a\\b', 'a\\\\b'],
    ['line1\nline2', 'line1\\nline2'],
    ['a\r\nb', 'a\\nb']
  ]
  for (const [input, want] of esc) {
    const got = icsEscape(input)
    assert(got === want, `icsEscape(${JSON.stringify(input)}) = ${JSON.stringify(want)}` + (got === want ? '' : `（实得 ${JSON.stringify(got)}）`))
  }
  // 折行必须按码点推进：21 个中文（8 + 63 = 71 octet）后只剩 3 octet，
  // UTF-16 码元贪心会停在高代理项之后，emoji 落盘成两个 U+FFFD。
  const emojiHead = 'SUMMARY:' + '中'.repeat(21) + '😀'
  const emojiFolded = icsFold('SUMMARY', '中'.repeat(21) + '😀')
  const emojiSegments = emojiFolded.split('\r\n ')
  const noLoneSurrogate = emojiSegments.every(
    (segment) => !/[\uD800-\uDBFF]$/.test(segment) && !/^[\uDC00-\uDFFF]/.test(segment)
  )
  assert(
    noLoneSurrogate && emojiSegments.join('') === emojiHead,
    'ICS 折行不切断代理对（emoji 不产生 U+FFFD）' +
      (noLoneSurrogate && emojiSegments.join('') === emojiHead ? '' : `（实得 ${JSON.stringify(emojiSegments)}）`)
  )
  // UTC 即刻与时区无关（getUTC*）：2026-11-25 09:00 本地（UTC+8）→ 010000Z。
  assert(icsInstant('2026-11-25T09:00:00') === '20261125T010000Z', 'icsInstant UTC 基本格式带 Z')
  assert(icsDate(new Date(2026, 11, 25)) === '20261225', 'icsDate 本地日基本格式')
  const stamp = new Date(Date.UTC(2026, 10, 25, 2, 0, 0))
  const mk = (over = {}) => ({
    id: 't-1',
    title: '事件甲',
    notes: '',
    priority: 2,
    dueAt: '2026-11-25T09:00:00',
    startAt: '2026-11-25T09:00:00',
    endAt: '2026-11-25T10:30:00',
    allDay: false,
    completed: false,
    projectName: null,
    tags: [],
    ...over
  })
  const text = buildIcsExport([mk()], stamp)
  const wantText = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Polaris//Polaris Todo//CN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Polaris',
    'BEGIN:VEVENT',
    'UID:t-1@polaris.local',
    'DTSTAMP:20261125T020000Z',
    'DTSTART:20261125T010000Z',
    'DTEND:20261125T023000Z',
    'SUMMARY:事件甲',
    'PRIORITY:5',
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n') + '\r\n'
  assert(text === wantText, 'ICS 全文逐字相等：PRODID/UTC 即刻/优先级 2→5' + (text === wantText ? '' : `（实得 ${JSON.stringify(text)}）`))
  // CATEGORIES 是逗号分隔的多个 TEXT：分隔逗号必须保持裸逗号，只转义值内部。
  const tagged = buildIcsExport([mk({ id: 't-tags', tags: ['工作', '重要'] })], stamp)
  assert(
    tagged.includes('CATEGORIES:工作,重要') && !tagged.includes('工作\\,重要'),
    'CATEGORIES 用裸逗号分隔多个标签' + (tagged.includes('CATEGORIES:工作,重要') ? '' : `（实得 ${JSON.stringify(tagged.match(/CATEGORIES:[^\r\n]*/)?.[0])}）`)
  )
  // 全天：DTEND 排他（两天事件 → 结束日 +1）；优先级 3→1、1→9、0→0；完成标记；无日期过滤。
  const allDayText = buildIcsExport([
    mk({ id: 't-2', title: '全天跨两天', allDay: true, startAt: '2026-11-26T00:00:00', endAt: '2026-11-27T23:59:00', priority: 3 }),
    mk({ id: 't-3', title: '单日全天', allDay: true, startAt: '2026-11-28T00:00:00', endAt: null, priority: 1 }),
    mk({ id: 't-4', title: '完成件', completed: true, priority: 0 }),
    mk({ id: 't-5', title: '无日期', dueAt: null, startAt: null, endAt: null })
  ], stamp)
  assert(allDayText.includes('DTSTART;VALUE=DATE:20261126\r\nDTEND;VALUE=DATE:20261128\r\nSUMMARY:全天跨两天\r\nPRIORITY:1\r\n'), '全天跨天 DTEND 排他（结束日+1）+ 优先级 3→1')
  assert(allDayText.includes('DTSTART;VALUE=DATE:20261128\r\nDTEND;VALUE=DATE:20261129\r\nSUMMARY:单日全天\r\nPRIORITY:9\r\n'), '单日全天 DTEND=次日 + 优先级 1→9')
  assert(allDayText.includes('X-POLARIS-COMPLETED:TRUE'), '完成任务带 X 标记')
  assert(!allDayText.includes('无日期'), '无日期任务不进 ICS')
  assert(!allDayText.includes('SUMMARY:事件甲'), '首个 fixture 不在第二个导出里')
  // 装配：回收站过滤 + 计数。
  const assembled = icsExportFromBackup({
    projects: [{ id: 'p1', name: '装配项目' }],
    tasks: [
      { id: 't1', title: '活事件', notes: '', priority: 0, dueAt: '2026-11-25T09:00:00', startAt: null, endAt: null, allDay: false, completed: false, deletedAt: null, projectId: 'p1', tags: [{ name: '甲' }] },
      { id: 't2', title: '回收站事件', notes: '', priority: 0, dueAt: '2026-11-25T09:00:00', startAt: null, endAt: null, allDay: false, completed: false, deletedAt: '2026-11-19T00:00:00.000Z', projectId: null, tags: [] }
    ]
  })
  assert(assembled.count === 1 && assembled.text.includes('SUMMARY:活事件') && !assembled.text.includes('回收站事件'), 'icsExportFromBackup：过滤回收站 + 计数')
  // 折叠：长中文标题按字节折（75 octet 预算），续行以空格开头；去续行空白还原原文。
  const longTitle = '长'.repeat(60)
  const folded = buildIcsExport([mk({ id: 't-9', title: longTitle })], stamp)
  const unfolded = folded.split('\r\n').map((line) => line.startsWith(' ') ? line.slice(1) : line).join('')
  assert(unfolded.includes('SUMMARY:' + longTitle), '长行折叠往返还原（75 octet + 空格续行）')
  let maxBytes = 0
  for (const line of folded.split('\r\n')) maxBytes = Math.max(maxBytes, new TextEncoder().encode(line).length)
  assert(maxBytes <= 75, '所有行 ≤75 octet（实得最大 ' + maxBytes + '）')
}

// MCP 客户端配置：设置页一键复制的四种形状。三种 JSON 客户端统一走 mcpServers
// （VS Code 取当前 Copilot harness 的格式，旧 servers 已随 Local harness 退役）；
// Codex 是 TOML，按关键行断言。掩码令牌也必须能原样生成配置——屏幕展示走的
// 就是这条路，复制时才换成完整令牌。
console.log('\n=== MCP 客户端配置真值表 ===')
{
  const endpoint = 'http://127.0.0.1:3737/mcp'
  const token = 'sk-' + 'a1'.repeat(32)
  const ids = MCP_CLIENT_TEMPLATES.map((client) => client.id).join(',')
  assert(ids === 'claude,cursor,vscode,codex', `客户端顺序固定（实得 ${ids}）`)
  assert(MCP_SERVER_KEY === 'polaris-todo', `服务器键固定为 polaris-todo（实得 ${MCP_SERVER_KEY}）`)
  for (const client of MCP_CLIENT_TEMPLATES) {
    const text = client.build(endpoint, token)
    assert(text.length > 0, `${client.id} 生成非空配置`)
    if (client.id === 'codex') {
      assert(
        text.includes(`[mcp_servers.${MCP_SERVER_KEY}]`) &&
          text.includes(`url = "${endpoint}"`) &&
          text.includes(`"Authorization" = "Bearer ${token}"`),
        'Codex 用 TOML 表 + http_headers 静态 Bearer'
      )
    } else {
      let parsed = null
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = null
      }
      assert(parsed !== null, `${client.id} 输出合法 JSON`)
      const server = parsed?.mcpServers?.[MCP_SERVER_KEY]
      assert(
        server?.type === 'http' &&
          server?.url === endpoint &&
          server?.headers?.Authorization === `Bearer ${token}`,
        `${client.id} 是 Streamable HTTP + Bearer 头`
      )
      assert(!parsed?.mcpServers?.polaris, `${client.id} 不再生成旧键 polaris`)
      if (client.id === 'vscode') {
        assert(
          Array.isArray(server?.tools) && server.tools.length === 1 && server.tools[0] === '*',
          'VS Code 显式声明 tools: ["*"]'
        )
      }
    }
    const masked = client.build(endpoint, 'sk-abcdef…uvwxyz')
    assert(masked.includes('sk-abcdef…uvwxyz'), `${client.id} 掩码令牌原样进入配置`)
  }
  // 配置块固定短掩码：前四后四 + 5 个星号，中段永不上屏；旧无前缀 token 不补 sk-。
  const fullToken = 'sk-' + '1234' + 'a'.repeat(56) + '5678'
  assert(maskMcpTokenForDisplay(fullToken) === 'sk-1234*****5678', '配置块掩码：sk- + 前四 + 5 星 + 后四')
  assert(!maskMcpTokenForDisplay(fullToken).includes('a'.repeat(56)), '配置块掩码中段不上屏')
  assert(
    maskMcpTokenForDisplay('1234' + 'a'.repeat(56) + '5678') === '1234*****5678',
    '无前缀旧 token 掩码不补 sk-'
  )
}

console.log('\n=== 附件纯函数真值表（文件名清洗 / mime / 体积 / 上限） ===')
// [raw, expected]：反斜杠与正斜杠都当路径分隔符；Windows 非法字符与控制字符剔除；
// 清成空串落保底名；超长裁到 200。
for (const [raw, expected] of [
  ['../../etc/passwd', 'passwd'],
  ['C:\\Users\\me\\报告.pdf', '报告.pdf'],
  ['截图 2026-11-30 10.30.00.png', '截图 2026-11-30 10.30.00.png'],
  ['a<b>c:d"e|f?g*h.txt', 'abcdefgh.txt'],
  ['   ', 'file'],
  ['..', 'file'],
  ['x'.repeat(260) + '.png', 'x'.repeat(200)]
]) {
  assert(sanitizeAttachmentName(raw) === expected, `清洗 ${JSON.stringify(raw.slice(0, 24))} → ${JSON.stringify(expected.slice(0, 24))}`)
}
// 扩展名只认 1–12 位字母数字，大小写归一。
assert(attachmentExtension('报告.PDF') === '.pdf', '.PDF 归一为 .pdf')
assert(attachmentExtension('noext') === '', '无扩展名返回空串')
assert(attachmentExtension('a.verylongextension') === '', '超过 12 位的扩展名忽略')
assert(attachmentExtension('a.tar.gz') === '.gz', '多段扩展名只取最后一段')
// mime 兜底推断：图片/文本按扩展名，未知 octet-stream。
assert(guessMimeType('photo.JPG') === 'image/jpeg', 'JPG → image/jpeg')
assert(guessMimeType('note.txt') === 'text/plain', 'txt → text/plain')
assert(guessMimeType('blob.unknown') === 'application/octet-stream', '未知扩展名 → octet-stream')
// 可预览图片白名单：SVG 故意排除（协议不返回可执行的 svg 文档）。
assert(isPreviewableImage('image/png'), 'PNG 可预览')
assert(isPreviewableImage('IMAGE/GIF'), 'GIF 大小写不敏感')
assert(!isPreviewableImage('image/svg+xml'), 'SVG 不进缩略图/灯箱')
assert(!isPreviewableImage('application/pdf'), 'PDF 不是图片')
// 体积格式化：整数档不带小数，个位档保留一位；上限 20MB 的展示文案与常量一致。
for (const [bytes, expected] of [
  [0, '0 B'],
  [512, '512 B'],
  [1024, '1.0 KB'],
  [1536, '1.5 KB'],
  [1024 * 1024, '1.0 MB'],
  [10 * 1024 * 1024, '10 MB'],
  [ATTACHMENT_MAX_BYTES, '20 MB']
]) {
  assert(formatFileSize(bytes) === expected, `${bytes} → ${expected}`)
}
// 上限边界：恰好 20MB 允许，多 1 字节拒绝；NaN 也算超额（防坏数据）。
assert(!isAttachmentOverLimit(ATTACHMENT_MAX_BYTES), '恰好 20MB 允许')
assert(isAttachmentOverLimit(ATTACHMENT_MAX_BYTES + 1), '20MB + 1 字节拒绝')
assert(isAttachmentOverLimit(Number.NaN), 'NaN 体积按超额处理')

console.log('=== ICS 导入与只读展开真值表 ===')
// 逐字移植 runIcsImportAssertions()：行折叠、DATE/UTC/TZID、取消与缺字段跳过、
// 重复展开次数与元信息。
{
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:holiday-1',
    'SUMMARY:国庆假期',
    'DTSTART;VALUE=DATE:20261001',
    'DTEND;VALUE=DATE:20261008',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:weekly-1',
    'SUMMARY:周会',
    'DTSTART:20261113T020000Z',
    'DTEND:20261113T030000Z',
    'RRULE:FREQ=WEEKLY',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:cancelled-1',
    'SUMMARY:取消的会议',
    'DTSTART:20261113T020000Z',
    'STATUS:CANCELLED',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:no-summary-1',
    'DTSTART:20261113T020000Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:folded-1',
    'SUMMARY:被折叠的长标',
    ' 题',
    'DTSTART;TZID=Asia/Shanghai:20261113T100000',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n')

  const parsed = parseIcs(ics)
  assert(parsed.events.length === 3, `ICS 事件数 = 3（实得 ${parsed.events.length}）`)
  assert(parsed.skipped === 2, `ICS 跳过数 = 2（实得 ${parsed.skipped}）`)

  const holiday = parsed.events.find((event) => event.uid === 'holiday-1')
  assert(Boolean(holiday) && holiday.allDay === true, 'DATE 事件按全天导入')
  const holidayDate = holiday ? new Date(holiday.startAt) : null
  assert(
    Boolean(holidayDate) &&
      holidayDate.getFullYear() === 2026 &&
      holidayDate.getMonth() === 9 &&
      holidayDate.getDate() === 1 &&
      holidayDate.getHours() === 0,
    'DATE 事件落在本地 2026-10-01 00:00'
  )

  const weekly = parsed.events.find((event) => event.uid === 'weekly-1')
  assert(
    Boolean(weekly) &&
      weekly.startAt === '2026-11-13T02:00:00.000Z' &&
      weekly.endAt === '2026-11-13T03:00:00.000Z' &&
      weekly.rrule === 'FREQ=WEEKLY',
    'UTC 事件时刻与 RRULE 原样保留'
  )

  const folded = parsed.events.find((event) => event.uid === 'folded-1')
  assert(
    Boolean(folded) &&
      folded.summary === '被折叠的长标题' &&
      folded.startAt === '2026-11-13T02:00:00.000Z',
    '折行拼接 + TZID=Asia/Shanghai 换算 UTC'
  )

  const source = {
    id: 'src-1',
    name: '订阅甲',
    url: null,
    filePath: null,
    kind: 'file',
    color: '#5EEAD4',
    enabled: true,
    refreshHours: 0,
    lastCheckedAt: null,
    lastError: null,
    createdAt: '',
    updatedAt: ''
  }
  const eventStart = new Date(2026, 10, 13, 10, 0, 0)
  const event = {
    id: 'evt-1',
    sourceId: 'src-1',
    uid: 'u-1',
    summary: '周会',
    description: null,
    location: null,
    startAt: eventStart.toISOString(),
    endAt: new Date(eventStart.getTime() + 60 * 60 * 1000).toISOString(),
    allDay: false,
    rrule: 'FREQ=WEEKLY',
    updatedAt: ''
  }
  const occurrences = expandCalendarEvents(
    [event],
    [source],
    new Date(2026, 10, 12, 0, 0, 0),
    new Date(2026, 10, 27, 0, 0, 0)
  )
  assert(occurrences.length === 2, `每周重复在窗口内展开 2 次（实得 ${occurrences.length}）`)
  assert(
    occurrences[0]?.sourceName === '订阅甲' && occurrences[0]?.color === '#5EEAD4',
    '实例携带来源名与源颜色'
  )
  assert(
    occurrences[0]?.key === `evt-1:${eventStart.toISOString()}`,
    '实例 key = 事件 id + 实例开始时刻'
  )
  const outside = expandCalendarEvents(
    [{ ...event, rrule: null, startAt: new Date(2026, 11, 1, 10).toISOString() }],
    [source],
    new Date(2026, 10, 12, 0, 0, 0),
    new Date(2026, 10, 27, 0, 0, 0)
  )
  assert(outside.length === 0, '窗口外单次事件不展开')
}

console.log('\n=== 桌面小组件今日筛选 ===')
{
  const widgetNow = new Date(2026, 10, 12, 10, 30, 0)
  const at = (day, hour, minute = 0) => new Date(2026, 10, day, hour, minute, 0).toISOString()
  const make = (id, dueAt, extra = {}) => ({
    id,
    title: id,
    completed: false,
    dueAt,
    allDay: false,
    priority: 0,
    projectId: null,
    deletedAt: null,
    ...extra
  })
  const tasks = [
    make('overdue', at(11, 9)),
    make('allday', at(12, 0), { allDay: true }),
    make('timed', at(12, 9)),
    make('evening-low', at(12, 18)),
    make('evening-high', at(12, 18), { priority: 3 }),
    make('late', new Date(2026, 10, 12, 23, 59, 59, 999).toISOString()),
    make('tomorrow', at(13, 9)),
    make('no-due', null),
    make('completed', at(12, 9), { completed: true }),
    make('deleted', at(12, 9), { deletedAt: at(12, 8) })
  ]
  const picked = selectWidgetTasks(tasks, widgetNow)
  const order = picked.map((task) => task.id).join(',')
  assert(
    order === 'overdue,allday,timed,evening-high,evening-low,late',
    `今日口径：逾期在前、按截止升序、同刻优先级降序（实得 ${order}）`
  )
  assert(picked.length === 6, `排除明天/无截止/已完成/已删除（实得 ${picked.length}）`)
  assert(isWidgetTaskOverdue(tasks[2], widgetNow) === true, '有时刻的任务过了时刻算逾期')
  assert(isWidgetTaskOverdue(tasks[1], widgetNow) === false, '全天任务当天不算逾期')
  assert(
    isWidgetTaskOverdue(make('yesterday-allday', at(11, 0), { allDay: true }), widgetNow) === true,
    '全天任务跨天算逾期'
  )
  assert(isWidgetTaskOverdue(tasks[6], widgetNow) === false, '未来任务不算逾期')
  assert(isWidgetTaskOverdue(tasks[7], widgetNow) === false, '无截止不算逾期')
  const tomorrowMidnight = make('midnight', new Date(2026, 10, 13, 0, 0, 0, 0).toISOString())
  assert(selectWidgetTasks([tomorrowMidnight], widgetNow).length === 0, '明天 00:00 不进入今天')

  const progress = widgetDayProgress(tasks, widgetNow)
  assert(
    progress.done === 1 && progress.total === 7,
    `今日进度：7 条今天/逾期里完成 1 条（实得 ${progress.done}/${progress.total}）`
  )
  const upcoming = selectUpcomingWidgetTasks(
    [
      ...tasks,
      make('next-week', at(15, 9)),
      make('next-week-done', at(15, 9), { completed: true })
    ],
    widgetNow,
    2
  )
  const upcomingOrder = upcoming.map((task) => task.id).join(',')
  assert(
    upcomingOrder === 'tomorrow,next-week',
    `接下来：只取未来未完成，按截止升序，limit 生效（实得 ${upcomingOrder}）`
  )
}

// ---------- 时间视图归属 ----------
{
  console.log('=== 时间视图归属 ===')
  const bucketNow = new Date(2026, 11, 7, 10, 0, 0)
  const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute, 0, 0).toISOString()
  assert(taskTimeBucket({ dueAt: at(7, 18), remindAt: null }, bucketNow) === 'today', '截止今天 → 今天')
  assert(taskTimeBucket({ dueAt: at(6, 18), remindAt: null }, bucketNow) === 'today', '逾期截止 → 今天')
  assert(taskTimeBucket({ dueAt: at(8, 9), remindAt: null }, bucketNow) === 'upcoming', '截止明天 → 即将到来')
  assert(taskTimeBucket({ dueAt: null, remindAt: at(7, 18) }, bucketNow) === 'today', '仅提醒今天 → 今天')
  assert(taskTimeBucket({ dueAt: null, remindAt: at(6, 18) }, bucketNow) === 'today', '仅提醒已过 → 今天')
  assert(taskTimeBucket({ dueAt: null, remindAt: at(8, 9) }, bucketNow) === 'upcoming', '仅提醒明天 → 即将到来')
  assert(taskTimeBucket({ dueAt: null, remindAt: null }, bucketNow) === 'none', '无截止无提醒 → none')
  assert(taskTimeBucket({ dueAt: at(8, 9), remindAt: at(7, 18) }, bucketNow) === 'upcoming', '截止优先于提醒')
  assert(taskTimeBucket({ dueAt: at(7, 18), remindAt: at(8, 9) }, bucketNow) === 'today', '有截止时提醒不改变归属')
  assert(
    taskTimeBucket({ dueAt: null, remindAt: new Date(2026, 11, 8, 0, 0, 0, 0).toISOString() }, bucketNow) === 'upcoming',
    '明天 00:00 属于即将到来'
  )
  assert(
    taskTimeBucket({ dueAt: null, remindAt: new Date(2026, 11, 7, 23, 59, 59, 999).toISOString() }, bucketNow) === 'today',
    '今天 23:59:59 属于今天'
  )
}

// ---------- 提醒摘要与快捷截止 ----------
{
  console.log('=== 提醒摘要与快捷截止 ===')
  const t = (key, params) => (params && 'count' in params ? `${key}#${params.count}` : key)
  const realNow = Date.now()
  const due = new Date(realNow + 5 * 3600000).toISOString()
  const minutesBefore = (n) => new Date(new Date(due).getTime() - n * 60000).toISOString()
  assert(
    reminderSummary({ dueAt: due, remindAt: minutesBefore(10) }, t, 'zh-CN') === 'detail.advanceMinutes#10',
    '10 分钟提前量按分钟说'
  )
  assert(
    reminderSummary({ dueAt: due, remindAt: due }, t, 'zh-CN') === 'detail.dueAt',
    '同时刻提醒说截止时'
  )
  assert(
    reminderSummary({ dueAt: due, remindAt: minutesBefore(3 * 24 * 60) }, t, 'zh-CN') === 'detail.advanceDays#3',
    '3 天提前量按天说'
  )
  assert(
    reminderSummary({ dueAt: due, remindAt: minutesBefore(90) }, t, 'zh-CN') === 'detail.advanceMinutes#90',
    '90 分钟仍按分钟说'
  )
  assert(
    !reminderSummary({ dueAt: due, remindAt: minutesBefore(10 * 24 * 60) }, t, 'zh-CN').startsWith('detail.'),
    '超过一周退回绝对时刻'
  )
  assert(
    !reminderSummary({ dueAt: null, remindAt: minutesBefore(10) }, t, 'zh-CN').startsWith('detail.'),
    '无截止时用绝对时刻'
  )

  // 相对时间：未来用「还剩 3 小时」，不是 date-fns 中文默认的「3 小时内」。
  const relNow = new Date(2026, 11, 7, 10, 0, 0)
  const inThreeHours = new Date(2026, 11, 7, 13, 0, 0).toISOString()
  const pastThreeHours = new Date(2026, 11, 7, 7, 0, 0).toISOString()
  assert(relativeTime(inThreeHours, 'zh-CN', relNow) === '还剩 3 小时', '未来说明还剩多久')
  assert(relativeTime(inThreeHours, 'en', relNow) === 'in 3 hours', 'English future uses "in"')
  assert(relativeTime(pastThreeHours, 'zh-CN', relNow) === '3 小时前', '过去说多久以前')

  const label = (key) => key
  const farDue = new Date(realNow + 7 * 86400000).toISOString()
  assert(quickDuePreset(label, farDue) === null, '远期截止没有更晚的快捷槽位时不显示按钮')
  const nearDue = new Date(realNow + 30 * 60000).toISOString()
  const near = quickDuePreset(label, nearDue)
  assert(
    Boolean(near) && new Date(near.value).getTime() > new Date(nearDue).getTime(),
    '快捷截止永远晚于当前截止'
  )
}

console.log('\n=== 备份策略真值表（空库不写自动备份 / 一键清理计划） ===')
{
  const skip = (taskCount, projectCount, existingBackups) =>
    shouldSkipAutoBackup({ taskCount, projectCount, existingBackups })
  assert(skip(0, 0, 3) === true, '空库且已有旧备份：跳过自动备份（库损坏后从空库启动）')
  assert(skip(0, 0, 0) === false, '空库且没有任何旧备份：照常写（全新库）')
  assert(skip(5, 0, 9) === false, '有任务：照常写')
  assert(skip(0, 2, 7) === false, '只有项目没有任务：照常写')
  assert(skip(5, 2, 21) === false, '任务与项目都有：照常写')

  assert(BACKUP_CLEANUP_TARGET_RATIO === 0.8, '清理落点是配额的八成（与用量条转黄阈值一致）')
  const name = (day) => `polaris-auto-2026-11-${day}T00-00-00-000Z.zip`
  // 四份共 80 字节；名字即时间戳，01 最旧、04 最新。
  const items = [
    { name: name('03'), sizeBytes: 20 },
    { name: name('01'), sizeBytes: 30 },
    { name: name('04'), sizeBytes: 10 },
    { name: name('02'), sizeBytes: 20 }
  ]
  assert(
    JSON.stringify(planBackupCleanup(items, 50)) === JSON.stringify([name('01'), name('02')]),
    '配额 50（落点 40）：删最旧两份后剩 30 字节'
  )
  assert(
    JSON.stringify(planBackupCleanup(items, 50, 0.5)) === JSON.stringify([name('01'), name('02'), name('03')]),
    '落点可调：八成改五成（25）时要删三份'
  )
  assert(
    JSON.stringify(planBackupCleanup(items, 1)) === JSON.stringify([name('01'), name('02'), name('03')]),
    '配额再小也至少保留最新的一份'
  )
  assert(JSON.stringify(planBackupCleanup(items, 0)) === '[]', '配额不限：没有可清理的')
  assert(JSON.stringify(planBackupCleanup(items, 1000)) === '[]', '用量本来就在落点以内：不删')
  assert(
    JSON.stringify(planBackupCleanup([{ name: name('01'), sizeBytes: 500 }], 1)) === '[]',
    '只有一份：无论多大都不删'
  )
  assert(planBackupCleanup(items, 100) !== items, '计划不改动传入的列表')
}

console.log('=== 应用内快捷键注册表不变量 ===')
// 默认键串是「没有覆盖时的生效值」，而冲突检测只在改键时跑、管不到默认态：默认表
// 自己必须形状合法、互不重复（重复时排在前面的行会吃掉后面那行的按键），且已是
// 归一化形（改回默认靠字面相等删掉覆盖）。视图导航默认必须带修饰键（裸键易误触），
// 并且不得与全局热键的默认组合相同（main/hotkey.ts 的 GLOBAL_HOTKEY_ACCELERATOR）：
// 全局热键由系统抢先接走，相同组合下应用内那一行永远收不到按键。
const { APP_SHORTCUTS, isValidAppKeys, normalizeKeys, parseKeys } = await import('../src/shared/shortcuts.ts')
const defaultKeysList = APP_SHORTCUTS.map((item) => item.defaultKeys)
const viewDefs = APP_SHORTCUTS.filter((item) => item.view)
assert(APP_SHORTCUTS.every((item) => isValidAppKeys(item.defaultKeys)), '默认键串形状全部合法')
assert(
  APP_SHORTCUTS.every((item) => normalizeKeys(item.defaultKeys) === item.defaultKeys),
  '默认键串都是归一化形'
)
assert(new Set(defaultKeysList).size === defaultKeysList.length, '默认键串互不重复')
assert(
  JSON.stringify(viewDefs.map((item) => item.view).sort()) ===
    JSON.stringify(['all', 'calendar', 'completed', 'matrix', 'stats', 'today', 'trash', 'upcoming']),
  '八个视图各有一条导航快捷键'
)
assert(
  viewDefs.length === 8 && viewDefs.every((item) => parseKeys(item.defaultKeys).length >= 2),
  '视图导航默认都带修饰键'
)
assert(!defaultKeysList.includes('Ctrl+Alt+P'), '应用内默认不与全局热键默认组合相同')

console.log('\n' + (fail === 0 ? '纯函数真值表全部成立 ✓' : fail + ' 项失败 ✗'))
process.exit(fail === 0 ? 0 : 1)