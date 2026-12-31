import { useCallback, useEffect, useRef, useState } from 'react';

import Icon from './Icon';

/** A short message at the bottom, with at most one thing to do. */
export default function Toast({ toast, onGone }) {
  const [closing, setClosing] = useState(false);
  const box = useRef(null);
  const timer = useRef(null);

  const leave = useCallback(() => {
    setClosing(true);
    timer.current = setTimeout(onGone, 160);
  }, [onGone]);
  const wait = useCallback(() => {
    timer.current = setTimeout(leave, toast.action ? 6500 : 3800);
  }, [leave, toast.action]);

  useEffect(() => {
    // A popover sits above open dialogs, which nothing else on the page can.
    box.current.showPopover();
    wait();
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it appears
  }, []);

  return (
    <div className="toasts" popover="manual" ref={box}>
      <div
        className={`toast ${closing ? 'closing' : ''}`}
        role="status"
        onMouseEnter={() => clearTimeout(timer.current)}
        onMouseLeave={wait}
      >
        <Icon name="tick" />
        <span>{toast.text}</span>
        {toast.action && (
          <button
            className="bold underlined"
            onClick={() => {
              clearTimeout(timer.current);
              leave();
              toast.action.run();
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
