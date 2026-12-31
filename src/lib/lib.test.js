import { describe, expect, it } from 'vitest';

import { query } from './api';
import { addDays, addMonths, monthDays, rangeText, shortDay } from './dates';
import { toCsv } from './files';
import { moneyIn, plural, typedNumber } from './format';
import { pile, smooth, stack } from './layers';

describe('money', () => {
  const pounds = moneyIn('GBP');
  const rupees = moneyIn('INR');

  it('writes prices exactly', () => {
    expect(pounds.exact(2.5)).toBe('£2.50');
    expect(pounds.exact(-1234.5)).toBe('-£1,234.50');
    expect(rupees.exact(127999)).toBe('₹1,27,999');
    expect(rupees.exact(99.5)).toBe('₹99.50');
  });

  it('writes totals the way people say them', () => {
    expect(pounds.rough(3099426)).toBe('£3.10 million');
    expect(rupees.rough(40700000)).toBe('₹4.07 crore');
    expect(rupees.rough(7950000)).toBe('₹79.5 lakh');
    expect(pounds.short(151999)).toBe('£152k');
  });

  it('reads what people type', () => {
    expect(typedNumber('₹1,250')).toBe(1250);
    expect(typedNumber(' ')).toBeNaN();
    expect(typedNumber('12 a')).toBeNaN();
  });

  it('counts things', () => {
    expect(plural(1, 'sale')).toBe('1 sale');
    expect(plural(23724, 'sale')).toBe('23,724 sales');
  });
});

describe('days', () => {
  it('moves over the ends of months and years', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01');
  });

  it('describes a range', () => {
    expect(rangeText('', '')).toBe('Any date');
    expect(rangeText('2026-12-09', '2026-12-09')).toBe('9 Dec');
    expect(rangeText('2026-12-03', '2026-12-09')).toBe('3 to 9 December');
    expect(rangeText('2026-11-28', '2026-12-09')).toBe('28 Nov to 9 Dec');
    expect(shortDay('2026-09-01')).toBe('1 Sep');
  });

  it('starts weeks on Monday', () => {
    const { offset, days } = monthDays('2026-12-15');
    expect(offset).toBe(1); // 1 December 2026 is a Tuesday
    expect(days).toHaveLength(31);
  });
});

describe('layers', () => {
  it('keeps flat ground flat and scales the pile to one', () => {
    expect(smooth([4, 4, 4])).toEqual([4, 4, 4]);
    const [bottom, top] = pile([
      [1, 1],
      [3, 3],
    ]);
    expect(bottom[0] + top[0]).toBe(1);
  });

  it('stacks each layer on the one below', () => {
    const drawn = stack(
      [
        [0.5, 0.5],
        [0.5, 0.5],
      ],
      { width: 10, floor: 100, scale: 50 },
    );
    expect(drawn.map((layer) => layer.top[0])).toEqual([75, 50]);
  });
});

it('leaves empty filters out of an address', () => {
  expect(query({ search: 'a&b', start: '', unusual: false, skip: 0 })).toBe('?search=a%26b&skip=0');
});

it('writes files that a spreadsheet cannot run', () => {
  expect(toCsv([['=1+1', 'say "hi"', -5]])).toBe('"\'=1+1","say ""hi""","-5"');
});
