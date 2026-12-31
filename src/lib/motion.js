import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

export const PHONE = 760;

export const wantsStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isPhone = () => innerWidth <= PHONE;

export const easeOut = (t) => 1 - (1 - t) ** 4;
export const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const linear = (t) => t;
export const mix = (from, to, t) => from + (to - from) * t;

/** Call `draw` with 0 to 1 over some milliseconds. Returns a function that stops it. */
export function tween(ms, draw, { done, ease = easeOut } = {}) {
  let frame;
  let start;
  const step = (now) => {
    start ??= now;
    const t = wantsStill() ? 1 : Math.min(1, (now - start) / ms);
    draw(ease(t));
    if (t < 1) frame = requestAnimationFrame(step);
    else done?.();
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

/** Follow a list of numbers smoothly. `from` is where they start the first time. */
export function useAnimated(values, { ms = 420, from = values, ease } = {}) {
  const [shown, setShown] = useState(from);
  const latest = useRef(from);
  const goal = JSON.stringify(values);

  useEffect(() => {
    const target = JSON.parse(goal);
    const start = latest.current;
    if (goal === JSON.stringify(start)) return undefined;
    const draw = (t) => {
      latest.current = target.map((value, i) => mix(start[i] ?? 0, value, t));
      setShown(latest.current);
    };
    return tween(ms, draw, { ease });
  }, [goal, ms, ease]);

  return shown;
}

const watchPhone = (changed) => {
  const query = matchMedia(`(max-width: ${PHONE}px)`);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};
export const usePhone = () => useSyncExternalStore(watchPhone, isPhone);

const watchWindow = (changed) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};
/** On a phone the height changes whenever the address bar hides, so round it there. */
export const windowHeight = () => (isPhone() ? Math.round(innerHeight / 120) * 120 : innerHeight);
export const useWindowHeight = () => useSyncExternalStore(watchWindow, windowHeight);
export const useWindowWidth = () => useSyncExternalStore(watchWindow, () => innerWidth);

/** The width and height of an element: `const [ref, { width }] = useSize()`. */
export function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return [ref, size];
}

/** The value, once it has stopped changing for a moment. */
export function useSettled(value, ms = 180) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
