import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import Panel from '../components/Panel';
import Toast from '../components/Toast';
import { useApp } from './data';
import { isPhone, wantsStill } from '../lib/motion';

const UiContext = createContext(null);
let nextId = 1;

const closingTime = ({ kind }) => {
  if (wantsStill()) return 0;
  return kind === 'drawer' || isPhone() ? 200 : 120;
};

/** Panels that open on top of the page, short messages, and printing. */
export function UiProvider({ children }) {
  const { user } = useApp();
  const [panels, setPanels] = useState([]);
  const [toast, setToast] = useState(null);
  const [printed, setPrinted] = useState(null);
  const open = useRef([]);

  const update = useCallback((change) => {
    open.current = change(open.current);
    setPanels(open.current);
  }, []);

  /** Close a panel, then do something once it is gone. */
  const closePanel = useCallback(
    (id, after) => {
      const panel = open.current.find((p) => p.id === id);
      if (!panel || panel.closing) return;
      update((all) => all.map((p) => (p.id === id ? { ...p, closing: true } : p)));
      setTimeout(() => {
        update((all) => all.filter((p) => p.id !== id));
        after?.();
      }, closingTime(panel));
    },
    [update],
  );

  const closeAll = useCallback(
    () => open.current.forEach((panel) => closePanel(panel.id)),
    [closePanel],
  );

  useEffect(() => {
    if (!user) update(() => []); // signed out, or the session ran out
  }, [user, update]);

  /**
   * Open a panel: { kind, label, content, anchor }. `kind` is drawer, menu, confirm or search.
   * A drawer takes the place of whatever is open. The others open on top of it.
   */
  const openPanel = useCallback(
    (panel) => {
      if (panel.kind === 'drawer') closeAll();
      nextId += 1;
      update((all) => [...all, { ...panel, id: nextId }]);
    },
    [closeAll, update],
  );

  const say = useCallback((text, action) => {
    nextId += 1;
    setToast({ id: nextId, text, action });
  }, []);

  useEffect(() => {
    if (!printed) return;
    window.print();
    setPrinted(null);
  }, [printed]);

  const value = useMemo(
    () => ({ openPanel, closeAll, say, print: setPrinted }),
    [openPanel, closeAll, say],
  );
  return (
    <UiContext value={value}>
      {children}
      {user &&
        panels.map((panel) => (
          <Panel key={panel.id} panel={panel} close={(after) => closePanel(panel.id, after)} />
        ))}
      {toast && <Toast key={toast.id} toast={toast} onGone={() => setToast(null)} />}
      {createPortal(<div className="print-area">{printed}</div>, document.body)}
    </UiContext>
  );
}

export const useUi = () => use(UiContext);
