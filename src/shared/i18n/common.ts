// 通用文案：按钮、状态词、应用外壳。中文是母本，英文词典按同一键集合补齐。
export const common = {
  'common.cancel': '取消',
  'common.confirm': '确定',
  'common.done': '完成',
  'common.save': '保存',
  'common.add': '添加',
  'common.delete': '删除',
  'common.close': '关闭',
  'common.retry': '重试',
  'common.dismiss': '关闭提示',
  'common.search': '搜索',
  'common.settings': '设置',
  'common.about': '关于',
  'common.undo': '撤销',
  'common.today': '今天',
  'app.skip': '跳到主内容',
  'app.loading': '正在载入 Polaris…',
  'splash.starting': '正在启动…',
  // 首次安装欢迎页：只在新建库第一次启动时出现，选主题后进入。
  'welcome.title': '欢迎使用',
  'welcome.lede': '任务只保存在这台电脑上，不需要账号。',
  'welcome.samplesNote': '示例任务已经准备好，可随时删除。',
  'welcome.theme': '选择主题',
  'welcome.themeHint': '之后可在「设置 → 外观」里随时更换。',
  'welcome.skip': '跳过',
  'welcome.start': '开始使用',
  'welcome.restore': '换电脑或重装过？从备份恢复',
  'errors.save': '保存失败，改动未写入本地数据库',
  'errors.load': '读取本地数据失败',
  // DB 层守卫（createTask/updateTask）：抛出前按当前界面语言翻译。
  'errors.recurrenceNeedsDue': '重复任务需要截止时间'
}