import { useState } from 'react';

import Avatar from '../../components/Avatar';
import Confirm from '../../components/Confirm';
import { Field, SelectField } from '../../components/Drawer';
import Icon from '../../components/Icon';
import { MenuAction, Picker } from '../../components/Menu';
import OwnerHint from '../../components/OwnerHint';
import { useApp, useData } from '../../context/data';
import { useUi } from '../../context/ui';
import { api } from '../../lib/api';
import { numberWord } from '../../lib/format';
import { usePhone } from '../../lib/motion';
import { Setting, SettingsPage } from './SettingsPage';

const ROLES = [
  {
    value: 'staff',
    text: 'Staff',
    note: 'Records sales and updates stock',
    can: 'Record sales and update stock.',
  },
  {
    value: 'manager',
    text: 'Manager',
    note: 'Also edits products, imports, save points',
    can: 'Also edit products, import CSVs, and manage save points.',
  },
  {
    value: 'admin',
    text: 'Owner',
    note: 'Full access including team',
    can: 'Full control including inviting and removing teammates.',
  },
];
const roleName = (role) => ROLES.find((r) => r.value === role)?.text || 'Staff';

export default function TeamSettings() {
  const { shop, user, demoRole, setDemoRole, isAdmin } = useApp();
  const { data } = useData('/team');
  if (!data) return <SettingsPage title="Team" />;
  const { members } = data;
  const inviteLink = shop?.drive_folder_id
    ? `${location.origin}${location.pathname}#/join/${shop.drive_folder_id}/${shop.invite_code}`
    : '';
  const isDemo = user?.provider === 'demo' || shop?.is_sample;

  return (
    <SettingsPage title="Team">
      {!shop?.drive_connected && !isDemo && (
        <OwnerHint id="team-drive-notice" dismissible={false}>
          {isAdmin ? (
            <>
              <b>Team sharing requires Google Drive.</b> Sign in with Google to share this shop
              folder automatically and sync changes across everyone&rsquo;s devices.
            </>
          ) : (
            <>Ask the shop owner to sign in with Google to enable shared updates across devices.</>
          )}
        </OwnerHint>
      )}
      {isDemo && (
        <Setting
          title="Preview roles"
          note="See how Quantiva looks to an Owner, Manager, or Staff member right inside Demo mode."
        >
          <div className="switch" style={{ maxWidth: 360 }}>
            {ROLES.map((r) => (
              <button
                key={r.value}
                type="button"
                className={demoRole === r.value ? 'on' : ''}
                aria-pressed={demoRole === r.value}
                style={{
                  background: demoRole === r.value ? 'var(--pop)' : 'transparent',
                  borderRadius: 11,
                }}
                onClick={() => setDemoRole(r.value)}
              >
                {r.text}
              </button>
            ))}
          </div>
        </Setting>
      )}
      <Setting
        title="Invite someone"
        note="Shares the shop folder automatically and assigns their role — no need to open Google Drive."
      >
        <InviteForm inviteLink={inviteLink} inviteCode={shop?.invite_code} />
      </Setting>
      <Setting
        title="Your team"
        note={`${numberWord(members.length)} ${members.length === 1 ? 'person' : 'people'}.`}
      >
        {members.map((person) => (
          <Member key={person.id || person.email} person={person} />
        ))}
        {!members.length && (
          <p className="quiet">Sign in with Google and create a shop to invite teammates.</p>
        )}
      </Setting>
      <Setting title="What each role can do">
        <div className="roles">
          {ROLES.map((role) => (
            <span key={role.value}>
              <b>{role.text}</b>
              <br />
              <span className="quiet">{role.can}</span>
            </span>
          ))}
        </div>
      </Setting>
    </SettingsPage>
  );
}

function InviteForm({ inviteLink, inviteCode }) {
  const { refresh } = useApp();
  const { openPanel, say } = useUi();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('staff');
  const [busy, setBusy] = useState(false);

  const invite = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    try {
      const res = await api.post('/team/invite', { email: email.trim(), role });
      setEmail('');
      refresh();
      say(res.shared ? 'Invited and shared via Google Drive.' : 'Added to team roster.');
    } catch (err) {
      say(err.message);
    }
    setBusy(false);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      say('Invite link copied.');
    } catch {
      say('Copy the link manually below.');
    }
  };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <form onSubmit={invite} style={{ display: 'grid', gap: 14 }}>
        <Field
          label="Teammate's Google email"
          type="email"
          placeholder="teammate@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <SelectField
          label="Role"
          value={roleName(role)}
          onOpen={(anchor) =>
            openPanel({
              kind: 'menu',
              label: 'Role',
              anchor,
              content: <Picker options={ROLES.slice(0, 2)} value={role} onPick={setRole} />,
            })
          }
        />
        <button
          className="btn-main"
          disabled={busy || !email.trim()}
          style={{ justifySelf: 'start' }}
        >
          {busy ? 'Inviting…' : 'Invite & share shop'}
        </button>
      </form>
      {inviteLink && (
        <div
          className="line-up wraps"
          style={{ paddingTop: 10, borderTop: '1px solid var(--rule)' }}
        >
          <span className="quiet grow" style={{ fontSize: 14 }}>
            Invite code: <b>{inviteCode}</b>
          </span>
          <button className="btn-line" style={{ height: 38, fontSize: 14 }} onClick={copyLink}>
            Copy invite link
          </button>
        </div>
      )}
    </div>
  );
}

function Member({ person }) {
  const { user, refresh } = useApp();
  const { openPanel, say } = useUi();
  const phone = usePhone();
  const you = person.email === user.email;

  const setRole = async (role) => {
    if (role === person.role) return;
    try {
      await api.put(`/team/${person.id}/role`, { role });
      refresh();
      say(`${person.name} is now ${roleName(role)}.`);
    } catch (err) {
      say(err.message);
    }
  };

  const remove = () =>
    openPanel({
      kind: 'confirm',
      label: `Remove ${person.name}?`,
      content: (
        <Confirm
          title={`Remove ${person.name}?`}
          text="They are removed from the shop roster. Past sales they recorded stay."
          yes="Remove"
          no="Keep them"
          onYes={async () => {
            await api.delete(`/team/${person.id}`);
            refresh();
            say(`${person.name} removed.`);
          }}
        />
      ),
    });

  return (
    <div className="member">
      <Avatar name={person.name} seed={person.id || person.email} size={phone ? 44 : 48} />
      <span className="member-name">
        <span className="name">{person.name}</span>
        {you && <span className="quiet"> (you)</span>}
        <br />
        <span className="quiet">{person.email}</span>
      </span>
      {you ? (
        <span className="quiet member-role">{roleName(person.role)}</span>
      ) : (
        <>
          <button
            className="pill"
            aria-haspopup="menu"
            onClick={(event) =>
              openPanel({
                kind: 'menu',
                label: 'Role',
                anchor: event.currentTarget,
                content: (
                  <Picker options={ROLES} value={person.role} onPick={setRole}>
                    {phone && (
                      <>
                        <hr />
                        <div className="alert">
                          <MenuAction icon="trash" onClick={remove}>
                            Remove from team
                          </MenuAction>
                        </div>
                      </>
                    )}
                  </Picker>
                ),
              })
            }
          >
            {roleName(person.role)}
            <Icon name="down" />
          </button>
          <button className="quiet link-btn remove wide-only" onClick={remove}>
            Remove
          </button>
        </>
      )}
    </div>
  );
}
