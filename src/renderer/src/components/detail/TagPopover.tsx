import { useCallback, useState } from 'react'
import type { Task } from '@shared/types'
import { Check, Plus } from '../Icon'
import { useTaskStore } from '../../stores/useTaskStore'
import { useT } from '../../stores/useLocaleStore'
import type { TaskPatch } from './types'

type TagPopoverProps = {
  task: Task
  persist: (patch: TaskPatch) => Promise<boolean>
}

// 首帧预估高度：标题 + 三行 chip + 新建输入行。
export const TAGS_ESTIMATED_HEIGHT = 200

// 标签弹层：全部标签做成可切换的 chip（已贴的高亮），底部一行新建输入。
// 每次编辑提交完整集合（替换式）；草稿状态随详情面板（按 task.id 作 key）
// 重挂载而重建。
export function TagPopover({ task, persist }: TagPopoverProps) {
  const t = useT()
  const allTags = useTaskStore((state) => state.tags)
  const createTag = useTaskStore((state) => state.createTag)
  const [tagDraft, setTagDraft] = useState('')

  // 从 store 现读任务，避免连续操作时用上一帧的 task.tags 把刚移除的标签
  // 又写回去。
  const applyTagIds = useCallback(
    (mutate: (ids: string[]) => string[]) => {
      const latest = useTaskStore.getState().tasks.find((item) => item.id === task.id)
      const ids = (latest?.tags ?? task.tags).map((tag) => tag.id)
      void persist({ tagIds: mutate(ids) })
    },
    [persist, task.id, task.tags]
  )

  const commitTagDraft = useCallback(async () => {
    const name = tagDraft.trim()
    if (!name) return
    setTagDraft('')
    try {
      const tag = await createTag(name)
      const latest = useTaskStore.getState().tasks.find((item) => item.id === task.id)
      const ids = (latest?.tags ?? task.tags).map((item) => item.id)
      if (!ids.includes(tag.id)) void persist({ tagIds: [...ids, tag.id] })
    } catch (error) {
      // store 已写 storageError toast；把文字还回输入框，方便重试。
      console.error('Failed to create tag:', error)
      setTagDraft(name)
    }
  }, [createTag, persist, tagDraft, task.id, task.tags])

  const attachedIds = new Set(task.tags.map((tag) => tag.id))

  return (
    <>
      <div className="detail-popover-title">{t('detail.tags')}</div>
      {allTags.length > 0 && (
        <div className="detail-chips detail-tag-options" role="group" aria-label={t('detail.tags')}>
          {allTags.map((tag) => {
            const attached = attachedIds.has(tag.id)
            return (
              <button
                key={tag.id}
                type="button"
                className={`detail-chip ${attached ? 'active' : ''}`}
                data-detail-tag-option={tag.name}
                aria-pressed={attached}
                onClick={() =>
                  applyTagIds((ids) =>
                    attached ? ids.filter((id) => id !== tag.id) : [...ids, tag.id]
                  )
                }
              >
                {attached && <Check size={12} strokeWidth={2} aria-hidden="true" />}
                {tag.name}
              </button>
            )
          })}
        </div>
      )}
      <div className="detail-tag-add-row">
        <input
          className="detail-tag-input"
          data-popover-focus="true"
          value={tagDraft}
          maxLength={40}
          placeholder={t('detail.tagPlaceholder')}
          aria-label={t('detail.tagLabel')}
          onChange={(event) => setTagDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              void commitTagDraft()
            } else if (event.key === 'Escape' && tagDraft) {
              // 只有草稿非空时才拦 Esc；空草稿的 Esc 仍是收起弹层。
              event.stopPropagation()
              setTagDraft('')
            }
          }}
        />
        {/* 行尾 + 与子任务的添加行同一语言：回车之外也给一个可点的提交。 */}
        <button
          type="button"
          className="detail-tag-add-submit"
          aria-label={t('detail.tagAdd')}
          disabled={!tagDraft.trim()}
          onClick={() => void commitTagDraft()}
        >
          <Plus size={12} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}
