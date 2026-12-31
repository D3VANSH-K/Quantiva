import { useState } from 'react';

/** Calm, dismissible inline suggestion or notice — never loud or blocking. */
export default function OwnerHint({ id, children, dismissible = true }) {
  const storageKey = id ? `quantiva-hint-dismissed:${id}` : '';
  const [hidden, setHidden] = useState(() => {
    if (!dismissible || !storageKey) return false;
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  const dismiss = () => {
    setHidden(true);
    try {
      if (storageKey) localStorage.setItem(storageKey, '1');
    } catch {
      // ignore
    }
  };
  return (
    <div className="owner-hint arrive" role="note">
      <div className="grow">{children}</div>
      {dismissible && (
        <button type="button" className="hint-close" aria-label="Dismiss tip" onClick={dismiss}>
          ×
        </button>
      )}
    </div>
  );
}
