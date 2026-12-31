import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import AccountMenu from '../panels/AccountMenu';
import { usePanels } from '../panels/usePanels';
import Avatar from './Avatar';
import Icon from './Icon';
import LinkRow from './LinkRow';

const PAGES = [
  { to: '/', text: 'Overview' },
  { to: '/products', text: 'Products' },
  { to: '/sales', text: 'Sales' },
  { to: '/insights', text: 'Insights', end: false },
  { to: '/assistant', text: 'Assistant' },
];

export function Header() {
  const { user, shop, syncNow, syncing } = useApp();
  const { openPanel, say } = useUi();
  const panels = usePanels();
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const look = () => setStuck(scrollY > 6);
    addEventListener('scroll', look, { passive: true });
    return () => removeEventListener('scroll', look);
  }, []);

  useEffect(() => {
    const listen = (event) => {
      const typing = event.target.matches?.('input, textarea');
      const command = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      const slash = event.key === '/' && !typing;
      if ((!command && !slash) || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      panels.search();
    };
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, [panels]);

  const handleSync = async () => {
    try {
      const res = await syncNow();
      if (res?.added)
        say(`Synced ${res.added} new update${res.added === 1 ? '' : 's'} from Drive.`);
      else say('Already up to date.');
    } catch (error) {
      say(error.message);
    }
  };

  return (
    <header className={stuck ? 'stuck' : ''}>
      <Link className="brand" to="/">
        Quantiva
      </Link>
      <LinkRow label="Pages" className="links wide-only" items={PAGES} />
      <div className="header-end">
        {shop?.drive_connected && (
          <button
            className="search-btn"
            aria-label="Sync with Drive"
            disabled={syncing}
            onClick={handleSync}
          >
            <span className="wide-only">{syncing ? 'Syncing…' : 'Sync'}</span>
          </button>
        )}
        <button className="search-btn" aria-label="Search" onClick={panels.search}>
          <Icon name="search" />
          <span className="wide-only">Search</span>
        </button>
        <button
          aria-label="Your account"
          aria-haspopup="menu"
          onClick={(event) =>
            openPanel({
              kind: 'menu',
              label: 'Your account',
              anchor: event.currentTarget,
              content: <AccountMenu />,
            })
          }
        >
          <span className="wide-only account-name">
            {user.name.split(' ')[0]}
            <Icon name="down" />
          </span>
          <span className="phone-only">
            <Avatar name={user.name} seed={String(user.id).charCodeAt(0)} />
          </span>
        </button>
        <button className="btn-main" onClick={() => panels.newSale()}>
          New sale
        </button>
      </div>
    </header>
  );
}

export const Dock = () => (
  <div className="dock">
    <LinkRow label="Pages on a phone" className="links" items={PAGES} />
  </div>
);
