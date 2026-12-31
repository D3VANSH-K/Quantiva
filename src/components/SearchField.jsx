import { useRef } from 'react';

import Icon from './Icon';

export default function SearchField({ placeholder, value, onChange, ...input }) {
  const field = useRef(null);
  return (
    <label className="search-field">
      <Icon name="search" />
      <input
        ref={field}
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...input}
      />
      {value && (
        <button
          type="button"
          className="clear"
          aria-label="Clear"
          onClick={() => {
            onChange('');
            field.current.focus();
          }}
        >
          <Icon name="close" />
        </button>
      )}
    </label>
  );
}
