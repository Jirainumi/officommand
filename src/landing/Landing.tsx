import { useLayoutEffect } from 'react';
import { useOffice, useTexts } from '../client';
import { VERSION } from '../core/version';
import controls from '../ui/controls.module.css';
import { Logo } from '../ui/Logo';
import { Notice } from '../ui/Notice';
import { LanguagePicker } from '../ui/pickers';
import { usePage } from '../ui/usePage';
import styles from './Landing.module.css';
import { Data, HowItWorks, Install, Questions, Roadmap, States } from './sections';
import { landingTexts } from './texts';
import { Tour } from './Tour';

const NAVIGATION = ['data', 'install', 'questions', 'roadmap'] as const;

export function Landing() {
  const t = useTexts(landingTexts);
  usePage(t('page.title'));
  useThemeOfOffice();
  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#content">
        {t('skip')}
      </a>
      <header className={styles.top}>
        <Brand />
        <nav aria-label={t('nav.label')}>
          {NAVIGATION.map((id) => (
            <a key={id} href={`#${id}`}>
              {t(`nav.${id}`)}
            </a>
          ))}
        </nav>
        <LanguagePicker className={styles.language} />
      </header>

      <main id="content" tabIndex={-1}>
        <Tour />
        <States />
        <HowItWorks />
        <Data />
        <Install />
        <Questions />
        <Roadmap />
      </main>

      <footer className={styles.footer}>
        <p className={styles.motto}>{t('footer.motto')}</p>
        <Brand />
        <p className={styles.ways}>
          <a className={controls.primary} href="/app/">
            {t('hero.open')}
          </a>
          <a className={controls.button} href="/app/?demo">
            {t('hero.demo')}
          </a>
        </p>
        <p>{t('footer.by')}</p>
        <p>{t('footer.license', { version: VERSION })}</p>
        <p>{t('footer.independent')}</p>
      </footer>
      <Notice />
    </div>
  );
}

/** The page is painted like the office that stands on it, down to the edge of the browser. */
function useThemeOfOffice() {
  const theme = useOffice((state) => state.settings.theme);
  useLayoutEffect(() => {
    const page = document.documentElement;
    page.dataset.theme = theme;
    const ground = getComputedStyle(page).getPropertyValue('--ground');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground);
  }, [theme]);
}

const Brand = () => (
  <span className={styles.brand}>
    <Logo />
    Officommand
  </span>
);
