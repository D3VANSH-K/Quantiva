import { useState } from 'react';

import { Drawer, Field } from '../components/Drawer';
import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import { joinShopByInvite } from '../engine/store';

export default function JoinShopDrawer() {
  const { user, chooseShop } = useApp();
  const { closeAll, say } = useUi();
  const [linkOrId, setLinkOrId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isGoogle = user?.provider === 'google';

  const join = async (e) => {
    e.preventDefault();
    if (!linkOrId.trim()) {
      setError('Paste the invite link or shop ID.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let id = linkOrId.trim();
      let inv = code.trim();
      const m = id.match(/\/join\/([^/]+)\/([^/?#]+)/);
      if (m) {
        id = m[1];
        inv = m[2];
      }
      const shop = await joinShopByInvite(id, inv);
      closeAll();
      chooseShop(shop.id);
      say(
        <>
          Joined <b>{shop.name}</b>.
        </>,
      );
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Drawer
      title="Join a shop"
      onSubmit={isGoogle ? join : undefined}
      foot={
        isGoogle && (
          <button className="btn-main btn-big" disabled={busy}>
            {busy ? 'Joining…' : 'Join shop'}
          </button>
        )
      }
    >
      {!isGoogle ? (
        <p className="quiet" style={{ marginTop: 8 }}>
          Sign out of Demo mode and choose <b>Continue with Google</b> using the Google email an
          owner invited you with. You can then paste their invite link right here or click the link
          directly.
        </p>
      ) : (
        <>
          <p className="quiet" style={{ marginTop: 8 }}>
            Paste the invite link a shop owner sent you, or enter their shop ID and 6-letter code.
            Make sure you&rsquo;re signed in as <b>{user.email}</b>.
          </p>
          <Field
            label="Invite link or shop ID"
            data-autofocus
            placeholder="https://…/#/join/… or folder ID"
            value={linkOrId}
            onChange={(e) => {
              setLinkOrId(e.target.value);
              setError('');
            }}
          />
          <Field
            label="Invite code (if not in the link)"
            placeholder="6-letter code"
            maxLength={6}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setError('');
            }}
          />
          {error && (
            <p className="alert" style={{ marginTop: 14 }} role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </Drawer>
  );
}
