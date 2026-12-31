/** Days are plain text such as "2026-12-09", so a time zone can never move them. */

const DAY = 86_400_000;
const time = (day) => Date.parse(`${day}T00:00:00Z`);
const write = (day, options) =>
  new Date(time(day)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options }).replace(',', '');

export const toDay = (milliseconds) => new Date(milliseconds).toISOString().slice(0, 10);
export const addDays = (day, days) => toDay(time(day) + days * DAY);
export const daysBetween = (first, last) => Math.round((time(last) - time(first)) / DAY);
export const firstOfMonth = (day) => `${day.slice(0, 7)}-01`;

export function addMonths(day, months) {
  const date = new Date(time(firstOfMonth(day)));
  date.setUTCMonth(date.getUTCMonth() + months);
  return toDay(date.getTime());
}

export const monthName = (day) => write(day, { month: 'long' });
export const monthAndYear = (day) => write(day, { month: 'long', year: 'numeric' });
export const shortDay = (day) =>
  `${Number(day.slice(8))} ${write(day, { month: 'short' }).replace('Sept', 'Sep')}`;
export const longDay = (day) => write(day, { weekday: 'long', day: 'numeric', month: 'long' });
export const fullDay = (day) => write(day, { day: 'numeric', month: 'long', year: 'numeric' });

/** "Any date", "9 Dec", "3 to 9 December" or "28 Nov to 9 Dec". */
export function rangeText(start, end) {
  if (!start) return 'Any date';
  if (!end || start === end) return shortDay(start);
  if (start.slice(0, 7) !== end.slice(0, 7)) return `${shortDay(start)} to ${shortDay(end)}`;
  return `${Number(start.slice(8))} to ${Number(end.slice(8))} ${monthName(end)}`;
}

/** The days of a month, with how many places the first one sits from Monday. */
export function monthDays(day) {
  const first = firstOfMonth(day);
  const length = daysBetween(first, addMonths(first, 1));
  return {
    offset: (new Date(time(first)).getUTCDay() + 6) % 7,
    days: Array.from({ length }, (_, i) => addDays(first, i)),
  };
}
