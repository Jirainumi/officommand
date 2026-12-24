import { useEffect } from 'react';
import { useOffice, useReducedMotion } from '../client';

/** Keeps the document itself in step with the settings. */
export function usePage(title: string) {
  const language = useOffice((state) => state.settings.language);
  const still = useReducedMotion();
  useEffect(() => {
    const page = document.documentElement;
    page.lang = language;
    page.toggleAttribute('data-still', still);
    document.title = title;
  }, [language, still, title]);
}
