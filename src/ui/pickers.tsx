import { useOffice, useTexts } from '../client';
import { THEMES, type Theme } from '../client/themes';
import { LANGUAGES, type Language } from '../core/language';
import { commonTexts } from '../i18n/texts';
import controls from './controls.module.css';
import { Icon } from './Icon';
import { uiTexts } from './texts';

/** Every language is written in itself, for whoever cannot read the current one. */
const LANGUAGE_NAMES: Record<Language, string> = { tr: 'Türkçe', en: 'English' };

export function ThemePicker({ className = '' }: { className?: string }) {
  const t = useTexts(uiTexts);
  const common = useTexts(commonTexts);
  const theme = useOffice((state) => state.settings.theme);
  const change = useOffice((state) => state.change);
  return (
    <span className={`${controls.picker} ${className}`}>
      <Icon name="theme" />
      <select
        aria-label={t('theme.label')}
        title={t('theme.label')}
        value={theme}
        onChange={(event) => change({ theme: event.target.value as Theme })}
      >
        {THEMES.map((id) => (
          <option key={id} value={id}>
            {common(`theme.${id}`)}
          </option>
        ))}
      </select>
      <Icon name="open" />
    </span>
  );
}

export function LanguagePicker({ className = '' }: { className?: string }) {
  const t = useTexts(uiTexts);
  const language = useOffice((state) => state.settings.language);
  const change = useOffice((state) => state.change);
  return (
    <span className={`${controls.picker} ${className}`}>
      <Icon name="language" />
      <select
        aria-label={t('language.label')}
        title={t('language.label')}
        value={language}
        onChange={(event) => change({ language: event.target.value as Language })}
      >
        {LANGUAGES.map((id) => (
          <option key={id} value={id} lang={id}>
            {LANGUAGE_NAMES[id]}
          </option>
        ))}
      </select>
      <Icon name="open" />
    </span>
  );
}
