/**
 * 任务详情切换守卫：详情里的标题/备注带 500ms 防抖，点左侧另一条任务时
 * 不能先切走再异步保存——保存失败时组件已卸载，草稿和「重试」都没了。
 *
 * TaskDetailBody 挂载时注册 flushAll，卸载时注销；store 的 selectTask 在
 * 真正切换前 await 它。返回 false 表示写库失败，本次切换取消，详情留在
 * 当前任务上，头部现有的「保存失败 / 重试」继续可用。
 */
let guard: (() => Promise<boolean>) | null = null

export function setTaskSelectGuard(next: (() => Promise<boolean>) | null): void {
  guard = next
}

export async function runTaskSelectGuard(): Promise<boolean> {
  if (!guard) return true
  try {
    return await guard()
  } catch {
    // 守卫自身异常也不能把选择卡死；flushAll 内部已把写失败转成 false。
    return false
  }
}