/** ZIP 条目路径门禁（纯函数，verify-pure 覆盖）：
 *  拒绝绝对路径、盘符、反斜杠与任何 `.`/`..` 空段。只用于判断，不做解压。 */
export function isUnsafeArchivePath(name: string): boolean {
  if (
    !name ||
    name.includes('\\') ||
    name.startsWith('/') ||
    /^[A-Za-z]:/.test(name) ||
    /[\u0000-\u001f]/.test(name)
  ) {
    return true
  }
  const parts = name.split('/')
  return parts.some((part) => !part || part === '.' || part === '..')
}