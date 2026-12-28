// Garbage collection on demand, for what only breaks once an object has been collected.
import v8 from 'node:v8';
import vm from 'node:vm';

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

/** A few rounds, with time between them for what each one lets go. */
export async function collectGarbage() {
  for (let i = 0; i < 5; i++) {
    gc();
    await new Promise((r) => setTimeout(r, 20));
  }
}
