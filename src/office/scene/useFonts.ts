import { useEffect, useState } from 'react';
import { TEXT_FONT, TITLE_FONT } from './canvas';

/** Changes once the fonts of the page have arrived, so that texts drawn before are drawn again. */
export function useFonts(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    const sample = 'Aığşİ';
    Promise.all([`600 45px ${TEXT_FONT}`, `700 104px ${TITLE_FONT}`].map((font) => document.fonts.load(font, sample)))
      .then((loaded) => {
        if (current && loaded.flat().length > 0) setVersion(1);
      })
      .catch(() => {
        // Without them the system font stays.
      });
    return () => {
      current = false;
    };
  }, []);
  return version;
}
