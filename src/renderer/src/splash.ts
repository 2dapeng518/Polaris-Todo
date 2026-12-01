// 启动页入口：把字体、全局令牌样式与品牌标位图带进 splash.html。
// 主题与版本号由页面内联脚本在首帧前从 query 读取（见 splash.html），
// 这里不跑 React，也没有 IPC——启动页是纯静态品牌面，样式全部复用
// globals.css 的令牌与现成类（.aurora / .noise / splash-*）。
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-sc'
import '@fontsource-variable/manrope'
import '@fontsource-variable/geist-mono'
import './styles/globals.css'
import { THEME_META, isAppTheme } from '@shared/themes'
import markDark from './assets/polaris-mark-dark.png'
import markLight from './assets/polaris-mark-light.png'

// 品牌标：与标题栏/关于页同一份透明晶体星位图，按 splash 的 data-theme 选明暗版。
const theme = document.documentElement.dataset.theme
const dark = isAppTheme(theme) && THEME_META[theme].family === 'dark'
const mark = document.getElementById('splash-mark-img')
if (mark instanceof HTMLImageElement) {
  mark.src = dark ? markDark : markLight
}