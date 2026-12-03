import { app, nativeImage, type NativeImage } from 'electron'
import { join } from 'node:path'

let cached: NativeImage | null = null

/**
 * 系统通知与托盘气泡专用的高分辨率图标（256px）。
 *
 * 托盘图标只有 32px，Windows 把通知里的图标放大到 48px 后会糊；这条路径
 * 不能复用 TRAY_ICON_DATA_URL。图标由 make:icon 从品牌星标生成，打包后经
 * extraResources 放到 resources/notification-icon.png，开发态直接读构建产物。
 * 文件缺失时返回 undefined，调用方退回系统默认图标，不能让一条通知崩掉。
 */
export function getNotificationIcon(): NativeImage | undefined {
  if (cached) return cached
  const path = app.isPackaged
    ? join(process.resourcesPath, 'notification-icon.png')
    : join(app.getAppPath(), 'build', 'notification-icon.png')
  const image = nativeImage.createFromPath(path)
  if (image.isEmpty()) return undefined
  cached = image
  return image
}