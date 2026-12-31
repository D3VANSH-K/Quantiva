import Icon from './Icon';
import { useClose } from './Panel';

/** The inside of a drawer: a title, a way out, the content, and buttons at the bottom. */
export function Drawer({ title, children, foot, footClass = '', onSubmit }) {
  const close = useClose();
  const Body = onSubmit ? 'form' : 'div';
  return (
    <Body className="drawer-body" noValidate={onSubmit ? true : undefined} onSubmit={onSubmit}>
      <div className="page-head">
        <h1>{title}</h1>
        <button type="button" className="close-btn" aria-label="Close" onClick={() => close()}>
          <Icon name="close" />
        </button>
      </div>
      {children}
      {foot && <div className={`drawer-foot ${footClass}`}>{foot}</div>}
    </Body>
  );
}

export const Fact = ({ name, children }) => (
  <div className="fact">
    <span className="quiet">{name}</span>
    <span className="fact-value">{children}</span>
  </div>
);

export function Field({ label, note, error, className = '', ...input }) {
  return (
    <label className={`field ${error ? 'invalid' : ''} ${className}`}>
      <span>{label}</span>
      <input autoComplete="off" aria-invalid={Boolean(error)} {...input} />
      {error && <em>{error}</em>}
      {note && !error && <small>{note}</small>}
    </label>
  );
}

/** A field that opens a menu instead of a keyboard. */
export function SelectField({ label, value, hint, placeholder, onOpen, ...button }) {
  return (
    <>
      <p className="label">{label}</p>
      <button
        type="button"
        className="select"
        aria-haspopup="menu"
        aria-label={`${label}: ${value || placeholder}`}
        onClick={(event) => onOpen(event.currentTarget)}
        {...button}
      >
        <span className={value ? '' : 'select-empty'}>{value || placeholder}</span>
        {hint ? <span className="select-hint">{hint}</span> : <Icon name="down" />}
      </button>
    </>
  );
}
