// 备份策略的纯函数：自动备份的「空库不写」判定与一键清理的删除计划。
// 主进程照此执行，verify:pure 用字面量真值表钉死；渲染层用同一个
// planBackupCleanup 预告「会删几份」，保证预告与实际执行一致。

/** 自动备份是否应当跳过：库里没有任何任务与项目、且磁盘上已有旧备份时跳过。
 *  空备份没有恢复价值，却会按保留份数把好备份一份份挤掉——典型场景是数据库
 *  损坏后从空库启动。全新库（还没有任何旧备份）照常写，行为与从前一致；
 *  手动「立即备份」不走这条判定，用户点了就照写。 */
export function shouldSkipAutoBackup(input: {
  taskCount: number
  projectCount: number
  existingBackups: number
}): boolean {
  return input.taskCount === 0 && input.projectCount === 0 && input.existingBackups > 0
}

/** 一键清理的落点：删到用量不超过配额的这个比例为止（与用量条转黄的阈值一致）。 */
export const BACKUP_CLEANUP_TARGET_RATIO = 0.8

/** 一键清理计划：从最旧的一份开始删，直到用量降到配额的 targetRatio 以内。
 *  文件名即时间戳，字典序就是时间序；无论配额多小，最新的一份永远保留。
 *  items 可以是任意顺序，返回按从旧到新排列的文件名；没有可删的就返回空数组。 */
export function planBackupCleanup(
  items: Array<{ name: string; sizeBytes: number }>,
  quotaBytes: number,
  targetRatio: number = BACKUP_CLEANUP_TARGET_RATIO
): string[] {
  if (quotaBytes <= 0 || items.length <= 1) return []
  const sorted = [...items].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  let usage = items.reduce((sum, item) => sum + item.sizeBytes, 0)
  const target = quotaBytes * targetRatio
  const plan: string[] = []
  while (usage > target && sorted.length - plan.length > 1) {
    const oldest = sorted[plan.length]
    plan.push(oldest.name)
    usage -= oldest.sizeBytes
  }
  return plan
}
