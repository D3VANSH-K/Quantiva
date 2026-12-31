import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import { Field, SelectField } from '../components/Drawer';
import { Picker } from '../components/Menu';
import { Title } from '../components/Page';
import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import { getGoogleClientId } from '../engine/drive';
import { joinShopByInvite } from '../engine/store';
import { api } from '../lib/api';
import { CURRENCIES } from '../lib/format';

export default function SignIn() {
  const { setUser, refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const demo = async () => {
    setError('');
    setBusy(true);
    try {
      const person = await api.post('/auth/demo');
      setUser(person);
      refresh();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const google = async () => {
    setError('');
    const clientId = await getGoogleClientId();
    if (!clientId) {
      setError("Google Sign-In isn't enabled on this link yet. Click Try demo to explore Quantiva.");
      return;
    }
    setBusy(true);
    try {
      const person = await api.post('/auth/google');
      setUser(person);
      refresh();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <div className="sign-in">
      <Title />
      <b className="brand">Quantiva</b>
      <div className="arrive">
        <h1>Know what you&rsquo;re standing on.</h1>
        <p className="subtitle">
          Stock, sales, and demand forecasts — privately synced with Google Drive, with no server to manage.
        </p>
      </div>
      <form className="arrive late-1" onSubmit={(e) => e.preventDefault()}>
        <h2>Welcome</h2>
        <p className="quiet" style={{ marginTop: 8 }}>
          Continue with Google to start or join a shop, or jump straight into an interactive workspace.
        </p>
        <div style={{ display: 'grid', gap: 12, marginTop: 24 }}>
          <button type="button" className="btn-main btn-big" disabled={busy} onClick={google}>
            {busy ? 'Opening…' : 'Continue with Google'}
          </button>
          <button type="button" className="btn-line btn-big" disabled={busy} onClick={demo}>
            Try demo
          </button>
        </div>
        {error && (
          <p className="alert sign-in-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}

export function Onboarding() {
  const { user, setUser, chooseShop, signOut } = useApp();
  const { openPanel } = useUi();
  const [mode, setMode] = useState('start');
  const [displayName, setDisplayName] = useState(user?.name || '');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [folderId, setFolderId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give your shop a name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (displayName.trim() && displayName.trim() !== user?.name) {
        const updated = await api.put('/auth/profile', { name: displayName.trim() });
        setUser(updated);
      }
      const shop = await api.post('/shops', { name: name.trim(), currency });
      chooseShop(shop.id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const join = async (e) => {
    e.preventDefault();
    if (!folderId.trim()) {
      setError('Paste the invite link or shop ID.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (displayName.trim() && displayName.trim() !== user?.name) {
        const updated = await api.put('/auth/profile', { name: displayName.trim() });
        setUser(updated);
      }
      let id = folderId.trim();
      let inv = code.trim();
      const m = id.match(/\/join\/([^/]+)\/([^/?#]+)/);
      if (m) {
        id = m[1];
        inv = m[2];
      }
      const shop = await joinShopByInvite(id, inv);
      chooseShop(shop.id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const currText = (c) => `${CURRENCIES[c].name}, ${CURRENCIES[c].sign}`;
  return (
    <div className="sign-in">
      <Title>Get started</Title>
      <b className="brand">Quantiva</b>
      <div className="arrive">
        <h1>Start your shop, or join one.</h1>
        <p className="subtitle">
          Owners keep their shop in their own Google Drive. Managers and staff join with an invite link.
        </p>
      </div>
      <form className="arrive late-1" onSubmit={mode === 'start' ? create : join}>
        <div className="switch" style={{ marginBottom: 18 }}>
          <i style={mode === 'join' ? { transform: 'translateX(100%)' } : undefined} />
          <button type="button" className={mode === 'start' ? 'on' : ''} onClick={() => { setMode('start'); setError(''); }}>
            Start my shop
          </button>
          <button type="button" className={mode === 'join' ? 'on' : ''} onClick={() => { setMode('join'); setError(''); }}>
            Join a shop
          </button>
        </div>
        <Field
          label="Your display name"
          placeholder="How your name appears on sales"
          maxLength={80}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        {mode === 'start' ? (
          <>
            <Field label="Shop name" placeholder="e.g. Meera Corner Store" value={name} onChange={(e) => setName(e.target.value)} />
            <SelectField
              label="Currency"
              value={currText(currency)}
              onOpen={(anchor) =>
                openPanel({
                  kind: 'menu',
                  label: 'Currency',
                  anchor,
                  content: (
                    <Picker
                      value={currency}
                      onPick={setCurrency}
                      options={Object.keys(CURRENCIES).map((c) => ({ value: c, text: currText(c) }))}
                    />
                  ),
                })
              }
            />
          </>
        ) : (
          <>
            <Field
              label="Invite link or shop ID"
              placeholder="Paste the link your owner sent"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
            />
            <Field
              label="Invite code (if not in the link)"
              placeholder="6-letter code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </>
        )}
        {error && (
          <p className="alert sign-in-error" role="alert">
            {error}
          </p>
        )}
        <div className="line-up sign-in-buttons">
          <button className="btn-main btn-tall" disabled={busy}>
            {busy ? 'Working…' : mode === 'start' ? 'Create shop' : 'Join shop'}
          </button>
          <button type="button" className="quiet link-btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </form>
    </div>
  );
}

export function JoinShop() {
  const { folderId, code } = useParams();
  const { user, setUser, chooseShop } = useApp();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      if (!user || user.provider !== 'google') {
        const person = await api.post('/auth/google');
        setUser(person);
      }
      const shop = await joinShopByInvite(folderId, code);
      chooseShop(shop.id);
      navigate('/');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="sign-in">
      <Title>Join shop</Title>
      <b className="brand">Quantiva</b>
      <div className="arrive">
        <h1>You&rsquo;ve been invited to a shop.</h1>
        <p className="subtitle">Continue with the Google account the owner shared the shop with to open it right away.</p>
      </div>
      <div className="sign-in-card arrive late-1">
        <button className="btn-main btn-big" disabled={busy} onClick={accept}>
          {busy ? 'Opening shop…' : 'Accept invite & open shop'}
        </button>
        {error && (
          <p className="alert sign-in-error" role="alert">
            {error}
          </p>
        )}
        <button className="quiet link-btn" style={{ marginTop: 12 }} onClick={() => navigate('/')}>
          Go back
        </button>
      </div>
    </div>
  );
}
