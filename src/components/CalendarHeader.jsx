import { useState } from 'react';

import { addMonths, firstOfMonth } from '../lib/dates';
import Icon from './Icon';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Shared calendar header with reliable Month & Year dropdown toggles.
 * Clicking an open button OR clicking the already-selected month/year closes it immediately.
 */
export default function CalendarHeader({ month, minDate, maxDate, onChange }) {
  const [openMenu, setOpenMenu] = useState(null); // 'month' | 'year' | null
  const curYear = Number(month.slice(0, 4));
  const curMonth = Number(month.slice(5, 7)); // 1..12
  const minYm = (minDate || '2000-01-01').slice(0, 7);
  const maxYm = (maxDate || '2099-12-31').slice(0, 7);
  const minYear = Number(minYm.slice(0, 4));
  const maxYear = Number(maxYm.slice(0, 4));
  const years = [];
  for (let y = minYear; y <= maxYear; y += 1) years.push(y);

  const pickYear = (y) => {
    setOpenMenu(null);
    if (y === curYear) return; // clicking the same year just closes the menu cleanly
    let ym = `${y}-${String(curMonth).padStart(2, '0')}`;
    if (ym < minYm) ym = minYm;
    if (ym > maxYm) ym = maxYm;
    onChange(`${ym}-01`);
  };

  const pickMonth = (mIdx) => {
    setOpenMenu(null);
    const m = mIdx + 1;
    if (m === curMonth) return; // clicking the same month just closes the menu cleanly
    const ym = `${curYear}-${String(m).padStart(2, '0')}`;
    if (ym < minYm || ym > maxYm) return;
    onChange(`${ym}-01`);
  };

  const prevMonth = firstOfMonth(addMonths(month, -1));
  const nextMonth = firstOfMonth(addMonths(month, 1));

  return (
    <div className="cal-nav">
      <div className="calendar-head">
        <button
          type="button"
          className="clear"
          aria-label="Earlier month"
          disabled={prevMonth.slice(0, 7) < minYm}
          onClick={() => {
            setOpenMenu(null);
            onChange(prevMonth);
          }}
        >
          <Icon name="left" />
        </button>
        <div className="cal-pickers">
          <button
            type="button"
            className={`cal-drop-btn ${openMenu === 'month' ? 'open' : ''}`}
            aria-expanded={openMenu === 'month'}
            onClick={() => setOpenMenu((m) => (m === 'month' ? null : 'month'))}
          >
            {MONTHS[curMonth - 1]}
            <Icon name="down" />
          </button>
          <button
            type="button"
            className={`cal-drop-btn ${openMenu === 'year' ? 'open' : ''}`}
            aria-expanded={openMenu === 'year'}
            onClick={() => setOpenMenu((m) => (m === 'year' ? null : 'year'))}
          >
            {curYear}
            <Icon name="down" />
          </button>
        </div>
        <button
          type="button"
          className="clear"
          aria-label="Later month"
          disabled={nextMonth.slice(0, 7) > maxYm}
          onClick={() => {
            setOpenMenu(null);
            onChange(nextMonth);
          }}
        >
          <Icon name="right" />
        </button>
      </div>

      {openMenu === 'month' && (
        <div className="cal-grid" role="listbox" aria-label="Choose month">
          {MONTHS.map((label, i) => {
            const ym = `${curYear}-${String(i + 1).padStart(2, '0')}`;
            const disabled = ym < minYm || ym > maxYm;
            const active = i + 1 === curMonth;
            return (
              <button
                key={label}
                type="button"
                role="option"
                aria-selected={active}
                className={`cal-chip ${active ? 'active' : ''}`}
                disabled={disabled}
                onClick={() => pickMonth(i)}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {openMenu === 'year' && (
        <div className="cal-grid" role="listbox" aria-label="Choose year">
          {years.map((y) => {
            const active = y === curYear;
            return (
              <button
                key={y}
                type="button"
                role="option"
                aria-selected={active}
                className={`cal-chip ${active ? 'active' : ''}`}
                onClick={() => pickYear(y)}
              >
                {y}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
