import { themeDesc } from '@shared/i18n'
import { useThemeStore } from '../../stores/useThemeStore'
import { useLocale, useT } from '../../stores/useLocaleStore'
import { LanguageSelect } from '../LanguageSelect'
import { ThemePicker } from '../ThemePicker'
import { SettingsRow } from './SettingsRow'

// 「外观」：六套主题 + 界面语言。主题不再是塞在半幅横条里的六枚色样——独立
// 窗口里放得下「色样 + 名字」的六张小卡，名字不必只活在 title 里；气质描述
// 仍进 title。data-theme-option / aria-pressed / .theme-option 类名沿用。
export function AppearanceSection() {
  const t = useT()
  const locale = useLocale()
  const theme = useThemeStore((state) => state.theme)

  return (
    <>
      <section className="settings-card">
        <div className="settings-card-label" id="settings-theme-label">
          {t('settings.theme')}
        </div>
        <div className="settings-row-desc" title={t('settings.themeDesc')}>
          {t('settings.themeDesc')}
        </div>
        <ThemePicker className="settings-theme-grid" labelledBy="settings-theme-label" />
        <div className="settings-theme-desc-line">{themeDesc(locale, theme)}</div>
      </section>

      <section className="settings-card">
        <SettingsRow title={t('settings.language')} desc={t('settings.languageDesc')}>
          <span className="settings-language-wrap" title={t('settings.languageDesc')}>
            <LanguageSelect />
          </span>
        </SettingsRow>
      </section>
    </>
  )
}
