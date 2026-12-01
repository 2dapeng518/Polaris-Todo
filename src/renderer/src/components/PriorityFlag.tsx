import { Flag } from './Icon'

// 优先级枚举 0–3（无 / 低 / 中 / 高）。全应用唯一的顺序来源：快速添加弹层、
// 详情字段行与四象限筛选都从这里取，杜绝「高→无」和「无→高」两套方向并存。
export const PRIORITIES = [0, 1, 2, 3] as const

type PriorityFlagProps = {
  /** 0–3，越界按 0（无）处理 */
  priority: number
  size?: number
  className?: string
}

// 优先级旗标：全应用唯一实现。四档统一实心旗，只靠颜色分级——无灰 /
// 低蓝 / 中黄 / 高红。色值全部来自主题 token（--priority-*），与详情色点、
// 日历圆点、四象限 tint 同源，切换主题时整组一起走。
export function PriorityFlag({ priority, size = 16, className }: PriorityFlagProps) {
  const level = priority >= 1 && priority <= 3 ? priority : 0
  return (
    <Flag
      size={size}
      aria-hidden="true"
      className={className ? `priority-flag ${className}` : 'priority-flag'}
      data-priority={level}
      fill="currentColor"
    />
  )
}