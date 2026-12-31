import { useNavigate } from 'react-router';

import Avatar from '../components/Avatar';
import Icon from '../components/Icon';
import { MenuAction } from '../components/Menu';
import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import { useLook } from '../lib/look';
import JoinShopDrawer from './JoinShopDrawer';

export default function AccountMenu() {
  const { user, shop, signOut, isManager, isAdmin, demoRole, setDemoRole } = useApp();
  const { openPanel } = useUi();
  const [look, setLook] = useLook();
  const navigate = useNavigate();
  const isDemo = user?.provider === 'demo' || shop?.is_sample;

  return (
    <div className="account-menu">
      <div className="line-up account-you">
        <Avatar name={user.name} seed={user.id} size={46} />
        <span className="grow">
          <b>{user.name}</b>
          <br />
          <span className="quiet">{user.email}</span>
        </span>
      </div>
      <div className="switch">
        <i />
        {[
          ['light', 'Light', 'sun'],
          ['dark', 'Dark', 'moon'],
        ].map(([value, text, icon]) => (
          <button
            key={value}
            className={look === value ? 'on' : ''}
            aria-pressed={look === value}
            onClick={() => setLook(value)}
          >
            <Icon name={icon} />
            {text}
          </button>
        ))}
      </div>
      <MenuAction icon="settings" onClick={() => navigate('/settings')}>
        Settings
      </MenuAction>
      {isManager && (
        <MenuAction icon="folder" onClick={() => navigate('/settings/data')}>
          Data
        </MenuAction>
      )}
      {isAdmin && (
        <MenuAction icon="team" onClick={() => navigate('/settings/team')}>
          Team
        </MenuAction>
      )}
      {user?.provider === 'google' && (
        <MenuAction
          icon="plus"
          onClick={() =>
            openPanel({ kind: 'drawer', label: 'Join a shop', content: <JoinShopDrawer /> })
          }
        >
          Join another shop
        </MenuAction>
      )}
      {isDemo && demoRole !== 'admin' && (
        <MenuAction icon="team" onClick={() => setDemoRole('admin')}>
          Back to Owner view
        </MenuAction>
      )}
      <hr />
      <MenuAction icon="signOut" onClick={signOut}>
        Sign out
      </MenuAction>
    </div>
  );
}
