// 任务详情里的附件区：图片缩略图网格 + 非图片文件行。添加入口有三种：
// 「添加附件」按钮（原生多选）、拖放、粘贴；后两种由 TaskDetail 的详情面板
// 统一监听后通过 ref 调 addFiles（拖到标题区也能加）。
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react'
import { FileText, Paperclip, X } from '../Icon'
import type { Attachment, AttachmentAddResult, AttachmentRejection } from '@shared/types'
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_TASK,
  formatFileSize,
  isPreviewableImage
} from '@shared/attachments'
import { useT } from '../../stores/useLocaleStore'
import { useTaskStore } from '../../stores/useTaskStore'
import { useFocusTrap } from '../../lib/useFocusTrap'
import type { Translate } from '@shared/i18n'

export type AttachmentSectionHandle = {
  /** 拖放/粘贴入口：TaskDetail 的详情面板拿到 File[] 后调这里。 */
  addFiles: (files: File[]) => void
  /** 正文工具栏的纸夹入口：打开原生多选。 */
  pick: () => void
}

type Props = {
  taskId: string
  handleRef: RefObject<AttachmentSectionHandle | null>
  /** 收起时不渲染分区（高度让给正文）；出错时照常展开，错误不能被藏起来。 */
  collapsed?: boolean
  id?: string
}

/** 拒绝原因 → 一句中文/英文文案。只显示首条，其余并成「另有 N 个」。 */
function rejectionText(item: AttachmentRejection, t: Translate): string {
  switch (item.reason) {
    case 'too-large':
      return t('detail.attachmentRejectTooLarge', {
        name: item.fileName,
        limit: formatFileSize(ATTACHMENT_MAX_BYTES)
      })
    case 'limit':
      return t('detail.attachmentRejectLimit', {
        name: item.fileName,
        max: ATTACHMENT_MAX_PER_TASK
      })
    case 'empty':
      return t('detail.attachmentRejectEmpty', { name: item.fileName })
    case 'read-failed':
      return t('detail.attachmentRejectRead', { name: item.fileName })
    case 'write-failed':
      return t('detail.attachmentRejectWrite', { name: item.fileName })
  }
}

function describeRejections(rejected: AttachmentRejection[], t: Translate): string {
  const first = rejectionText(rejected[0], t)
  if (rejected.length === 1) return first
  return `${first} · ${t('detail.attachmentRejectedMore', { count: rejected.length - 1 })}`
}

export function AttachmentSection({ taskId, handleRef, collapsed = false, id }: Props) {
  const t = useT()
  const setAttachmentCount = useTaskStore((state) => state.setAttachmentCount)
  const [items, setItems] = useState<Attachment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<Attachment | null>(null)
  // 只有「本 taskId 的列表确实读到/变更过」才回写任务行计数；切任务时旧列表
  // 不能把上一笔数量写到新任务上。
  const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null)
  const previewTrigger = useRef<HTMLElement | null>(null)
  // 灯箱是 aria-modal 模态：Tab 必须留在灯箱里（关闭按钮），否则键盘用户
  // 会 Tab 到遮罩后面的详情字段。关闭时陷阱的 cleanup 负责把焦点还给
  // 缩略图；closePreview 里的 rAF 是点击遮罩这条路径的显式兜底。
  const lightboxRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(lightboxRef, Boolean(preview))

  useEffect(() => {
    let cancelled = false
    setItems([])
    setError(null)
    setLoadedTaskId(null)
    void window.polaris.attachments
      .list(taskId)
      .then((list) => {
        if (!cancelled) {
          setItems(list)
          setLoadedTaskId(taskId)
        }
      })
      .catch(() => {
        if (!cancelled) setError(t('detail.attachmentLoadFailed'))
      })
    return () => {
      cancelled = true
    }
  }, [taskId, t])

  // 附件增删后同步任务行的派生计数；下一次全量 load 会以 DB 为准覆盖。
  useEffect(() => {
    if (loadedTaskId === taskId) setAttachmentCount(taskId, items.length)
  }, [items.length, loadedTaskId, taskId, setAttachmentCount])

  const applyResult = useCallback(
    (result: AttachmentAddResult) => {
      if (result.added.length > 0) {
        setItems((current) => [...current, ...result.added])
      }
      if (result.rejected.length > 0) {
        setError(describeRejections(result.rejected, t))
      }
    },
    [t]
  )

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return
      setBusy(true)
      setError(null)
      try {
        // 本地文件优先走路径通道（copyFileSync 不占内存）；只要有一个虚拟文件
        // （拖自浏览器等拿不到路径），整批退化到字节通道，保证顺序与结果一致。
        const paths = files.map((file) => window.polaris.attachments.pathForFile(file))
        if (paths.every((path) => path.length > 0)) {
          applyResult(await window.polaris.attachments.addPaths(taskId, paths))
          return
        }
        const results: AttachmentAddResult[] = []
        for (const file of files) {
          const path = window.polaris.attachments.pathForFile(file)
          if (path) {
            results.push(await window.polaris.attachments.addPaths(taskId, [path]))
            continue
          }
          const data = await file.arrayBuffer()
          results.push(
            await window.polaris.attachments.addData({
              taskId,
              fileName: file.name || 'file',
              mimeType: file.type || '',
              data
            })
          )
        }
        applyResult({
          added: results.flatMap((result) => result.added),
          rejected: results.flatMap((result) => result.rejected)
        })
      } catch {
        setError(t('detail.attachmentAddFailed'))
      } finally {
        setBusy(false)
      }
    },
    [applyResult, taskId, t]
  )

  const pick = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      applyResult(await window.polaris.attachments.pick(taskId))
    } catch {
      setError(t('detail.attachmentAddFailed'))
    } finally {
      setBusy(false)
    }
  }, [applyResult, taskId, t])

  useImperativeHandle(
    handleRef,
    () => ({ addFiles: (files) => void addFiles(files), pick: () => void pick() }),
    [addFiles, pick]
  )

  const remove = useCallback(
    async (item: Attachment) => {
      try {
        await window.polaris.attachments.remove(item.id)
        setItems((current) => current.filter((candidate) => candidate.id !== item.id))
        setPreview((current) => (current?.id === item.id ? null : current))
      } catch {
        setError(t('detail.attachmentRemoveFailed'))
      }
    },
    [t]
  )

  const openFile = useCallback(
    async (item: Attachment) => {
      try {
        const failure = await window.polaris.attachments.open(item.id)
        if (failure) setError(t('detail.attachmentOpenFailed'))
      } catch {
        setError(t('detail.attachmentOpenFailed'))
      }
    },
    [t]
  )

  const closePreview = useCallback(() => {
    setPreview(null)
    requestAnimationFrame(() => previewTrigger.current?.focus())
  }, [])

  // 灯箱 Esc：挂在 document 捕获阶段——真实按键路径里它先于详情面板挂在
// window 冒泡阶段的 Esc 收栏监听执行，stopPropagation 后不会连带收起详情。
  // 只接管「有预览」的时段。
  useEffect(() => {
    if (!preview) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closePreview()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [closePreview, preview])

  const atLimit = items.length >= ATTACHMENT_MAX_PER_TASK

  if (collapsed && !error) return null

  return (
    <div className="detail-attachments" data-attachment-section id={id}>
      <div className="detail-attachments-head">
        <span className="detail-group-label">{t('detail.attachments')}</span>
        <span className="detail-attachments-side">
          {items.length > 0 && (
            <span className="attachment-count" data-attachment-count>
              {t('detail.attachmentCount', {
                count: items.length,
                max: ATTACHMENT_MAX_PER_TASK
              })}
            </span>
          )}
          <button
            type="button"
            className="detail-attachment-add"
            data-attachment-add
            disabled={busy || atLimit}
            title={atLimit ? t('detail.attachmentLimitReached', { max: ATTACHMENT_MAX_PER_TASK }) : undefined}
            onClick={() => void pick()}
          >
            <Paperclip size={12} strokeWidth={1.9} aria-hidden="true" />
            {t('detail.attachmentAdd')}
          </button>
        </span>
      </div>

      {items.length === 0 && !error && (
        <p className="attachment-empty">{t('detail.attachmentEmpty')}</p>
      )}

      {items.length > 0 && (
        <div className="attachment-list" role="list" aria-label={t('detail.attachments')}>
          {items.map((item) =>
            isPreviewableImage(item.mimeType) ? (
              <div className="attachment-thumb" role="listitem" key={item.id}>
                <button
                  type="button"
                  className="attachment-thumb-open"
                  aria-label={t('detail.attachmentPreview', { name: item.fileName })}
                  title={item.fileName}
                  onClick={(event) => {
                    previewTrigger.current = event.currentTarget
                    setPreview(item)
                  }}
                >
                  <img
                    src={`${item.url}?thumb=1`}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                  />
                </button>
                <button
                  type="button"
                  className="attachment-remove"
                  aria-label={t('detail.attachmentRemove', { name: item.fileName })}
                  onClick={() => void remove(item)}
                >
                  <X size={11} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="attachment-file" role="listitem" key={item.id}>
                <button
                  type="button"
                  className="attachment-file-open"
                  aria-label={t('detail.attachmentOpen', { name: item.fileName })}
                  title={item.fileName}
                  onClick={() => void openFile(item)}
                >
                  <FileText size={16} strokeWidth={1.7} aria-hidden="true" />
                  <span className="attachment-file-name">{item.fileName}</span>
                  <span className="attachment-file-size">{formatFileSize(item.size)}</span>
                </button>
                <button
                  type="button"
                  className="attachment-remove attachment-remove-file"
                  aria-label={t('detail.attachmentRemove', { name: item.fileName })}
                  onClick={() => void remove(item)}
                >
                  <X size={12} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>
            )
          )}
        </div>
      )}

      {error && (
        <div className="attachment-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="attachment-error-close"
            aria-label={t('detail.close')}
            onClick={() => setError(null)}
          >
            <X size={11} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      )}

      {preview && (
        <div
          className="attachment-lightbox"
          ref={lightboxRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={t('detail.attachmentDialog')}
          onClick={(event) => {
            if (event.target === event.currentTarget) closePreview()
          }}
        >
          <button
            type="button"
            className="attachment-lightbox-close"
            aria-label={t('detail.attachmentClosePreview')}
            autoFocus
            onClick={closePreview}
          >
            <X size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <figure className="attachment-lightbox-figure">
            <img src={preview.url} alt={preview.fileName} draggable={false} />
            <figcaption>
              <span className="attachment-lightbox-name">{preview.fileName}</span>
              <span className="attachment-lightbox-size">{formatFileSize(preview.size)}</span>
            </figcaption>
          </figure>
        </div>
      )}
    </div>
  )
}