// 启动页入口：把字体、全局令牌样式与品牌标位图带进 splash.html，负责状态
// 文案（走 i18n 字典）与版本号，并在样式、字体就绪后放行页面。
// 放行信号 __SPLASH_READY 是主进程显示窗口的唯一依据：模块没跑完（dev 下
// 样式迟到/模块加载失败）时页面保持不可见，主进程也不会亮出空窗或裸 HTML。
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-sc'
import '@fontsource-variable/manrope'
import '@fontsource-variable/geist-mono'
import './styles/globals.css'
import { THEME_META, isAppTheme } from '@shared/themes'
import { translate, type Locale } from '@shared/i18n'
import markDark from './assets/polaris-mark-dark.png'
import markLight from './assets/polaris-mark-light.png'

declare global {
  interface Window {
    __SPLASH_READY?: boolean
  }
}

const root = document.documentElement
const locale: Locale = root.lang === 'en' ? 'en' : 'zh-CN'

// 品牌标：与标题栏/关于页同一份透明晶体星位图，按 splash 的 data-theme 选明暗版。
const theme = root.dataset.theme
const dark = isAppTheme(theme) && THEME_META[theme].family === 'dark'
const mark = document.getElementById('splash-mark-img')
if (mark instanceof HTMLImageElement) {
  mark.src = dark ? markDark : markLight
}

// 状态文案与诗句语言同一套判定（head 引导脚本已把 query 落到 <html lang>）。
const status = document.querySelector('.splash-status span')
if (status) status.textContent = translate(locale, 'splash.starting')

// 版本号由主进程 app.getVersion() 经 query 注入；缺席时留空，
// 与设置面板 useAppVersion 的失败态一致，渲染层不硬编码版本。
const version = new URLSearchParams(window.location.search).get('v')
if (version) {
  const versionEl = document.getElementById('splash-version')
  if (versionEl) versionEl.textContent = `v${version}`
}

// 就绪放行：模块执行到此说明 globals.css 已注入；再等字体（最多 800ms，
// 避免首帧用回退字体再跳字）和两帧绘制，然后显示页面并通知主进程。
const fontsSettled = Promise.race([
  document.fonts.ready,
  new Promise((resolve) => setTimeout(resolve, 800))
])
void fontsSettled.then(() => {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      root.style.visibility = 'visible'
      window.__SPLASH_READY = true
    })
  })
})