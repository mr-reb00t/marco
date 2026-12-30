import { useEffect, useState } from 'preact/hooks';

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 0, 1... up to `last`, a step at a time (`last` at once with less motion). */
export function useSteps(last: number, ms: number): number {
  const [step, setStep] = useState(() => (still() ? last : 0));
  useEffect(() => {
    if (step >= last) return;
    const id = setTimeout(() => setStep(step + 1), ms);
    return () => clearTimeout(id);
  }, [step]);
  return step;
}
