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
      setError(
        "Google Sign-In isn't enabled on this link yet. Click Try demo to explore Quantiva.",
      );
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
          Stock, sales, and demand forecasts — privately synced with Google Drive, with no server to
          manage.
        </p>
      </div>
      <form className="arrive late-1" onSubmit={(e) => e.preventDefault()}>
        <h2>Welcome</h2>
        <p className="quiet" style={{ marginTop: 8 }}>
          Continue with Google to start or join a shop, or jump straight into an interactive
          workspace.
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
        <p
          className="quiet"
          style={{
            marginTop: 20,
            paddingTop: 14,
            borderTop: '1px solid var(--rule)',
            fontSize: 13.5,
            display: 'flex',
            justifyContent: 'center',
            gap: 14,
          }}
        >
          <a className="underlined" href="./privacy.html">
            Privacy Policy
          </a>
          <span aria-hidden="true">·</span>
          <a className="underlined" href="./terms.html">
            Terms of Service
          </a>
        </p>
      </form>
    </div>
  );
}

export function Onboarding() {
  const { user, setUser, chooseShop, signOut } = useApp();
  const { openPanel, say } = useUi();
  const [mode, setMode] = useState('choose'); // 'choose' | 'upload' | 'start' | 'join'
  const [displayName, setDisplayName] = useState(user?.name || '');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [file, setFile] = useState(null);
  const [folderId, setFolderId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const saveDisplayName = async () => {
    if (displayName.trim() && displayName.trim() !== user?.name) {
      const updated = await api.put('/auth/profile', { name: displayName.trim() });
      setUser(updated);
    }
  };

  const trySample = async () => {
    setBusy(true);
    setError('');
    try {
      await saveDisplayName();
      const sample = await api.post('/shops/sample');
      chooseShop(sample.id);
      say('Sample shop ready. Remove it anytime in Settings → Data.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const uploadAndStart = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Choose a CSV file with your products or past sales.');
      return;
    }
    if (!name.trim()) {
      setError('Give your shop a name.');
      return;
    }
    setBusy(true);
    setError('');
    let created = null;
    try {
      await saveDisplayName();
      created = await api.post('/shops', { name: name.trim(), currency });
      await api.upload('/shops/import', file, { shop: created.id });
      chooseShop(created.id);
      say(
        <>
          <b>{created.name}</b> is ready with your data.
        </>,
      );
    } catch (err) {
      if (created) await api.delete(`/shops/${created.id}`).catch(() => {});
      setError(err.message);
      setBusy(false);
    }
  };

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give your shop a name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveDisplayName();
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
      await saveDisplayName();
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
  const firstName = (user?.name || '').split(' ')[0] || 'there';

  return (
    <div className="sign-in">
      <Title>Get started</Title>
      <b className="brand">Quantiva</b>
      <div className="arrive">
        <h1>Welcome, {firstName}.</h1>
        <p className="subtitle">
          Bring in your own shop records, or explore Quantiva first with a real retail sample
          dataset. If a shop owner invited you, paste their invite link to jump straight in.
        </p>
      </div>
      {mode === 'choose' ? (
        <div className="sign-in-card arrive late-1">
          <h2>Set up your workspace</h2>
          <p className="quiet" style={{ marginTop: 6 }}>
            Everything stays in your browser and your own Google Drive — no extra server or account
            needed.
          </p>
          <div style={{ display: 'grid', gap: 12, marginTop: 22 }}>
            <button
              type="button"
              className="btn-main btn-big"
              disabled={busy}
              onClick={() => {
                setMode('upload');
                setError('');
              }}
            >
              Upload your dataset
            </button>
            <button type="button" className="btn-line btn-big" disabled={busy} onClick={trySample}>
              {busy ? 'Loading sample…' : 'Explore sample shop'}
            </button>
          </div>
          {error && (
            <p className="alert sign-in-error" role="alert">
              {error}
            </p>
          )}
          <div
            className="line-up wraps"
            style={{
              marginTop: 22,
              paddingTop: 14,
              borderTop: '1px solid var(--rule)',
              justifyContent: 'space-between',
              gap: 10,
              fontSize: 14.5,
            }}
          >
            <button
              type="button"
              className="underlined quiet"
              onClick={() => {
                setMode('start');
                setError('');
              }}
            >
              Start empty shop
            </button>
            <button
              type="button"
              className="underlined quiet"
              onClick={() => {
                setMode('join');
                setError('');
              }}
            >
              Join with invite link
            </button>
            <button type="button" className="quiet" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <form
          className="arrive late-1"
          onSubmit={mode === 'upload' ? uploadAndStart : mode === 'start' ? create : join}
        >
          <h2>
            {mode === 'upload'
              ? 'Upload your dataset'
              : mode === 'start'
                ? 'Start an empty shop'
                : 'Join a shared shop'}
          </h2>
          <Field
            label="Your display name"
            placeholder="How your name appears on sales"
            maxLength={80}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          {mode === 'upload' && (
            <label className="field">
              <span>CSV file (products or past sales)</span>
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                style={{ paddingTop: 10, fontSize: 15, borderBottom: 0 }}
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setError('');
                }}
              />
            </label>
          )}
          {(mode === 'upload' || mode === 'start') && (
            <>
              <Field
                label="Shop name"
                placeholder="e.g. Meera Corner Store"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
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
                        options={Object.keys(CURRENCIES).map((c) => ({
                          value: c,
                          text: currText(c),
                        }))}
                      />
                    ),
                  })
                }
              />
            </>
          )}
          {mode === 'join' && (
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
              {busy
                ? 'Working…'
                : mode === 'upload'
                  ? 'Create & import'
                  : mode === 'start'
                    ? 'Create shop'
                    : 'Join shop'}
            </button>
            <button
              type="button"
              className="quiet link-btn"
              onClick={() => {
                setMode('choose');
                setError('');
              }}
            >
              Back
            </button>
          </div>
        </form>
      )}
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
        <p className="subtitle">
          Continue with the Google account the owner shared the shop with to open it right away.
        </p>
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
