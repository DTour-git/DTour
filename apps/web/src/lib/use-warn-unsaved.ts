'use client';

import { useEffect } from 'react';

/**
 * While `unsaved` is true, closing the tab, reloading or leaving the site asks first (the browser's own
 * "Leave site?" prompt). Links inside DTour navigate without a page unload, so they aren't caught.
 */
export function useWarnUnsaved(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
}
