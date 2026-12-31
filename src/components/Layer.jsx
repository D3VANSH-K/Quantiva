import { useMemo } from 'react';

import { STYLES, pile, stack, texture } from '../lib/layers';

/** One shape in a layer's colour and pattern, for use inside an <svg>. */
export function Layer({ d, style }) {
  return (
    <>
      <path d={d} fill={`var(--c${style})`} />
      <path d={d} fill={`url(#pattern-${style})`} />
    </>
  );
}

/** A small sign of which category something belongs to. */
export const Swatch = ({ style }) => (
  <span className="swatch" style={style === null ? undefined : { background: texture(style) }} />
);

/** The shop's sales as a small picture. */
export function MiniGround({ data, width, height, fill }) {
  const layers = useMemo(() => {
    const bare = !data?.total;
    const weeks = bare ? Array(STYLES).fill(Array(25).fill(0)) : data.layers.map((l) => l.weeks);
    return stack(pile(weeks), { width, floor: height, scale: height * fill, gap: bare ? 5 : 2 });
  }, [data, width, height, fill]);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {layers.map(({ area }, style) => (
        <Layer key={style} d={area} style={style} />
      ))}
    </svg>
  );
}
