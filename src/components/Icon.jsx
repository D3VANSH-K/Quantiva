/* Every icon sits on a 20 by 20 grid and takes the colour of the text around it. */
const SHAPES = {
  search: (
    <>
      <circle cx="9" cy="9" r="5.6" />
      <path d="m13.2 13.2 4 4" />
    </>
  ),
  down: (
    <>
      <path d="m5.5 8 4.5 4.5L14.5 8" />
    </>
  ),
  tick: (
    <>
      <path d="m4.5 10.5 3.7 3.7 7.3-8" />
    </>
  ),
  close: (
    <>
      <path d="M5 5l10 10M15 5L5 15" />
    </>
  ),
  more: (
    <>
      <path d="M4 10h.01M10 10h.01M16 10h.01" strokeWidth="2.8" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2.5" />
      <path d="M3 8.5h14M7 2.5v3M13 2.5v3" />
    </>
  ),
  left: (
    <>
      <path d="M12.5 5 7.5 10l5 5" />
    </>
  ),
  right: (
    <>
      <path d="m7.5 5 5 5-5 5" />
    </>
  ),
  plus: (
    <>
      <path d="M10 4v12M4 10h12" />
    </>
  ),
  minus: (
    <>
      <path d="M4 10h12" />
    </>
  ),
  edit: (
    <>
      <path d="M4 16h3L16 7l-3-3-9 9z" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6h12M8 6V4h4v2M5.5 6l.8 10.5h7.4L14.5 6" />
    </>
  ),
  sell: (
    <>
      <path d="M4 10h12M11 5l5 5-5 5" />
    </>
  ),
  moon: (
    <>
      <path d="M16 11.5A6.5 6.5 0 1 1 8.5 4a5.2 5.2 0 0 0 7.5 7.5z" />
    </>
  ),
  signOut: (
    <>
      <path d="M8 4H4v12h4M8 10h9M13.5 6.5 17 10l-3.5 3.5" />
    </>
  ),
  team: (
    <>
      <circle cx="7.5" cy="7" r="3" />
      <path d="M2 16.5c.4-3.3 2.6-5 5.5-5s5.1 1.7 5.5 5M13 4.3a3 3 0 0 1 0 5.4M15 12.2c1.7.7 2.7 2.2 3 4.3" />
    </>
  ),
  folder: (
    <>
      <path d="M3 5.5h5l1.7 2H17v8.5H3z" />
    </>
  ),
  sun: (
    <>
      <circle cx="10" cy="10" r="3.3" />
      <path d="M10 2.5v1.3M10 16.2v1.3M2.5 10h1.3M16.2 10h1.3M4.7 4.7l.9.9M14.4 14.4l.9.9M4.7 15.3l.9-.9M14.4 5.6l.9-.9" />
    </>
  ),
  settings: (
    <>
      <path d="M3 6h7M14 6h3M3 14h3M10 14h7" />
      <circle cx="12" cy="6" r="2" />
      <circle cx="8" cy="14" r="2" />
    </>
  ),
  box: (
    <>
      <path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5zM3 6.5l7 3.5 7-3.5M10 10v7" />
    </>
  ),
};

export default function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  );
}
