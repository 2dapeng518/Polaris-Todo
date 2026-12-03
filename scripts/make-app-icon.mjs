// 从品牌资产派生全部打包图标：
//   build/brand/polaris-logo-light.png（星标 + POLARIS + 北极星，透明）
//   build/brand/polaris-mark-light.png（纯星标，透明）
// 底板复刻旧 icon.png 的浅色釉面（近白竖向渐变 + 四处柔光 + 细描边），
// 保证程序图标与上一代观感连续。≥128px 用完整字标（品牌名可读），
// ≤64px 与托盘用纯星标（字标在 48px 以下会糊成灰线）。
// 纯 Node：自带 PNG 解码/编码与面积平均缩放（预乘 alpha），不依赖图像库。
import { deflateSync, inflateSync } from 'node:zlib'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const CANVAS = 1024
const LOGO_SOURCE = 'build/brand/polaris-logo-light.png'
const MARK_SOURCE = 'build/brand/polaris-mark-light.png'

// ---- PNG 解码（只支持本仓库品牌资产：8 bit RGBA、非交错）----
function paethPredictor(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

function decodePng(buffer) {
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('not a PNG')
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = -1
  let interlace = -1
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
      interlace = data[12]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    throw new Error(`unsupported PNG (depth ${bitDepth}, color ${colorType}, interlace ${interlace})`)
  }

  const raw = inflateSync(Buffer.concat(idat))
  const bpp = 4
  const stride = width * bpp
  const pixels = Buffer.alloc(width * height * bpp)
  let previous = Buffer.alloc(stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)))
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? line[x - bpp] : 0
      const up = previous[x]
      const upLeft = x >= bpp ? previous[x - bpp] : 0
      if (filter === 1) line[x] = (line[x] + left) & 0xff
      else if (filter === 2) line[x] = (line[x] + up) & 0xff
      else if (filter === 3) line[x] = (line[x] + ((left + up) >> 1)) & 0xff
      else if (filter === 4) line[x] = (line[x] + paethPredictor(left, up, upLeft)) & 0xff
      else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`)
    }
    line.copy(pixels, y * stride)
    previous = line
  }
  return { width, height, pixels }
}

// ---- 面积平均缩放（预乘 alpha）----
function scaleRgba(source, targetWidth, targetHeight) {
  const { width: sourceWidth, height: sourceHeight, pixels } = source
  if (targetWidth === sourceWidth && targetHeight === sourceHeight) {
    return Buffer.from(pixels)
  }
  const output = Buffer.alloc(targetWidth * targetHeight * 4)
  const scaleX = sourceWidth / targetWidth
  const scaleY = sourceHeight / targetHeight
  for (let y = 0; y < targetHeight; y++) {
    const y0 = y * scaleY
    const y1 = (y + 1) * scaleY
    for (let x = 0; x < targetWidth; x++) {
      const x0 = x * scaleX
      const x1 = (x + 1) * scaleX
      let red = 0
      let green = 0
      let blue = 0
      let alpha = 0
      let weightSum = 0
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0)
        if (wy <= 0) continue
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const wx = Math.min(sx + 1, x1) - Math.max(sx, x0)
          if (wx <= 0) continue
          const weight = wx * wy
          const index = (sy * sourceWidth + sx) * 4
          const coverage = pixels[index + 3] / 255
          red += pixels[index] * coverage * weight
          green += pixels[index + 1] * coverage * weight
          blue += pixels[index + 2] * coverage * weight
          alpha += coverage * weight
          weightSum += weight
        }
      }
      if (alpha <= 0) continue
      const target = (y * targetWidth + x) * 4
      output[target] = Math.round(red / alpha)
      output[target + 1] = Math.round(green / alpha)
      output[target + 2] = Math.round(blue / alpha)
      output[target + 3] = Math.round((alpha / weightSum) * 255)
    }
  }
  return output
}

// ---- PNG 编码（8 bit RGBA，filter 0）----
const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const name = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, checksum])
}

function encodePng(pixels, size) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6
  const stride = size * 4
  const scanlines = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    pixels.copy(scanlines, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(scanlines, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

// ---- 浅色釉面底板：逐像素复刻上一代 build/icon.png 的底色 ----
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const lerp = (a, b, t) => a + (b - a) * t
const mix = (a, b, t) => a.map((channel, i) => lerp(channel, b[i], clamp(t)))

function superellipseValue(x, y, left, top, right, bottom) {
  const nx = Math.abs((x - (left + right) / 2) / ((right - left) / 2))
  const ny = Math.abs((y - (top + bottom) / 2) / ((bottom - top) / 2))
  return nx ** 4 + ny ** 4
}

function plateColorAt(x, y) {
  if (superellipseValue(x, y, 24, 24, 1000, 1000) > 1) return [0, 0, 0, 0]

  const vertical = clamp((y - 24) / 976)
  let color = mix([255, 255, 255], [242, 245, 251], vertical)
  const aura = Math.exp(-(((x - 474) / 450) ** 2 + ((y - 488) / 500) ** 2) * 1.3)
  color = mix(color, [231, 235, 252], aura * 0.18)
  const blush = Math.exp(-(((x - 292) / 360) ** 2 + ((y - 294) / 360) ** 2) * 1.5)
  color = mix(color, [255, 222, 228], blush * 0.13)
  const blueGlow = Math.exp(-(((x - 790) / 390) ** 2 + ((y - 764) / 400) ** 2) * 1.5)
  color = mix(color, [215, 231, 252], blueGlow * 0.16)
  const sheen = Math.exp(-(((x - 380) / 490) ** 2 + ((y - 90) / 220) ** 2) * 1.3)
  color = mix(color, [255, 255, 255], sheen * 0.16)

  const rim = Math.abs(superellipseValue(x, y, 38, 38, 986, 986) - 1) * 488
  if (rim < 2) color = mix(color, [162, 175, 195], 0.22)
  return [...color, 255]
}

function renderPlate(size, samples = 2) {
  const rgba = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let red = 0
      let green = 0
      let blue = 0
      let coverage = 0
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = ((px + (sx + 0.5) / samples) * CANVAS) / size
          const y = ((py + (sy + 0.5) / samples) * CANVAS) / size
          const [r, g, b, a] = plateColorAt(x, y)
          red += (r * a) / 255
          green += (g * a) / 255
          blue += (b * a) / 255
          coverage += a / 255
        }
      }
      if (!coverage) continue
      const offset = (py * size + px) * 4
      rgba[offset] = Math.round(red / coverage)
      rgba[offset + 1] = Math.round(green / coverage)
      rgba[offset + 2] = Math.round(blue / coverage)
      rgba[offset + 3] = Math.round((coverage * 255) / (samples * samples))
    }
  }
  return { width: size, height: size, pixels: rgba }
}

// ---- 合成工具 ----
function trimAlpha(source) {
  const { width, height, pixels } = source
  let left = width
  let top = height
  let right = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] > 8) {
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
  }
  if (right < 0) throw new Error('empty brand image')
  const trimmedWidth = right - left + 1
  const trimmedHeight = bottom - top + 1
  const pixelsOut = Buffer.alloc(trimmedWidth * trimmedHeight * 4)
  for (let y = 0; y < trimmedHeight; y++) {
    source.pixels.copy(
      pixelsOut,
      y * trimmedWidth * 4,
      ((top + y) * width + left) * 4,
      ((top + y) * width + left + trimmedWidth) * 4
    )
  }
  return { width: trimmedWidth, height: trimmedHeight, pixels: pixelsOut }
}

function fitInside(source, maxWidth, maxHeight) {
  const scale = Math.min(maxWidth / source.width, maxHeight / source.height)
  const width = Math.round(source.width * scale)
  const height = Math.round(source.height * scale)
  return { width, height, pixels: scaleRgba(source, width, height) }
}

function compositeOver(base, overlay, centerX, centerY) {
  const out = Buffer.from(base.pixels)
  const originX = Math.round(centerX - overlay.width / 2)
  const originY = Math.round(centerY - overlay.height / 2)
  for (let y = 0; y < overlay.height; y++) {
    const targetY = originY + y
    if (targetY < 0 || targetY >= base.height) continue
    for (let x = 0; x < overlay.width; x++) {
      const targetX = originX + x
      if (targetX < 0 || targetX >= base.width) continue
      const source = (y * overlay.width + x) * 4
      const cover = overlay.pixels[source + 3] / 255
      if (cover <= 0) continue
      const target = (targetY * base.width + targetX) * 4
      const under = out[target + 3] / 255
      const alpha = cover + under * (1 - cover)
      if (alpha <= 0) continue
      for (let channel = 0; channel < 3; channel++) {
        out[target + channel] = Math.round(
          (overlay.pixels[source + channel] * cover + out[target + channel] * under * (1 - cover)) / alpha
        )
      }
      out[target + 3] = Math.round(alpha * 255)
    }
  }
  return { width: base.width, height: base.height, pixels: out }
}

// ---- 两块 1024 母版 ----
const plate = renderPlate(CANVAS)
const logo = fitInside(trimAlpha(decodePng(readFileSync(LOGO_SOURCE))), 760, 820)
const mark = fitInside(trimAlpha(decodePng(readFileSync(MARK_SOURCE))), 700, 700)

const brandMaster = compositeOver(plate, logo, CANVAS / 2, CANVAS / 2)
const markMaster = compositeOver(plate, mark, CANVAS / 2, CANVAS / 2)

// 小图标与托盘用纯星标：字标在 48px 以下不可读，星形才认得出。
const masterFor = (size) => (size >= 128 ? brandMaster : markMaster)

const iconSizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
const iconPngs = new Map(
  iconSizes.map((size) => [size, encodePng(scaleRgba(masterFor(size), size, size), size)])
)

writeFileSync('build/icon.png', iconPngs.get(1024))

// 系统通知 / 托盘气泡图标：Windows 会把通知里的图标放大到 48px，
// 32px 的托盘图放大后必然发糊。这里单独输出一张 256px 的纯星标底板，
// 打包时经 extraResources 放到 resources/notification-icon.png。
writeFileSync('build/notification-icon.png', encodePng(scaleRgba(markMaster, 256, 256), 256))

const icoSizes = [16, 24, 32, 48, 64, 128, 256]
const icoImages = icoSizes.map((size) => iconPngs.get(size))
const icoDirectory = Buffer.alloc(6 + icoSizes.length * 16)
icoDirectory.writeUInt16LE(0, 0)
icoDirectory.writeUInt16LE(1, 2)
icoDirectory.writeUInt16LE(icoSizes.length, 4)
let icoOffset = icoDirectory.length
for (let i = 0; i < icoSizes.length; i++) {
  const entry = 6 + i * 16
  const size = icoSizes[i]
  icoDirectory[entry] = size === 256 ? 0 : size
  icoDirectory[entry + 1] = size === 256 ? 0 : size
  icoDirectory.writeUInt16LE(1, entry + 4)
  icoDirectory.writeUInt16LE(32, entry + 6)
  icoDirectory.writeUInt32LE(icoImages[i].length, entry + 8)
  icoDirectory.writeUInt32LE(icoOffset, entry + 12)
  icoOffset += icoImages[i].length
}
writeFileSync('build/icon.ico', Buffer.concat([icoDirectory, ...icoImages]))

const iconsetDir = 'build/Polaris.iconset'
mkdirSync(iconsetDir, { recursive: true })
const iconsetEntries = [
  [16, 'icon_16x16.png'], [32, 'icon_16x16@2x.png'],
  [32, 'icon_32x32.png'], [64, 'icon_32x32@2x.png'],
  [128, 'icon_128x128.png'], [256, 'icon_128x128@2x.png'],
  [256, 'icon_256x256.png'], [512, 'icon_256x256@2x.png'],
  [512, 'icon_512x512.png'], [1024, 'icon_512x512@2x.png']
]
for (const [size, name] of iconsetEntries) writeFileSync(`${iconsetDir}/${name}`, iconPngs.get(size))

const icnsTypes = [[16, 'icp4'], [32, 'icp5'], [64, 'icp6'], [128, 'ic07'], [256, 'ic08'], [512, 'ic09'], [1024, 'ic10']]
const chunks = icnsTypes.map(([size, type]) => {
  const payload = iconPngs.get(size)
  const header = Buffer.alloc(8)
  header.write(type, 0, 4, 'ascii')
  header.writeUInt32BE(payload.length + 8, 4)
  return Buffer.concat([header, payload])
})
const icns = Buffer.alloc(8)
icns.write('icns', 0, 4, 'ascii')
icns.writeUInt32BE(8 + chunks.reduce((total, chunk) => total + chunk.length, 0), 4)
writeFileSync('build/icon.icns', Buffer.concat([icns, ...chunks]))

const trayDataUrl = `data:image/png;base64,${iconPngs.get(32).toString('base64')}`
writeFileSync('src/main/tray-icon.ts', `// Generated by scripts/make-app-icon.mjs\nexport const TRAY_ICON_DATA_URL =\n  '${trayDataUrl}'\n`)
console.log(`Wrote icon.png (1024, 带字标), notification-icon.png (256, 纯星标), icon.ico, icon.icns, iconset and tray data from ${LOGO_SOURCE} / ${MARK_SOURCE}`)