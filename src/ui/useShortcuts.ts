import { useEffect } from 'react';
import { useOffice } from '../client';
import { closeChat, closeDetails } from './closing';
import { toggleFullScreen } from './fullScreen';
import { pageShortcut } from './shortcuts';

const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('textarea, select, input:not([type=radio], [type=checkbox]), [contenteditable]') !== null;

export function useShortcuts() {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const shortcut = pageShortcut(event, isTyping(event.target));
      if (shortcut === 'fullScreen') {
        event.preventDefault();
        toggleFullScreen();
      }
      // One thing at a time: an Escape that led out of the office is already prevented, and the
      // settings close by themselves.
      if (shortcut !== 'close' || event.defaultPrevented) return;
      if (document.querySelector(':popover-open')) return;
      const { camera, chat, aim } = useOffice.getState();
      if (chat) return closeChat();
      closeDetails();
      if (camera.kind === 'follow') aim({ kind: 'free' });
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);
}
