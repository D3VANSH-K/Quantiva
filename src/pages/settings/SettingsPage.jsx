import LinkRow from '../../components/LinkRow';
import { Title } from '../../components/Page';
import { useApp } from '../../context/data';

export function SettingsPage({ title, children }) {
  const { isManager, isAdmin } = useApp();
  const tabs = [
    { to: '/settings', text: 'General' },
    ...(isManager ? [{ to: '/settings/data', text: 'Data' }] : []),
    ...(isAdmin ? [{ to: '/settings/team', text: 'Team' }] : []),
  ];
  return (
    <div className="page">
      <Title>{title}</Title>
      <div className="page-head settings-head">
        <h1 tabIndex={-1}>Settings</h1>
        {tabs.length > 1 && <LinkRow label="Settings" items={tabs} />}
      </div>
      <div className="arrive">{children}</div>
    </div>
  );
}

export const Setting = ({ title, note, children }) => (
  <section className="setting">
    <div>
      <h2>{title}</h2>
      <p>{note}</p>
    </div>
    <div>{children}</div>
  </section>
);
