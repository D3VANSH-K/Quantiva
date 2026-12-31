/** Numbers and money, written the way people say them. The backend does the same in words.py. */

export const CURRENCIES = {
  INR: { sign: '₹', name: 'Indian rupee', small: 'paise', big: 'rupee' },
  GBP: { sign: '£', name: 'British pound', small: 'pence', big: 'pound' },
  USD: { sign: '$', name: 'US dollar', small: 'cents', big: 'dollar' },
  EUR: { sign: '€', name: 'Euro', small: 'cents', big: 'euro' },
};

const WORDS = 'No One Two Three Four Five Six Seven Eight Nine Ten'.split(' ');

export const clamp = (number, low, high) => Math.min(high, Math.max(low, number));
export const sum = (list) => list.reduce((total, value) => total + value, 0);
export const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

export function moneyIn(currency) {
  const { sign } = CURRENCIES[currency];
  const indian = currency === 'INR';
  const locale = indian ? 'en-IN' : 'en-GB';
  const whole = (n) => Math.round(n).toLocaleString(locale);
  const signed = (n, text) => (n < 0 ? '-' : '') + sign + text;

  return {
    sign,
    /** A price or a bill: £2.55, ₹7,999. */
    exact(n) {
      const size = Math.abs(n);
      const digits = indian && Number.isInteger(Math.round(size * 100) / 100) ? 0 : 2;
      const text = size.toLocaleString(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
      return signed(n, text);
    },
    /** A total in a sentence: £3.10 million, ₹4.07 crore. */
    rough(n) {
      const size = Math.abs(n);
      if (indian && size >= 1e7) return signed(n, `${(size / 1e7).toFixed(2)} crore`);
      if (indian && size >= 1e5) return signed(n, `${(size / 1e5).toFixed(1)} lakh`);
      if (!indian && size >= 1e6) return signed(n, `${(size / 1e6).toFixed(2)} million`);
      return signed(n, whole(size));
    },
    /** A total in a tight column: £152k, ₹79.5L. */
    short(n) {
      const size = Math.abs(n);
      if (indian && size >= 1e7) return signed(n, `${(size / 1e7).toFixed(2)} Cr`);
      if (indian && size >= 1e5) return signed(n, `${(size / 1e5).toFixed(1)}L`);
      if (!indian && size >= 1e6) return signed(n, `${(size / 1e6).toFixed(2)}m`);
      if (!indian && size >= 1e4) return signed(n, `${Math.round(size / 1e3)}k`);
      return signed(n, whole(size));
    },
    whole: (n) => signed(n, whole(Math.abs(n))),
  };
}

export const count = (n) => n.toLocaleString('en-GB');
export const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
export const numberWord = (n) => WORDS[n] ?? count(n);
export const customerName = (name) => name || 'Walk-in';

/** Read a number that someone typed, such as "1,250" or "£3.50". */
export const typedNumber = (text) => {
  const plain = String(text).replace(/[₹£$€,\s]/g, '');
  return plain === '' ? NaN : Number(plain);
};
