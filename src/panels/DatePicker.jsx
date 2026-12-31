import { useState } from 'react';

import Icon from '../components/Icon';
import { useClose } from '../components/Panel';
import { useApp, useData } from '../context/data';
import { query } from '../lib/api';
import { addDays, addMonths, firstOfMonth, longDay, monthAndYear, monthDays } from '../lib/dates';
import { plural } from '../lib/format';

/** Pick a day, or two for everything between them. */
export default function DatePicker({ filters, onPick }) {
  const { shop } = useApp();
  const close = useClose();
  const today = shop.today;
  const thisMonth = firstOfMonth(today);
  const [start, setStart] = useState(filters.start);
  const [end, setEnd] = useState(filters.end);
  const [month, setMonth] = useState(firstOfMonth(filters.start || today));
  const range = { start, end: end || start };
  const { data, loading } = useData(`/sales${query({ ...filters, ...range, limit: 0 })}`);
  const { offset, days } = monthDays(month);

  const done = (first, last) => {
    onPick({ start: first, end: last });
    close();
  };
  const choose = (day) => {
    if (!start || end) {
      setStart(day);
      setEnd('');
    } else if (day < start) {
      setStart(day);
      setEnd(start);
    } else setEnd(day);
  };
  const shortcuts = [
    ['Today', today, today],
    ['Last 7 days', addDays(today, -6), today],
    ['This month', thisMonth, today],
    ['Last month', addMonths(today, -1), addDays(thisMonth, -1)],
    ['Any date', '', ''],
  ];
  const position = (day) => {
    if (!start || day < range.start || day > range.end) return '';
    return `in-range ${day === range.start ? 'range-start' : ''} ${day === range.end ? 'range-end' : ''}`;
  };

  return (
    <div className="calendar">
      <div>
        {shortcuts.map(([text, first, last]) => (
          <button key={text} className="option" onClick={() => done(first, last)}>
            {text === 'Today' && shop.is_sample ? 'Last day' : text}
          </button>
        ))}
      </div>
      <div className="calendar-month">
        <div className="calendar-head">
          <button
            className="clear"
            aria-label="Earlier month"
            disabled={!shop.first_sale || month <= shop.first_sale}
            onClick={() => setMonth(addMonths(month, -1))}
          >
            <Icon name="left" />
          </button>
          <span className="bold">{monthAndYear(month)}</span>
          <button
            className="clear"
            aria-label="Later month"
            disabled={month >= thisMonth}
            onClick={() => setMonth(addMonths(month, 1))}
          >
            <Icon name="right" />
          </button>
        </div>
        <div className="days">
          {[...'MTWTFSS'].map((letter, i) => (
            <i key={i}>{letter}</i>
          ))}
          {days.map((day, i) => (
            <button
              key={day}
              className={position(day)}
              style={i ? undefined : { gridColumnStart: offset + 1 }}
              aria-label={longDay(day)}
              aria-pressed={Boolean(position(day))}
              disabled={day > today}
              onClick={() => choose(day)}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <div className="calendar-foot">
          <button
            className="quiet link-btn"
            onClick={() => {
              setStart('');
              setEnd('');
            }}
          >
            Clear
          </button>
          <button
            className="btn-main"
            disabled={!loading && data?.count === 0}
            onClick={() => done(range.start, range.end)}
          >
            Show {data ? plural(data.count, 'sale') : 'sales'}
          </button>
        </div>
      </div>
    </div>
  );
}
