import { useRef, useState } from 'react';
import { useTexts } from '../client';
import styles from './Command.module.css';
import { uiTexts } from './texts';

const COPIED_MS = 2_000;

/** A command to type into a terminal, with a button that copies it. */
export function Command({ children }: { children: string }) {
  const t = useTexts(uiTexts);
  const [copied, setCopied] = useState(false);
  const code = useRef<HTMLElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
    } catch {
      // Not every browser pane may write to the clipboard; selecting the text is the next best thing.
      return getSelection()?.selectAllChildren(code.current!);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  };
  return (
    <span className={styles.command}>
      <code ref={code} translate="no">{children}</code>
      <button onClick={() => void copy()} aria-label={`${t('copy')}: ${children}`}>
        {t('copy')}
      </button>
      <span role="status">{copied && t('copied')}</span>
    </span>
  );
}
