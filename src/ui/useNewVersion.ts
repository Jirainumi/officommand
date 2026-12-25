import { useEffect } from 'react';
import { useOffice } from '../client';
import { howItEnded, loadPageOf } from '../client/page';
import { VERSION } from '../core/version';
import { UPDATE_PANEL } from './closing';
import { showNotice } from './showNotice';

/** A question that is not sent yet, or an answer that is still arriving. Loading the page again would lose either. */
const isTalking = () =>
  useOffice.getState().chat?.answering || [...document.querySelectorAll('textarea')].some(({ value }) => value);

/** Keeps the page in the version of the service, and says how an update has ended. */
export function useNewVersion() {
  const version = useOffice((state) => state.service?.version);
  const updating = useOffice((state) => Boolean(state.service?.updates?.step));

  useEffect(() => {
    const { service } = useOffice.getState();
    const end = service && howItEnded(service);
    if (end) showNotice(`update.${end}`);
  }, [version, updating]);

  useEffect(() => {
    // A new version that has only just started may still have to give way to the old one, which has this very page.
    if (!version || version === VERSION || updating) return;
    const change = () => {
      if (!isTalking()) loadPageOf(version);
    };
    change();
    const timer = setInterval(change, 1_000);
    return () => clearInterval(timer);
  }, [version, updating]);

  useEffect(() => {
    if (!updating) return;
    return () => {
      const failure = useOffice.getState().service?.updates?.failure;
      // The open panel says it itself.
      if (failure && !document.querySelector(`#${UPDATE_PANEL}:popover-open`)) showNotice(`update.${failure}`);
    };
  }, [updating]);
}
