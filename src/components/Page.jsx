import { Link } from 'react-router';

import { useApp } from '../context/data';

export const Title = ({ children }) => (
  <title>{children ? `${children} · Quantiva` : 'Quantiva'}</title>
);

export function NothingYet({
  title,
  text = 'Import a CSV file and your shop builds up from here.',
}) {
  const { isManager } = useApp();
  return (
    <div className="nothing arrive">
      <h2>{title}</h2>
      <p className="quiet">{text}</p>
      {isManager && (
        <Link className="btn-main" to="/settings/data">
          Import a file
        </Link>
      )}
    </div>
  );
}

export function LoadFailed({ error }) {
  const { refresh } = useApp();
  return (
    <div className="nothing">
      <h2>This didn&rsquo;t load</h2>
      <p className="quiet">{error.message}</p>
      <button className="btn-line" onClick={refresh}>
        Try again
      </button>
    </div>
  );
}
