import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

import { wantsStill } from './motion';

const read = () => document.documentElement.dataset.theme;
const listeners = new Set();
const watch = (changed) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};

function change(look) {
  if (look === read()) return;
  const apply = () => {
    document.documentElement.dataset.theme = look;
    try {
      localStorage.setItem('quantiva-look', look);
    } catch {
      // Storage can be switched off. The choice then lasts until the page is closed.
    }
    flushSync(() => listeners.forEach((changed) => changed()));
  };
  if (document.startViewTransition && !wantsStill()) document.startViewTransition(apply);
  else apply();
}

export const useLook = () => [useSyncExternalStore(watch, read), change];
