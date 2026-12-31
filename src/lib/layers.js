/** The shapes Quantiva is drawn with: stacked layers with soft edges, and their patterns. */

export const STYLES = 6;

/** Text on top of a layer: white on the dark ones, near black on the others. */
const TAKES_WHITE = [true, true, false, true, false, false];
export const textOn = (style) => (TAKES_WHITE[style] ? '#fff' : '#12181c');

export const PATTERNS = [
  { width: 22, height: 18, marks: '<path d="M0 12h9m4 0h9M6 4h9"/>' },
  {
    width: 22,
    height: 18,
    marks: '<circle cx="5" cy="5" r="1.1"/><circle cx="15" cy="13" r="1.1"/>',
  },
  { width: 16, height: 16, marks: '<path d="M0 16L16 0"/>' },
  { width: 22, height: 18, marks: '<path d="M4 4l3 4 3-4M13 13l3 4 3-4"/>' },
  { width: 22, height: 18, marks: '<path d="M0 9h22"/>' },
  { width: 22, height: 18, marks: '<circle cx="11" cy="9" r="2.6"/>' },
];
export const PATTERN_STROKE =
  'stroke="#101619" stroke-opacity=".33" fill="none" stroke-width="1.2"';

/** A CSS background with the colour and pattern of a layer. */
export function texture(style) {
  const { width, height, marks } = PATTERNS[style];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g ${PATTERN_STROKE}>${marks}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") var(--c${style})`;
}

/** Average every week with its neighbours, so the ground rolls instead of jumping. */
export function smooth(weeks) {
  return weeks.map((_, i) => {
    let total = weeks[i] * 2;
    let weight = 2;
    for (const next of [weeks[i - 1], weeks[i + 1]]) {
      if (next !== undefined) {
        total += next;
        weight += 1;
      }
    }
    return total / weight;
  });
}

/** Smooth all layers and shrink them so that the highest point of the pile is 1. */
export function pile(layers) {
  const soft = layers.map(smooth);
  const heights = soft[0].map((_, i) => soft.reduce((total, layer) => total + layer[i], 0));
  const highest = Math.max(...heights) || 1;
  return soft.map((layer) => layer.map((value) => value / highest));
}

/** A soft line through points, without the first move. */
export function curve(points) {
  let d = '';
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const middle = (x0 + x1) / 2;
    d += `C${middle} ${y0} ${middle} ${y1} ${x1} ${y1}`;
  }
  return d;
}

/**
 * Stack layers on a floor.
 *
 * `scale` is the height of a value of 1, `gap` the least a layer can be, `roll` how much bare
 * ground should wave, and `grown` how far each layer has risen, from 0 to 1.
 */
export function stack(layers, { width, floor, scale, gap = 0, roll = 0, grown = [] }) {
  const step = width / (layers[0].length - 1);
  let base = layers[0].map(() => floor);
  return layers.map((layer, n) => {
    const least = layer.some((value) => value > 0) || roll ? gap : 0;
    const top = base.map((y, i) => {
      const wave = roll && roll * (1.6 + Math.sin(i * 0.9 + n * 1.7));
      return y - (layer[i] * scale + least + wave) * (grown[n] ?? 1);
    });
    const upper = top.map((y, i) => [i * step, y]);
    const lower = base.map((y, i) => [i * step, y]).reverse();
    base = top;
    const line = `M${upper[0]}${curve(upper)}`;
    return { top, line, area: `${line}L${lower[0]}${curve(lower)}Z` };
  });
}

/** A small, steady wobble, for edges that should look cut from rock. */
export const wobble = (x, seed = 0) =>
  Math.sin(x / 61 + seed) * 4 + Math.sin(x / 23 + seed * 2.3) * 1.7;

/**
 * Weekly sales of the sample shop as shares of its best week, from the public dataset.
 * Only the sign-in page uses this, because nobody's own numbers can be shown there.
 */
export const SIGN_IN_LAYERS = [
  [
    0.08, 0.06, 0.15, 0.09, 0.11, 0.1, 0.13, 0.09, 0.09, 0.11, 0.09, 0.15, 0.25, 0.26, 0.2, 0.23,
    0.13, 0.17, 0.17, 0.25, 0.29, 0.28, 0.23, 0.29, 0.32,
  ],
  [
    0.15, 0.14, 0.16, 0.08, 0.15, 0.16, 0.18, 0.2, 0.17, 0.19, 0.12, 0.13, 0.16, 0.29, 0.16, 0.21,
    0.14, 0.13, 0.14, 0.15, 0.3, 0.25, 0.18, 0.22, 0.19,
  ],
  [
    0.06, 0.11, 0.08, 0.06, 0.09, 0.11, 0.1, 0.07, 0.07, 0.07, 0.05, 0.06, 0.1, 0.1, 0.08, 0.11,
    0.07, 0.1, 0.07, 0.1, 0.14, 0.13, 0.13, 0.11, 0.14,
  ],
  [
    0.05, 0.03, 0.05, 0.03, 0.07, 0.05, 0.06, 0.04, 0.04, 0.05, 0.04, 0.05, 0.06, 0.07, 0.06, 0.07,
    0.05, 0.07, 0.04, 0.08, 0.11, 0.15, 0.12, 0.08, 0.09,
  ],
  [
    0.02, 0.02, 0.02, 0.03, 0.03, 0.04, 0.02, 0.03, 0.02, 0.03, 0.05, 0.02, 0.04, 0.05, 0.04, 0.03,
    0.03, 0.03, 0.09, 0.09, 0.1, 0.12, 0.11, 0.11, 0.1,
  ],
  [
    0.02, 0.01, 0.01, 0.01, 0.02, 0.02, 0.03, 0.03, 0.04, 0.02, 0.03, 0.02, 0.03, 0.05, 0.03, 0.06,
    0.05, 0.04, 0.03, 0.04, 0.06, 0.07, 0.04, 0.04, 0.03,
  ],
];
