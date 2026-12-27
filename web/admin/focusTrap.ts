// Keyboard focus of the dialogs: it goes in when one opens, Tab goes round inside it, and it returns to what had it when
// the dialog closes. Dialogs stack (a question over a form): only the one on top holds the focus.
import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable="true"]';
const stack: HTMLElement[] = [];

/** What Tab stops at inside `root`, in order. */
export function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) =>
    el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !el.closest('[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
}

/** Hold the focus inside `ref` while the component is mounted (and `active`). */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active = true): void {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!active || !root) return;
    const back = document.activeElement as HTMLElement | null;
    stack.push(root);
    if (root.tabIndex < 0) root.tabIndex = -1;
    // a dialog that focuses a field of its own does so right after this
    const t = setTimeout(() => {
      if (stack[stack.length - 1] === root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || stack[stack.length - 1] !== root) return;
      const at = document.activeElement;
      // a picker the dialog opened is drawn at the end of the page: its own keys rule there
      if (at && at !== document.body && !root.contains(at)) return;
      const list = focusables(root);
      const first = list[0], last = list[list.length - 1];
      if (!first) return e.preventDefault();
      if (e.shiftKey ? at === first || at === root || !root.contains(at) : at === last || !root.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      const i = stack.indexOf(root);
      if (i >= 0) stack.splice(i, 1);
      // only when closing left the focus nowhere (an action may have moved it on purpose)
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if (back?.isConnected && back !== document.body && (!now || now === document.body || root.contains(now))) back.focus({ preventScroll: true });
      });
    };
  }, [active]);
}
