import { useEffect, useMemo, useRef } from 'react';

import { useApp, useData } from '../context/data';
import { ground } from '../lib/ground';
import { PATTERNS, PATTERN_STROKE, SIGN_IN_LAYERS, pile } from '../lib/layers';
import { usePhone, useWindowHeight, useWindowWidth } from '../lib/motion';

const NOTHING = Array(6).fill(Array(25).fill(0));

/** The drawing behind the page. See lib/ground.js for how it moves. */
export default function Ground({ page }) {
  const { user, shop, overviewBy, overviewRange } = useApp();
  const qs = `by=${overviewBy}${overviewRange.start ? `&start=${overviewRange.start}` : ''}${overviewRange.end ? `&end=${overviewRange.end}` : ''}`;
  const { data } = useData(user && shop ? `/overview?${qs}` : null);
  const phone = usePhone();
  const width = useWindowWidth();
  const height = useWindowHeight();
  const svg = useRef(null);
  const size = useRef('');

  const scene = useMemo(() => {
    const cut = (layers) => layers.map((weeks) => weeks.slice(phone ? -13 : 0));
    if (!user) return { layers: pile(cut(SIGN_IN_LAYERS)) };
    if (!data) return null;
    const bare = data.total === 0;
    const weeks = bare ? NOTHING : data.layers.map((layer) => layer.weeks);
    return { layers: pile(cut(weeks)), names: data.layers.map((layer) => layer.name), bare };
  }, [user, data, phone]);

  useEffect(() => ground.attach(svg.current), []);
  useEffect(() => {
    if (!scene) return;
    const now = `${width} ${height}`;
    const instant = size.current !== '' && size.current !== now;
    size.current = now;
    ground.go(page, scene.layers, { ...scene, instant });
  }, [page, scene, width, height]);

  return (
    <>
      <svg className="ground" ref={svg} aria-hidden="true">
        {PATTERNS.map((_, style) => (
          <g key={style}>
            <path fill={`var(--c${style})`} />
            <path fill={`url(#pattern-${style})`} />
            <path className="ground-edge" />
          </g>
        ))}
        {PATTERNS.map((_, style) => (
          <text key={style} stroke={`var(--c${style})`} />
        ))}
      </svg>
      <PatternDefinitions />
    </>
  );
}

function PatternDefinitions() {
  const patterns = PATTERNS.map(
    ({ width, height, marks }, style) =>
      `<pattern id="pattern-${style}" width="${width}" height="${height}" patternUnits="userSpaceOnUse"><g ${PATTERN_STROKE}>${marks}</g></pattern>`,
  ).join('');
  return (
    <svg className="pattern-definitions" aria-hidden="true">
      <defs dangerouslySetInnerHTML={{ __html: patterns }} />
    </svg>
  );
}
