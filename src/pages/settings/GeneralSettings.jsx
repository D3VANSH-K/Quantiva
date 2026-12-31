import { useEffect, useState } from 'react';

import Avatar from '../../components/Avatar';
import { Field } from '../../components/Drawer';
import { MiniGround } from '../../components/Layer';
import { useApp, useData } from '../../context/data';
import { useUi } from '../../context/ui';
import { getGeminiKey, setGeminiKey } from '../../engine/assistant';
import { getGoogleClientId, setGoogleClientId } from '../../engine/drive';
import { useLook } from '../../lib/look';
import { usePhone } from '../../lib/motion';
import { Setting, SettingsPage } from './SettingsPage';

export default function GeneralSettings() {
  const { user, signOut } = useApp();
  const phone = usePhone();
  return (
    <SettingsPage title="Settings">
      <Setting title="Look" note={`Only changes this ${phone ? 'phone' : 'computer'}.`}>
        <LookChoice />
      </Setting>
      <Setting title="You" note="How your name shows up on sales and stock changes.">
        <div className="line-up wraps">
          <Avatar name={user.name} seed={user.id} size={58} />
          <span className="grow">
            <span className="name your-name">{user.name}</span>
            <br />
            <span className="quiet">{user.email}</span>
          </span>
          <button className="btn-line" onClick={signOut}>
            Sign out
          </button>
        </div>
      </Setting>
      <Setting title="Optional AI key" note="Keep your Gemini key private on this device for smoother phrasing.">
        <GeminiKeyBox />
      </Setting>
      <Setting title="Google Sign-In" note="One-time client ID if you want to connect your own Google Drive.">
        <ClientIdBox />
      </Setting>
      <Setting title="About Quantiva" note="Built for independent shops.">
        <div className="line-up">
          <Avatar name="Devansh" seed="D3VANSH-K" />
          <span>
            <span className="fact-value">Devansh Khare</span>
            <br />
            <a className="quiet underlined" href="https://github.com/D3VANSH-K" target="_blank" rel="noreferrer">
              github.com/D3VANSH-K
            </a>
          </span>
        </div>
      </Setting>
    </SettingsPage>
  );
}

function LookChoice() {
  const { money } = useApp();
  const { data } = useData('/overview');
  const [look, setLook] = useLook();
  return (
    <div className="looks" role="radiogroup" aria-label="Look">
      {['light', 'dark'].map((value) => (
        <button
          key={value}
          className={`look-choice ${look === value ? 'on' : ''}`}
          role="radio"
          aria-checked={look === value}
          onClick={() => setLook(value)}
        >
          <span className="look-preview" data-theme={value}>
            <b>{money.rough(data?.total ?? 0)}</b>
            <MiniGround data={data} width={360} height={130} fill={0.72} />
          </span>
          <span className="look-name" aria-checked={look === value}>
            <span className="check round" />
            {value === 'light' ? 'Light' : 'Dark'}
          </span>
        </button>
      ))}
    </div>
  );
}

function GeminiKeyBox() {
  const { say } = useUi();
  const [val, setVal] = useState(() => getGeminiKey());
  const save = (e) => {
    e.preventDefault();
    setGeminiKey(val);
    say(val.trim() ? 'Gemini key saved on this device.' : 'Gemini key removed.');
  };
  return (
    <form onSubmit={save} className="line-up wraps">
      <div className="grow">
        <Field
          label="Gemini API key"
          type="password"
          placeholder="Optional — leave blank for built-in answers"
          value={val}
          onChange={(e) => setVal(e.target.value)}
        />
      </div>
      <button className="btn-line" style={{ alignSelf: 'end' }}>
        {val.trim() ? 'Save key' : 'Clear'}
      </button>
    </form>
  );
}

function ClientIdBox() {
  const { say } = useUi();
  const [val, setVal] = useState('');
  useEffect(() => {
    getGoogleClientId().then((id) => setVal(id || ''));
  }, []);
  const save = async (e) => {
    e.preventDefault();
    await setGoogleClientId(val);
    say(val.trim() ? 'Google Client ID saved on this device.' : 'Google Client ID cleared.');
  };
  return (
    <form onSubmit={save} className="line-up wraps">
      <div className="grow">
        <Field
          label="OAuth Client ID"
          placeholder="123456-abc.apps.googleusercontent.com"
          value={val}
          onChange={(e) => setVal(e.target.value)}
        />
      </div>
      <button className="btn-line" style={{ alignSelf: 'end' }}>
        Save ID
      </button>
    </form>
  );
}
