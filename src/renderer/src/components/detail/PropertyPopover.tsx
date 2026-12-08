import type { ReactNode } from 'react'
import type { Task } from '@shared/types'
import { Bell, CalendarDays, Clock3, Flag, Folder, Repeat2, Tag } from '../Icon'
import { PRIORITIES } from '../PriorityFlag'
import { useTaskStore } from '../../stores/useTaskStore'
import { useT } from '../../stores/useLocaleStore'
import type { MessageKey } from '@shared/i18n'
import type { DetailPopoverProps, ScheduleKind } from './types'

// 首帧预估高度：useAnchoredPopover 在实测前用它决定朝上/朝下。
export const PROJECT_ESTIMATED_HEIGHT = 190
export const PRIORITY_ESTIMATED_HEIGHT = 110
export const ADD_ESTIMATED_HEIGHT = 250

// 「＋」菜单：按固定顺序列出还没填的属性（标签可以贴多个，所以常驻）。
// 点一项直接换成该属性的弹层，锚点仍是「＋」按钮。
const ADD_ITEMS: Array<{ kind: ScheduleKind; label: MessageKey; icon: ReactNode }> = [
  { kind: 'due', label: 'detail.popover.due', icon: <CalendarDays size={16} aria-hidden="true" /> },
  { kind: 'time', label: 'detail.popover.time', icon: <Clock3 size={16} aria-hidden="true" /> },
  { kind: 'reminder', label: 'detail.reminder', icon: <Bell size={16} aria-hidden="true" /> },
  { kind: 'repeat', label: 'detail.repeat', icon: <Repeat2 size={16} aria-hidden="true" /> },
  { kind: 'tags', label: 'detail.tags', icon: <Tag size={16} aria-hidden="true" /> },
  { kind: 'project', label: 'detail.project', icon: <Folder size={16} aria-hidden="true" /> },
  { kind: 'priority', label: 'detail.priority', icon: <Flag size={16} aria-hidden="true" /> }
]

export function AddPropertyPopover({
  kinds,
  onPick
}: {
  /** 还可以添加的属性，由详情面板按任务当前字段算好。 */
  kinds: ScheduleKind[]
  onPick: (kind: ScheduleKind) => void
}) {
  const t = useT()
  return (
    <div className="detail-prop-menu" role="menu" aria-label={t('detail.addProperty')}>
      {ADD_ITEMS.filter((item) => kinds.includes(item.kind)).map((item) => (
        <button
          key={item.kind}
          type="button"
          role="menuitem"
          className="detail-prop-menu-item"
          data-detail-prop-menu={item.kind}
          onClick={() => onPick(item.kind)}
        >
          {item.icon}
          {t(item.label)}
        </button>
      ))}
    </div>
  )
}

// 项目选择器：单选，选完即收（效果立刻反映在标题下的项目胶囊上）。
export function ProjectPopover({ task, onPatch, onClose }: DetailPopoverProps) {
  const t = useT()
  const projects = useTaskStore((state) => state.projects)
  return (
    <>
      <div className="detail-popover-title">{t('detail.project')}</div>
      <div className="detail-chips detail-project-chips" role="group" aria-label={t('detail.project')}>
        <button
          type="button"
          className={`detail-chip ${task.projectId ? '' : 'active'}`}
          aria-pressed={!task.projectId}
          onClick={() => {
            onPatch({ projectId: null })
            onClose()
          }}
        >
          {t('detail.noProject')}
        </button>
        {projects.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`detail-chip ${task.projectId === item.id ? 'active' : ''}`}
            aria-pressed={task.projectId === item.id}
            onClick={() => {
              onPatch({ projectId: item.id })
              onClose()
            }}
          >
            <span className="meta-dot" style={{ background: item.color }} aria-hidden="true" />
            {item.name}
          </button>
        ))}
      </div>
    </>
  )
}

// 优先级分段控件：与原内联字段同一套语言（中性底 + 6px 色点），选完即收。
export function PriorityPopover({ task, onPatch, onClose }: DetailPopoverProps) {
  const t = useT()
  return (
    <>
      <div className="detail-popover-title">{t('detail.priority')}</div>
      <div className="detail-priority" role="group" aria-label={t('detail.priority')}>
        {PRIORITIES.map((priority) => (
          <button
            key={priority}
            type="button"
            data-priority={priority}
            className={task.priority === priority ? 'active' : ''}
            aria-pressed={task.priority === priority}
            onClick={() => {
              onPatch({ priority })
              onClose()
            }}
          >
            {t(`detail.priorityOption.${priority}` as MessageKey)}
          </button>
        ))}
      </div>
    </>
  )
}
