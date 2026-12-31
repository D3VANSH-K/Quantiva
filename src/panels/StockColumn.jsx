import { Layer } from '../components/Layer';
import { count } from '../lib/format';
import { textOn, wobble } from '../lib/layers';
import { useAnimated, usePhone, useSize } from '../lib/motion';

const GAP = 34;

/** A slab of rock with rough edges at the top and bottom. */
function slab(width, y, height, seed) {
  const edge = (at, s) =>
    Array.from({ length: Math.ceil(width / 6) + 2 }, (_, i) => [
      i * 6,
      at + wobble(i * 13, s) * 0.9,
    ]);
  const top = edge(y, seed);
  const bottom = edge(y + height, seed + 1).reverse();
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

/** The stock as a column of rock. What you sell comes off the top. */
export default function StockColumn({ product, quantity, lifted }) {
  const [box, { width, height }] = useSize();
  const [sold, lift] = useAnimated([quantity, lifted ? 1 : 0]);
  return (
    <div className="stock-column" ref={box} aria-hidden="true">
      {width > 0 && product?.stock > 0 && (
        <svg viewBox={`0 0 ${width} ${height}`}>
          <Column {...{ product, quantity, sold, lift, width, height }} />
        </svg>
      )}
    </div>
  );
}

function Column({ product, quantity, sold, lift, width, height }) {
  const phone = usePhone();
  const { stock, minimum, style } = product;
  const unit = (height * 0.68) / Math.max(stock, minimum * 1.15);
  const left = Math.max(stock - sold, 0);
  const top = height - left * unit;
  const thickness = sold * unit;
  const slabTop = top - GAP - thickness - lift * height;
  const room = left * unit;
  const remaining = stock - quantity;
  const zoom = Math.max(0.8, width / 132);
  const numberY = top + Math.min(60, room / 2 + 6);
  const minimumY = height - minimum * unit;
  const marked =
    minimum > 0 && room > 70 && minimumY > top + 10 && Math.abs(minimumY - numberY) > 50;
  const onRock = { x: width / 2, fill: textOn(style), stroke: `var(--c${style})` };

  return (
    <>
      {left > 0.01 && <Layer d={slab(width, top, room + 20, 2)} style={style} />}
      <Layer d={slab(width, slabTop, thickness, 1)} style={style} />
      {thickness > 30 ? (
        <text className="on-rock" y={slabTop + thickness / 2 + 7} fontSize={19 * zoom} {...onRock}>
          {count(quantity)} sold
        </text>
      ) : (
        <text className="beside-rock" x={width / 2} y={slabTop - 14} fontSize={19 * zoom}>
          {count(quantity)} sold
        </text>
      )}
      {room > 70 ? (
        <>
          <text
            className="on-rock"
            y={numberY}
            fontSize={(remaining > 9999 ? 26 : 34) * zoom}
            {...onRock}
          >
            {count(remaining)}
          </text>
          <text className="on-rock light" y={numberY + 21} fontSize="15" {...onRock}>
            left
          </text>
        </>
      ) : (
        <text className="beside-rock light" x={width / 2} y={top - GAP + 24} fontSize="14">
          {count(remaining)} left
        </text>
      )}
      {marked && (
        <>
          <path className="minimum-line" d={`M0 ${minimumY}H${width}`} stroke={textOn(style)} />
          <text className="on-rock light" y={minimumY + 21} fontSize="13.5" {...onRock}>
            {phone ? 'min' : 'minimum'} {count(minimum)}
          </text>
        </>
      )}
    </>
  );
}
