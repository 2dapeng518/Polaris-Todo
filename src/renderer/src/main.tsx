import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-sc'
import '@fontsource-variable/manrope'
import '@fontsource-variable/geist-mono'
import App from './App'
import { ReminderView } from './components/ReminderView'
import { SettingsWindow } from './components/settings/SettingsWindow'
import { WidgetView } from './components/widget/WidgetView'
import './styles/globals.css'

// 四个渲染入口共用这一份页面：主应用 / 提醒窗（#/reminder/<id>）/
// 设置窗口（#/settings/<分类>）/ 桌面小组件（#/widget）。
// 没有路由库，按 hash 分流。小组件是透明窗：给 <html> 打标，CSS 据此
// 把 body 的背景清掉，否则整扇窗口会被 --bg 涂成不透明。
const reminderMatch = window.location.hash.match(/^#\/?reminder\/(.+)$/)
const reminderTaskId = reminderMatch ? decodeURIComponent(reminderMatch[1]) : null
const isSettings = /^#\/?settings(\/|$)/.test(window.location.hash)
const isWidget = /^#\/?widget(\/|$)/.test(window.location.hash)
if (isWidget) document.documentElement.dataset.window = 'widget'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    {reminderTaskId ? (
      <ReminderView taskId={reminderTaskId} />
    ) : isWidget ? (
      <WidgetView />
    ) : isSettings ? (
      <SettingsWindow />
    ) : (
      <App />
    )}
  </React.StrictMode>
)
