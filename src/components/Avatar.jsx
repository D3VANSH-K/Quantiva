import { STYLES, textOn, texture } from '../lib/layers';

function seedNumber(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.abs(seed);
  const text = String(seed || '0');
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export default function Avatar({ name = 'Q', seed = 0, size = 36 }) {
  const style = seedNumber(seed) % STYLES;
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{
        background: texture(style),
        color: textOn(style),
        width: size,
        height: size,
        fontSize: size * 0.41,
      }}
    >
      <span style={{ background: `var(--c${style})` }}>{String(name || 'Q')[0].toUpperCase()}</span>
    </span>
  );
}
