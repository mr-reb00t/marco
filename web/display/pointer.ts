// The mouse pointer. A screen on the wall never shows it (styles.css hides it everywhere). Where the screen takes taps
// and somebody uses a mouse (a computer, the demo), it shows while it moves and goes away after a while without it.
const HIDE_MS = 5000;

/** `always`: it stays once seen (the demo, where people look for what they can press). `on`: the screen takes taps now. */
export function watchPointer(on: () => boolean, always: boolean): void {
  const root = document.documentElement;
  let timer: ReturnType<typeof setTimeout> | null = null;
  if (always) {
    root.classList.add('has-pointer');
    return;
  }
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !on()) return;
    root.classList.add('has-pointer');
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => root.classList.remove('has-pointer'), HIDE_MS);
  }, { passive: true });
}
