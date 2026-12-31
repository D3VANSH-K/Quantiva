import { useLayoutEffect, useRef } from 'react';

import { clamp } from './format';
import { wantsStill } from './motion';

/** When the order of a list changes, its rows glide to their new places. */
export function useFlip(order) {
  const list = useRef(null);
  const places = useRef(new Map());

  useLayoutEffect(() => {
    const before = places.current;
    const now = new Map([...list.current.children].map((row) => [row.dataset.id, row]));
    places.current = new Map([...now].map(([id, row]) => [id, row.offsetTop]));
    if (!before.size || wantsStill()) return;
    const seen = scrollY + innerHeight + 80;
    for (const [id, row] of now) {
      const from = before.get(id);
      const to = row.offsetTop;
      if (from === undefined) row.animate({ opacity: [0, 1] }, 220);
      else if (from !== to && Math.min(from, to) < seen) {
        const start = `translateY(${clamp(from - to, -500, 500)}px)`;
        const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
        row.animate({ transform: [start, 'none'] }, { duration: 320, easing });
      }
    }
  }, [order]);

  return list;
}
