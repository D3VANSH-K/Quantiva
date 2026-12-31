import { createContext, use, useLayoutEffect, useRef } from 'react';

import { clamp } from '../lib/format';
import { isPhone } from '../lib/motion';

const CloseContext = createContext(() => {});

/** Inside a panel: a function that closes it. */
export const useClose = () => use(CloseContext);

function isOutside(dialog, { clientX: x, clientY: y }) {
  const box = dialog.getBoundingClientRect();
  return x < box.left || x > box.right || y < box.top || y > box.bottom;
}

/** Put a menu next to the button that opened it, on the side with room. */
function placeNextTo(dialog, anchor) {
  const button = anchor.getBoundingClientRect();
  const width = document.documentElement.clientWidth;
  const below = innerHeight - button.bottom - 20;
  const above = button.top - 20;
  const up = dialog.scrollHeight > below && above > below;
  const right = button.left + dialog.offsetWidth > width - 16 || button.left > width * 0.7;
  const left = right ? button.right - dialog.offsetWidth : button.left;

  dialog.style.maxHeight = `${up ? above : below}px`;
  dialog.style.left = `${clamp(left, 12, width - dialog.offsetWidth - 12)}px`;
  dialog.style.top = up ? 'auto' : `${button.bottom + 8}px`;
  dialog.style.bottom = up ? `${innerHeight - button.top + 8}px` : 'auto';
  dialog.style.transformOrigin = `${right ? '100%' : '0'} ${up ? '100%' : '0'}`;
  dialog.style.setProperty('--dy', up ? '6px' : '-6px');
}

/** Stop the page behind from scrolling, without letting it jump when the scrollbar goes. */
function lockPage() {
  const bar = innerWidth - document.documentElement.clientWidth;
  document.documentElement.classList.add('lock');
  document.body.style.paddingRight = `${bar}px`;
}
function unlockPage() {
  if (document.querySelector('dialog[open]')) return;
  document.documentElement.classList.remove('lock');
  document.body.style.paddingRight = '';
}

function moveThroughOptions(event) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const options = [...event.currentTarget.querySelectorAll('.option:not(:disabled)')];
  if (!options.length) return;
  event.preventDefault();
  const at = options.indexOf(document.activeElement);
  const next = at < 0 && step < 0 ? options.length - 1 : at + step;
  options[(next + options.length) % options.length].focus();
}

/** A real <dialog>, so Escape, focus and screen readers work without extra code. */
export default function Panel({ panel, close }) {
  const { kind, label, content, anchor, className = '', closing } = panel;
  const ref = useRef(null);
  const pressedOutside = useRef(false);
  const slides = kind === 'menu' || kind === 'drawer';

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!document.documentElement.classList.contains('lock')) lockPage();
    dialog.showModal();
    if (kind === 'menu' && anchor && !isPhone()) placeNextTo(dialog, anchor);
    anchor?.setAttribute('aria-expanded', 'true');
    const first = dialog.querySelector('[data-autofocus]');
    if (first && !(isPhone() && kind === 'menu')) first.focus();
    else dialog.focus();
    return () => {
      dialog.close();
      anchor?.setAttribute('aria-expanded', 'false');
      unlockPage();
    };
  }, [kind, anchor]);

  return (
    <dialog
      ref={ref}
      className={`${kind} ${className} ${closing ? 'closing' : ''}`}
      aria-label={label}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === ref.current && isOutside(ref.current, event);
      }}
      onClick={(event) => {
        if (pressedOutside.current && isOutside(ref.current, event)) close();
        pressedOutside.current = false;
      }}
      onKeyDown={kind === 'menu' ? moveThroughOptions : undefined}
    >
      {slides && <Grabber dialog={ref} close={close} />}
      <CloseContext value={close}>{content}</CloseContext>
    </dialog>
  );
}

/** The handle on a phone. Pull it down to put the panel away. */
function Grabber({ dialog, close }) {
  const drag = useRef(null);

  const release = (event) => {
    if (!drag.current) return;
    const { distance, time } = drag.current;
    drag.current = null;
    const style = dialog.current.style;
    const speed = distance / (event.timeStamp - time || 1);
    if (distance > 110 || (speed > 0.5 && distance > 20)) {
      style.transition = 'transform 0.2s ease-in';
      style.transform = 'translateY(104%)';
      close();
    } else {
      style.transition = 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1)';
      style.transform = '';
    }
  };

  return (
    <div
      className="grabber"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { y: event.clientY, distance: 0, time: event.timeStamp };
        dialog.current.style.animation = 'none';
        dialog.current.style.transition = 'none';
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const distance = event.clientY - drag.current.y;
        drag.current.distance = distance;
        dialog.current.style.transform = `translateY(${distance > 0 ? distance : distance / 6}px)`;
      }}
      onPointerUp={release}
      onPointerCancel={release}
    />
  );
}
