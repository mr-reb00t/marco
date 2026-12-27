// A gate for heavy work: at most `n` at once, the others wait their turn in order.
export function gate(n) {
  let active = 0;
  const waiting = [];
  const run = async (fn) => {
    while (active >= n) await new Promise((r) => waiting.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
  return Object.assign(run, { waiting: () => waiting.length });
}
