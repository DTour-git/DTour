'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

// Keyboard behaviour shared by every dialog, palette, drawer and popover on the site:
// focus moves in when it opens, Tab and Shift+Tab stay inside while a modal one is
// open, Escape closes the topmost one, and focus goes back to whatever opened it.
// Mount the component that calls this only while the dialog is open.

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/** Open dialogs, innermost last: only the top one answers Escape and Tab. */
const stack: { close: () => void }[] = [];

function focusables(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

/** Focuses the dialog's first control (or the dialog itself when it has none). */
export function focusFirst(root: HTMLElement | null) {
  if (!root) return;
  (root.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(root)[0] ?? root).focus();
}

/**
 * `modal: false` is for panels that leave the page usable (the Lounge drawer, the
 * notifications popover): no Tab trap and no aria-modal. Pass `label` when the
 * dialog has no visible title to point `titleId` at.
 */
export function useDialog(onClose: () => void, { modal = true, label }: { modal?: boolean; label?: string } = {}) {
  const ref = useRef<HTMLElement | null>(null);
  const titleId = useId();
  // Read at first render, before anything inside can take focus.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)));
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const root = ref.current;
    const entry = { close: () => close.current() };
    stack.push(entry);
    if (root && !root.contains(document.activeElement)) focusFirst(root);
    let back = false; // last Tab went backwards

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== entry || e.defaultPrevented) return;
      const el = ref.current;
      if (e.key === 'Escape') {
        e.preventDefault();
        entry.close();
      } else if (e.key === 'Tab' && el) {
        back = e.shiftKey;
        if (!modal) return;
        const list = focusables(el);
        const first = list[0];
        const last = list[list.length - 1];
        const active = document.activeElement;
        if (!first) {
          e.preventDefault();
          el.focus();
        } else if (e.shiftKey && (active === first || active === el || !el.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !el.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    // Catches focus that gets out another way (radio groups, a click on the page behind).
    const onFocusIn = (e: FocusEvent) => {
      const el = ref.current;
      if (!modal || stack[stack.length - 1] !== entry || !el || el.contains(e.target as Node)) return;
      const list = focusables(el);
      ((back ? list[list.length - 1] : list[0]) ?? el).focus();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocusIn);
      stack.splice(stack.indexOf(entry), 1);
      // Hand focus back unless the user already put it somewhere else.
      const active = document.activeElement;
      const lost = !active || active === document.body || !active.isConnected || !!root?.contains(active);
      if (lost && opener?.isConnected && opener !== document.body) opener.focus();
    };
  }, [modal, opener]);

  const setRef = useCallback((el: HTMLElement | null) => {
    ref.current = el;
  }, []);
  const refocus = useCallback(() => focusFirst(ref.current), []);

  return {
    /** Spread on the dialog box. */
    dialogProps: {
      ref: setRef,
      role: 'dialog' as const,
      'aria-modal': modal || undefined,
      'aria-label': label,
      'aria-labelledby': label ? undefined : titleId,
      tabIndex: -1,
    },
    /** The id to put on the dialog's visible title. */
    titleId,
    /** Moves focus to the first control again, for a dialog that swaps its content. */
    refocus,
  };
}
