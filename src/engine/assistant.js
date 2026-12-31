/**
 * Smart in-browser Assistant & Report Summarizer for Quantiva.
 *
 * Works great with NO API key: handles greetings, thanks, help, irrelevant questions,
 * shop lookups, forecast questions, and filter/sort queries (showing SQL-style logic).
 *
 * Optional BYO Gemini key: owners can paste their own key right in the app (stored only
 * in their own browser). Numbers ALWAYS come from the shop data — summaries with any
 * invented number are discarded automatically.
 *
 * Per-user chat history lives in localStorage (capped at 30 turns per user+shop) so it
 * uses zero Google Drive storage.
 */

import { moneyIn, numberWord, plural } from '../lib/format';
import { forecastTarget, productTrends } from './forecasts';
import {
  asOfDay,
  getCategories,
  getCustomers,
  getMonths,
  getReorderList,
  getReports,
  productTotals,
} from './insights';
import { shiftDays, sum } from './utils';

const GEMINI_KEY_STORAGE = 'quantiva-gemini-key';
const MAX_CHAT = 30;
const PERIODS = { day: 1, week: 7, month: 30, quarter: 91, year: 364 };
const SAID = {
  1: 'on the last day',
  7: 'in the last week',
  30: 'in the last 30 days',
  91: 'in the last three months',
  364: 'in the last year',
};

export const getGeminiKey = () => {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
};

export const setGeminiKey = (key) => {
  try {
    const clean = String(key || '').trim();
    if (clean) localStorage.setItem(GEMINI_KEY_STORAGE, clean);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
};

export function loadChatHistory(userEmail, shopId) {
  try {
    const raw = localStorage.getItem(`quantiva-chat:${userEmail || 'guest'}:${shopId}`);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveChatHistory(userEmail, shopId, items) {
  try {
    const trimmed = items.slice(-MAX_CHAT);
    localStorage.setItem(
      `quantiva-chat:${userEmail || 'guest'}:${shopId}`,
      JSON.stringify(trimmed),
    );
  } catch {
    // ignore quota errors
  }
}

export function clearChatHistory(userEmail, shopId) {
  try {
    localStorage.removeItem(`quantiva-chat:${userEmail || 'guest'}:${shopId}`);
  } catch {
    // ignore
  }
}

function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function wordsOf(text) {
  const common = new Set([
    'the',
    'and',
    'for',
    'how',
    'what',
    'which',
    'much',
    'many',
    'does',
    'with',
    'have',
    'has',
    'are',
    'you',
    'your',
    'our',
    'can',
    'show',
    'tell',
    'give',
  ]);
  return (
    String(text)
      .toLowerCase()
      .match(/[a-z0-9]+/g) || []
  )
    .filter((w) => w.length > 2 && !common.has(w))
    .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
}

function findProduct(shop, text) {
  const low = text.toLowerCase();
  const asked = new Set(wordsOf(text));
  let best = null;
  let bestScore = 0;
  for (const p of shop.products) {
    if (p.deletedAt) continue;
    if (low.includes(p.name.toLowerCase()) || asked.has(p.sku.toLowerCase())) return p;
    const nw = wordsOf(p.name);
    const shared = nw.filter((w) => asked.has(w)).length;
    const score = nw.length ? shared / nw.length : 0;
    if ((shared >= 2 || (shared >= 1 && score >= 0.5)) && score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return best;
}

function parseCondition(text) {
  const num = '[₹£$€]?\\s*(\\d[\\d,]*(?:\\.\\d+)?)';
  const between = text.match(new RegExp(`between\\s+${num}\\s+and\\s+${num}`));
  if (between) {
    return {
      op: 'between',
      lo: Number(between[1].replaceAll(',', '')),
      hi: Number(between[2].replaceAll(',', '')),
      sql: `BETWEEN ${between[1].replaceAll(',', '')} AND ${between[2].replaceAll(',', '')}`,
      asc: true,
    };
  }
  const rules = [
    ['<=', /(?:at most|no more than|up to)\s*/i, true],
    ['>=', /(?:at least|no less than|or more)\s*/i, false],
    ['<', /(?:less than|fewer than|under|below|cheaper than|<)\s*/i, true],
    ['>', /(?:more than|greater than|over|above|costing more than|>)\s*/i, false],
  ];
  for (const [op, re, asc] of rules) {
    const m = text.match(new RegExp(re.source + num, 'i'));
    if (m) {
      const val = Number(m[1].replaceAll(',', ''));
      return { op, val, sql: `${op} ${val}`, asc };
    }
  }
  return null;
}

function testCond(value, cond) {
  if (cond.op === 'between') return value >= cond.lo && value <= cond.hi;
  if (cond.op === '<') return value < cond.val;
  if (cond.op === '<=') return value <= cond.val;
  if (cond.op === '>') return value > cond.val;
  return value >= cond.val;
}

function filterQuery(shop, question, cats, money) {
  const text = question.toLowerCase();
  const cat = cats.find((c) => text.includes(c.name.toLowerCase()));
  const cond = parseCondition(text);
  const live = shop.products.filter((p) => !p.deletedAt && (!cat || p.categoryId === cat.id));

  const field = /\b(stock|left|on hand|inventory)\b/.test(text)
    ? 'stock'
    : /\bminimum\b/.test(text)
      ? 'minimum'
      : /\b(price|priced|cost|costing|cheap|expensive|[₹£$€])\b/.test(text)
        ? 'price'
        : null;

  if (cond && field && !/\b(sales?|orders?|invoices?)\b/.test(text)) {
    const rows = live
      .filter((p) => testCond(p[field], cond))
      .sort((a, b) => (cond.asc ? a[field] - b[field] : b[field] - a[field]));
    const where = [...(cat ? [`category = '${cat.name}'`] : []), `${field} ${cond.sql}`].join(
      ' AND ',
    );
    const sql = `SELECT name, category, price, stock, minimum\nFROM products\nWHERE ${where}\nORDER BY ${field} ${cond.asc ? 'ASC' : 'DESC'}`;
    if (/how many (products|items|things)/.test(text)) {
      return {
        text: `${rows.length}.`,
        how: 'Counted matching products directly from your shop records.',
        sql: `SELECT COUNT(*) AS products FROM products WHERE ${where}`,
        rows: [],
      };
    }
    return {
      text: rows.length
        ? `${plural(rows.length, 'product')} match${rows.length === 1 ? 'es' : ''}.`
        : 'Nothing in your records fits that.',
      how: 'Filtered your shop products using the query below.',
      sql,
      rows: [],
      table: rows.length
        ? {
            columns: ['name', 'category', 'price', 'stock', 'minimum'],
            rows: rows
              .slice(0, 60)
              .map((p) => [
                p.name,
                cats.find((c) => c.id === p.categoryId)?.name || '',
                money.exact(p.price),
                p.stock.toLocaleString('en-GB'),
                p.minimum.toLocaleString('en-GB'),
              ]),
          }
        : null,
    };
  }

  if (/out of stock|sold out|none left|no stock/.test(text)) {
    const rows = live.filter((p) => p.stock === 0).sort((a, b) => a.name.localeCompare(b.name));
    return {
      text: rows.length
        ? `${plural(rows.length, 'product')} out of stock.`
        : 'Nothing is completely out of stock right now.',
      how: 'Checked every active product with stock equal to 0.',
      sql: 'SELECT name, category, price, stock FROM products WHERE stock = 0 ORDER BY name',
      rows: rows.slice(0, 6).map((p) => ({
        name: p.name,
        value: '0 left',
        note: `min ${p.minimum}`,
        style: cats.find((c) => c.id === p.categoryId)?.style ?? 0,
      })),
      link: rows.length ? { label: 'Open low stock', to: '/products?low=1' } : null,
    };
  }

  if (/cheapest|most expensive|dearest|average price/.test(text)) {
    if (!live.length) return { text: 'There are no products yet.', rows: [] };
    if (/average price/.test(text)) {
      const avg = sum(live.map((p) => p.price)) / live.length;
      return {
        text: `The average selling price${cat ? ` in ${cat.name}` : ''} is ${money.exact(avg)}.`,
        how: 'Averaged the price of every active product.',
        sql: `SELECT ROUND(AVG(price), 2) AS price FROM products${cat ? ` WHERE category = '${cat.name}'` : ''}`,
        rows: [],
      };
    }
    const cheap = /cheapest/.test(text);
    const sorted = [...live]
      .sort((a, b) => (cheap ? a.price - b.price : b.price - a.price))
      .slice(0, 6);
    return {
      text: `${sorted[0].name} is the ${cheap ? 'cheapest' : 'most expensive'}${cat ? ` in ${cat.name}` : ''}, at ${money.exact(sorted[0].price)}.`,
      how: `Sorted active products by price, ${cheap ? 'lowest' : 'highest'} first.`,
      sql: `SELECT name, price, stock FROM products${cat ? ` WHERE category = '${cat.name}'` : ''} ORDER BY price ${cheap ? 'ASC' : 'DESC'} LIMIT 6`,
      rows: sorted.map((p) => ({
        name: p.name,
        value: money.exact(p.price),
        note: `${p.stock} left`,
        style: cats.find((c) => c.id === p.categoryId)?.style ?? 0,
      })),
    };
  }

  if (/how many (products|items)\b(?! (did|have|were|are left))/.test(text)) {
    return {
      text: `You have ${plural(live.length, 'active product')}${cat ? ` in ${cat.name}` : ''}.`,
      how: 'Counted all active (non-deleted) products in this shop.',
      sql: `SELECT COUNT(*) AS products FROM products${cat ? ` WHERE category = '${cat.name}'` : ''}`,
      rows: [],
    };
  }

  return null;
}

function answerLocally(shop, question) {
  const money = moneyIn(shop.currency);
  const text = question.trim().toLowerCase();
  const cats = getCategories(shop);
  const asOf = asOfDay(shop);

  // 1. Natural greetings & small talk
  if (
    /^(hi|hello|hey|good\s+(morning|afternoon|evening)|namaste|yo|hola|greetings)\b[!.,? ]*$/.test(
      text,
    )
  ) {
    return {
      text: `Hello! I'm your Quantiva assistant for ${shop.name}. Ask me what to reorder, best sellers, monthly totals, forecasts, or filter products — like "stock less than 20".`,
      rows: [],
    };
  }
  if (/how are you|how's it going|what's up/.test(text)) {
    const lowCount = shop.products.filter(
      (p) => !p.deletedAt && p.minimum > 0 && p.stock <= p.minimum,
    ).length;
    return {
      text: `All ready to help! Right now ${shop.name} has ${plural(lowCount, 'product')} at or under its minimum. Want to see what to reorder or how sales are going?`,
      rows: [],
      link: lowCount ? { label: 'Open low stock', to: '/products?low=1' } : null,
    };
  }
  if (/^(thanks|thank you|thx|cheers|great|awesome|cool|ok|okay|got it)\b[!., ]*$/.test(text)) {
    return {
      text: 'Happy to help! Let me know if you want to check anything else in your shop.',
      rows: [],
    };
  }
  if (/^(bye|goodbye|see you|exit|quit)\b[!., ]*$/.test(text)) {
    return {
      text: 'See you later! Your shop data and forecasts are ready whenever you come back.',
      rows: [],
    };
  }
  if (/who are you|what can you do|^help\b|what do you know/.test(text)) {
    return {
      text: 'I read your shop data right here in your browser to answer questions about stock, sales, customers, forecasts, and reorders. Try asking "What should I reorder?", "Show products with stock less than 20", or "How much will we sell next 14 days?".',
      rows: [],
    };
  }

  // Empty shop guard
  if (
    !shop.sales.length &&
    !/products?|stock|out of stock|cheapest|expensive|how many/.test(text)
  ) {
    return {
      text: 'There are no sales in this shop yet. Record a sale or import a CSV file, and I will have answers right away.',
      rows: [],
    };
  }

  // 2. Structured filters (SQL-style)
  const filtered = filterQuery(shop, question, cats, money);
  if (filtered) return filtered;

  // 3. Whole-shop / category forecast
  if (/forecast|predict|next\s+(7|14|30)\s*days?|will (we|i) sell|expected sales/.test(text)) {
    const days = text.includes('30') ? 30 : text.includes('7') ? 7 : 14;
    const cat = cats.find((c) => text.includes(c.name.toLowerCase()));
    const res = forecastTarget(shop, asOf, {
      scope: cat ? 'category' : 'shop',
      targetId: cat?.id,
      days,
      metric: 'units',
    });
    const range =
      res.low !== null
        ? ` Most likely between ${res.low.toLocaleString('en-GB')} and ${res.high.toLocaleString('en-GB')}.`
        : '';
    const acc = res.accuracy
      ? ` In unseen tests, this forecast was about ${Math.round(res.accuracy * 100)}% accurate.`
      : '';
    return {
      text: `Expect to sell about ${res.expected.toLocaleString('en-GB')} units${cat ? ` in ${cat.name}` : ' across the whole shop'} over the next ${days} days.${range}${acc}`,
      how: 'Ran Quantiva’s browser-native seasonal forecast model on your sales history.',
      rows: [],
      link: {
        label: 'Open Forecast',
        to: `/insights/forecast${cat ? `?scope=category&target=${cat.id}&days=${days}` : `?scope=shop&days=${days}`}`,
      },
    };
  }

  // 4. Specific product lookup
  const prod = findProduct(shop, question);
  const catMatch = cats.find((c) => text.includes(c.name.toLowerCase()));
  if (
    prod &&
    (!catMatch || wordsOf(prod.name).filter((w) => wordsOf(text).includes(w)).length >= 2)
  ) {
    const f = forecastTarget(shop, asOf, { scope: 'product', targetId: prod.id, days: 30 });
    return {
      text: `You have ${prod.stock.toLocaleString('en-GB')} of ${prod.name} left (minimum ${prod.minimum.toLocaleString('en-GB')}). It sells for ${money.exact(prod.price)}. Expect about ${f.expected.toLocaleString('en-GB')} sold in the next 30 days.`,
      how: 'Looked up the product and ran its 30-day demand forecast.',
      rows: [],
      link: { label: 'Open the product', to: `/products?open=${prod.id}` },
    };
  }

  // 5. Intent matching
  if (/unusual|odd|suspicious|strange|weird|wrong|fraud/.test(text)) {
    const odd = shop.sales
      .filter((s) => s.unusual)
      .slice(-6)
      .reverse();
    return odd.length
      ? {
          text: 'Here are the latest sales that look unusual compared with what is normal for those products.',
          how: 'Compared each line’s quantity and price with the product’s typical median sale.',
          rows: odd.map((s) => ({
            name: s.customer || 'Walk-in',
            value: money.exact(s.total),
            note: `${s.date}, #${s.number}`,
            style: null,
          })),
          link: { label: 'See them all', to: '/sales?unusual=1' },
        }
      : { text: 'Nothing looks unusual right now.', rows: [] };
  }

  if (
    /picking up|pick up|rising|trending|growing|taking off/.test(text) ||
    /slowing|slow down|falling|losing|dropping|declin/.test(text)
  ) {
    const rising = /picking up|pick up|rising|trending|growing|taking off/.test(text);
    const wanted = rising ? 'rising' : 'slowing';
    const tr = productTrends(shop, asOf);
    const totals = productTotals(shop, shiftDays(asOf, -29));
    const list = shop.products
      .filter((p) => !p.deletedAt && tr.get(p.id) === wanted)
      .sort((a, b) => (totals.get(b.id)?.units || 0) - (totals.get(a.id)?.units || 0))
      .slice(0, 6);
    return list.length
      ? {
          text: `${plural(list.length, 'product')} ${list.length === 1 ? 'shows' : 'show'} a ${wanted} pace compared with the two months before.`,
          how: 'Compared the last 30 days of units sold with the average of the 60 days before.',
          rows: list.map((p) => ({
            name: p.name,
            value: `${(totals.get(p.id)?.units || 0).toLocaleString('en-GB')} sold`,
            note: 'last 30 days',
            style: cats.find((c) => c.id === p.categoryId)?.style ?? 0,
          })),
        }
      : {
          text: `No product clearly looks like it is ${rising ? 'picking up' : 'slowing down'} right now.`,
          rows: [],
        };
  }

  if (/customer|client|buyer|\bwho\b/.test(text)) {
    const top = getCustomers(shop, 6);
    if (!top.length) return { text: 'No sale has a customer name recorded yet.', rows: [] };
    return {
      text: `${top[0].name} bought the most, ${money.rough(top[0].sales)} over ${plural(top[0].orders, 'order')} in the last year.`,
      how: 'Added up the last 12 months of sales by customer.',
      rows: top.map((c) => ({
        name: c.name,
        value: money.rough(c.sales),
        note: plural(c.orders, 'order'),
        style: null,
      })),
      link: { label: 'See their sales', to: `/sales?search=${encodeURIComponent(top[0].name)}` },
    };
  }

  if (/reorder|re-order|restock|running (low|out)|\blow\b|need to (buy|order)|run out/.test(text)) {
    const low = getReorderList(shop);
    if (!low.length)
      return {
        text: 'Nothing to reorder right now — every product is above its minimum.',
        rows: [],
      };
    const first = low[0];
    return {
      text: `${numberWord(low.length)} ${low.length === 1 ? 'product is' : 'products are'} at or under the minimum. ${first.name} is the most urgent, with ${first.stock || 'none'} left (min ${first.minimum}).`,
      how: 'Compared stock against minimum. Suggested order = next 30-day forecast + minimum − current stock.',
      rows: low.slice(0, 6).map((p) => ({
        name: p.name,
        value: `order ${p.order.toLocaleString('en-GB')}`,
        note: `${p.stock} left`,
        style: p.style,
      })),
      link: { label: 'Open in Products', to: '/products?low=1' },
    };
  }

  if (/(which|best|worst|every|each|by|per) months?|monthly|months/.test(text)) {
    const months = getMonths(shop).sort((a, b) => b.sales - a.sales);
    if (!months.length) return { text: 'There are no sales yet.', rows: [] };
    return {
      text: `${monthLabel(months[0].month)} was the best month, with ${money.rough(months[0].sales)} from ${plural(months[0].orders, 'sale')}.`,
      how: 'Added up every sale by month.',
      rows: months.slice(0, 6).map((m) => ({
        name: monthLabel(m.month),
        value: money.rough(m.sales),
        note: plural(m.orders, 'sale'),
        style: null,
      })),
      link: { label: 'Open the report', to: '/insights/reports?report=sales' },
    };
  }

  if (/hardly|slow|least|worst|not sell|unpopular|dead stock|best|top|most|popular/.test(text)) {
    const slow = /hardly|slow|least|worst|not sell|unpopular|dead stock/.test(text);
    const periodKey =
      Object.keys(PERIODS).find((k) => new RegExp(`\\b(to)?${k}(ly)?\\b`).test(text)) || 'year';
    const days = PERIODS[periodKey];
    const totals = productTotals(shop, shiftDays(asOf, -(days - 1)));
    const ranked = shop.products
      .filter(
        (p) => !p.deletedAt && totals.has(p.id) && (!catMatch || p.categoryId === catMatch.id),
      )
      .map((p) => ({ p, t: totals.get(p.id) }))
      .sort((a, b) => (slow ? a.t.sales - b.t.sales : b.t.sales - a.t.sales));
    if (!ranked.length)
      return {
        text: `Nothing was sold ${SAID[days]}${catMatch ? ` in ${catMatch.name}` : ''}.`,
        rows: [],
      };
    const top = ranked[0];
    return {
      text: `${top.p.name} brings in the ${slow ? 'least' : 'most'}${catMatch ? ` in ${catMatch.name}` : ''}, ${money.rough(top.t.sales)} ${SAID[days]}.`,
      how: `Added up sales per product ${SAID[days]}, ${slow ? 'lowest' : 'highest'} first.`,
      rows: ranked.slice(0, 6).map(({ p, t }) => ({
        name: p.name,
        value: money.rough(t.sales),
        note: `${t.units.toLocaleString('en-GB')} sold`,
        style: cats.find((c) => c.id === p.categoryId)?.style ?? 0,
      })),
      link: catMatch
        ? { label: `Open ${catMatch.name}`, to: `/products?category=${catMatch.id}` }
        : null,
    };
  }

  if (/how much|total|sales|sold|revenue|turnover|sell/.test(text)) {
    const periodKey =
      Object.keys(PERIODS).find((k) => new RegExp(`\\b(to)?${k}(ly)?\\b`).test(text)) || 'month';
    const days = PERIODS[periodKey];
    const between = (a, b) => {
      let count = 0;
      let total = 0;
      for (const s of shop.sales) {
        if (s.date > shiftDays(asOf, -a) && s.date <= shiftDays(asOf, -b)) {
          count += 1;
          total += s.total;
        }
      }
      return { count, total };
    };
    const cur = between(days, 0);
    const prev = between(days * 2, days);
    let msg = `You sold ${money.rough(cur.total)} ${SAID[days]}, from ${plural(cur.count, 'sale')}.`;
    if (prev.total > 0) {
      const ch = cur.total / prev.total - 1;
      msg +=
        Math.abs(ch) < 0.01
          ? ' About the same as the period before.'
          : ` That is ${Math.round(Math.abs(ch) * 100)}% ${ch > 0 ? 'more' : 'less'} than the period before.`;
    }
    return { text: msg, how: `Added up every sale ${SAID[days]}.`, rows: [] };
  }

  // Polite redirect for unrelated / off-topic questions
  return {
    text: 'I only know about your shop — stock, sales, customers, reorders, and forecasts. I can\'t answer outside topics like that, so try asking something like "What should I reorder?" or "Which month sold the most?".',
    rows: [],
  };
}

function onlyKnownNumbers(text, facts) {
  const nums = (s) =>
    new Set(
      (String(s).match(/\d[\d,.]*/g) || []).map((n) => n.replaceAll(',', '').replace(/\.$/, '')),
    );
  const allowed = nums(facts);
  for (const n of nums(text)) {
    if (!allowed.has(n)) return false;
  }
  return true;
}

async function callGemini(key, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  if (!res.ok) throw new Error('Gemini API error');
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
}

export async function askAssistant(shop, question) {
  const local = answerLocally(shop, question);
  const key = getGeminiKey();
  // If user connected Gemini, polish phrasing for factual shop answers while keeping numbers exact!
  if (key && local.how) {
    try {
      const facts = [
        local.text,
        ...(local.rows || []).map((r) => `${r.name}: ${r.value} (${r.note})`),
      ].join('\n');
      const polished = await callGemini(
        key,
        `You are a friendly, concise shop assistant. Rewrite this exact answer naturally in 1-2 short sentences using ONLY the numbers present below. Do not invent or change any number.\n\nQuestion: ${question}\nFacts:\n${facts}`,
      );
      if (polished && onlyKnownNumbers(polished, facts)) {
        return { ...local, text: polished, understood_by: 'gemini', rows: local.rows || [] };
      }
    } catch {
      // fall back silently to local answer
    }
  }
  return { ...local, understood_by: 'local', rows: local.rows || [] };
}

export async function summariseReport(shop, name) {
  const report = getReports(shop);
  const money = moneyIn(shop.currency);
  if (!report.months.length) {
    return { text: null, findings: ['There are no sales yet.'], actions: [] };
  }
  const share = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '0%');
  let findings = [];
  let actions = [];

  if (name === 'stock') {
    const val = sum(report.stock.categories.map((c) => c.value));
    if (val)
      findings.push(
        `Your stock cost ${money.rough(val)}. ${report.stock.categories[0].name} holds ${share(report.stock.categories[0].value, val)} of it.`,
      );
    if (report.reorder.length) {
      findings.push(
        `${plural(report.reorder.length, 'product')} at or under minimum out of ${report.products}.`,
      );
      actions.push(`Order ${report.reorder[0].name} first — it is the most urgent.`);
    }
  } else if (name === 'reorder') {
    if (!report.reorder.length) {
      findings = ['Every product is above its minimum.'];
      actions = ['Nothing to order today.'];
    } else {
      const cost = sum(report.reorder.map((p) => p.order * (p.cost || 0)));
      const gone = report.reorder.filter((p) => p.stock === 0).length;
      findings.push(
        `${plural(report.reorder.length, 'product')} at or under minimum${gone ? `, ${gone} sold out` : ''}.`,
      );
      findings.push(`Restocking for 30 days costs about ${money.rough(cost)}.`);
      actions.push(
        `Start with ${report.reorder
          .slice(0, 3)
          .map((p) => p.name)
          .join(', ')}.`,
      );
    }
  } else if (name === 'sales') {
    const full = report.months.slice(0, -1);
    const cur = report.months[report.months.length - 1];
    if (full.length >= 2) {
      const prev = full[full.length - 2];
      const last = full[full.length - 1];
      const diff = last.sales - prev.sales;
      findings.push(
        `${monthLabel(last.month)} brought in ${money.rough(last.sales)}, ${share(Math.abs(diff), prev.sales)} ${diff >= 0 ? 'more' : 'less'} than ${monthLabel(prev.month)}.`,
      );
    }
    findings.push(`${monthLabel(cur.month)} is at ${money.rough(cur.sales)} so far.`);
    actions.push(
      'Check Forecast to plan next month’s buying across the whole shop or by category.',
    );
  } else if (name === 'products') {
    if (!report.best_products.length || report.profit <= 0) {
      findings = ['Buying costs aren’t filled in yet, so profit cannot be calculated.'];
      actions = ['Add buying costs to your top-selling products first.'];
    } else {
      const top = report.best_products[0];
      const topSum = sum(report.best_products.map((p) => p.profit));
      findings.push(`${top.name} earns the most: ${money.rough(top.profit)} in a year.`);
      findings.push(
        `Your top ${report.best_products.length} products bring in ${share(topSum, report.profit)} of profit.`,
      );
      actions.push(`Keep ${top.name} well stocked.`);
    }
  } else if (name === 'customers') {
    if (!report.customers.length) {
      findings = ['No sales in the last year include a customer name.'];
      actions = ['Add the customer name when recording sales to track top buyers.'];
    } else {
      const top = report.customers[0];
      const topSum = sum(report.customers.map((c) => c.sales));
      findings.push(
        `Your biggest customer spent ${money.rough(top.sales)} (${share(top.sales, report.sales)} of total sales).`,
      );
      findings.push(
        `Top ${report.customers.length} customers represent ${share(topSum, report.sales)} of sales.`,
      );
      actions.push('Check in with your top customers ahead of busy seasons.');
    }
  }

  let text = null;
  const key = getGeminiKey();
  if (key && findings.length) {
    const facts = [...findings, 'What to do:', ...actions].join('\n');
    try {
      const written = await callGemini(
        key,
        `You are an experienced shop manager writing to the owner. Summarise this report in 2-3 plain sentences. Use ONLY the exact figures below. No headings, lists, or bold.\n\n${facts}`,
      );
      if (written && onlyKnownNumbers(written, facts)) text = written;
    } catch {
      // fall back to bullet findings
    }
  }
  return { text, findings, actions };
}
