import { useState } from 'react';

import { useData } from '../context/data';
import { useSettled } from '../lib/motion';
import Icon from './Icon';
import { useClose } from './Panel';
import SearchField from './SearchField';

/** One thing to do in a menu. It closes the menu first. */
export function MenuAction({ icon, hint, onClick, children }) {
  const close = useClose();
  return (
    <button
      className="option"
      onClick={() => {
        close();
        onClick();
      }}
    >
      <Icon name={icon} />
      <span>{children}</span>
      {hint && <span className="hint">{hint}</span>}
    </button>
  );
}

export function RadioOption({ option, chosen, onClick }) {
  return (
    <button
      className={`option ${option.note ? 'two-line' : ''}`}
      role="menuitemradio"
      aria-checked={chosen}
      onClick={onClick}
    >
      <span className="check round" />
      <span>
        {option.text}
        {option.note && <small>{option.note}</small>}
      </span>
      {option.hint && <span className="hint">{option.hint}</span>}
    </button>
  );
}

/** Pick one of a few. Options are { value, text, note, hint }. */
export function Picker({ options, value, onPick, children }) {
  const close = useClose();
  const [chosen, setChosen] = useState(value);
  return (
    <div className="picker" role="menu">
      {options.map((option) => (
        <RadioOption
          key={option.value}
          option={option}
          chosen={option.value === chosen}
          onClick={() => {
            setChosen(option.value);
            onPick(option.value);
            setTimeout(close, 130); // long enough to see the choice land
          }}
        />
      ))}
      {children}
    </div>
  );
}

/**
 * Find one of many by typing. Options are { text, note, hint }, plus anything the caller needs.
 * `onCreate` lets people use a name that is not in the list yet.
 */
export function Finder({ placeholder, options, onPick, onCreate, onType, empty }) {
  const close = useClose();
  const [text, setText] = useState('');
  const typed = text.trim();
  const found = options
    .filter((option) => option.text.toLowerCase().includes(typed.toLowerCase()))
    .slice(0, 30);
  const isNew =
    onCreate && typed && !found.some((o) => o.text.toLowerCase() === typed.toLowerCase());
  const choose = (action, value) => {
    action(value);
    close();
  };

  return (
    <div className="finder">
      <SearchField
        placeholder={placeholder}
        value={text}
        data-autofocus
        maxLength={120}
        onChange={(next) => {
          setText(next);
          onType?.(next);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (found.length) choose(onPick, found[0]);
          else if (isNew) choose(onCreate, typed);
        }}
      />
      <div className="finder-list">
        {found.map((option) => (
          <button
            key={option.key ?? option.text}
            className={`option ${option.note ? 'two-line' : ''}`}
            onClick={() => choose(onPick, option)}
          >
            <span className="name">
              {option.text}
              {option.note && <small>{option.note}</small>}
            </span>
            {option.hint && <span className="hint">{option.hint}</span>}
          </button>
        ))}
        {isNew && (
          <button className="option" onClick={() => choose(onCreate, typed)}>
            <Icon name="plus" />
            <span>Use &ldquo;{typed}&rdquo;</span>
          </button>
        )}
        {!found.length && !isNew && (empty?.(typed) ?? <NothingCalled text={typed} />)}
      </div>
    </div>
  );
}

const NothingCalled = ({ text }) => (
  <p className="finder-empty quiet">{text ? `Nothing called "${text}".` : 'Nothing here yet.'}</p>
);

/** Find a customer who has bought before, or type a new name. */
export function CustomerFinder({ onPick }) {
  const [text, setText] = useState('');
  const { data = [] } = useData(`/customers?search=${encodeURIComponent(useSettled(text))}`);
  const options = [{ text: 'Walk-in', name: '' }, ...data.map((name) => ({ text: name, name }))];
  return (
    <Finder
      placeholder="Find or type a name"
      options={options}
      onType={setText}
      onPick={(option) => onPick(option.name)}
      onCreate={onPick}
    />
  );
}
