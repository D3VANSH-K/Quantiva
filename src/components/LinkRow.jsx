import { useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';

/** Where each row's line last was, so it slides on even when the page around it is replaced. */
const lastSpot = {};

/** Links in a row, with a line that slides to the current one. */
export default function LinkRow({ label, className = 'tabs', items }) {
  const { pathname } = useLocation();
  const row = useRef(null);
  const line = useRef(null);

  useLayoutEffect(() => {
    const move = () => {
      const link = row.current?.querySelector('[aria-current]');
      const style = line.current.style;
      style.opacity = link ? 1 : 0;
      if (!link || !link.offsetWidth) return;
      const spot = `translateX(${link.offsetLeft}px) scaleX(${link.offsetWidth})`;
      if (!style.transform) {
        style.transition = 'none';
        style.transform = lastSpot[label] ?? spot;
        line.current.getBoundingClientRect(); // draw the start before moving on
        style.transition = '';
      }
      style.transform = spot;
      lastSpot[label] = spot;
    };
    move();
    const watcher = new ResizeObserver(move);
    watcher.observe(row.current);
    return () => watcher.disconnect();
  }, [pathname, label, items]);

  return (
    <nav className={className} aria-label={label} ref={row}>
      {items.map(({ to, text, badge, end = true }) => (
        <NavLink key={to} to={to} end={end}>
          {text}
          {badge ? <span className="alert"> {badge}</span> : null}
        </NavLink>
      ))}
      <i className="underline" ref={line} />
    </nav>
  );
}
