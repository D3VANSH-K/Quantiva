import { useClose } from './Panel';

/** Ask before something that is hard to take back. The safe answer has the focus. */
export default function Confirm({ title, text, yes, no = 'Keep it', onYes }) {
  const close = useClose();
  return (
    <>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="confirm-buttons">
        <button className="btn-line" data-autofocus onClick={() => close()}>
          {no}
        </button>
        <button className="btn-danger" onClick={() => close(onYes)}>
          {yes}
        </button>
      </div>
    </>
  );
}
