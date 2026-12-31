/** Pure client-side CSV/TSV/TXT importer with smart column detection & preview. */

import { round2 } from './utils';

const COLUMN_NAMES = {
  name: 'name product productname item itemname description title',
  sku: 'sku code stockcode productcode itemcode barcode productid',
  category: 'category department type group',
  price: 'price sellingprice unitprice saleprice mrp rate',
  cost: 'cost purchaseprice costprice buyingprice unitcost',
  stock: 'stock instock stockquantity onhand currentstock',
  minimum: 'minimum min minstock minstocklevel reorderlevel reorderpoint',
  supplier: 'supplier vendor suppliername',
  date: 'date saledate invoicedate orderdate solddate day',
  quantity: 'quantity qty units unitssold sold',
  total: 'total amount revenue linetotal',
  customer: 'customer customername client buyer customerid',
  invoice: 'invoice invoiceno invoicenumber transactionid orderid ordernumber receipt number',
};

const ALIAS = {};
for (const [key, list] of Object.entries(COLUMN_NAMES)) {
  for (const w of list.split(' ')) ALIAS[w] = key;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  // Detect delimiter from first line
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim =
    (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length
      ? '\t'
      : (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length
        ? ';'
        : ',';

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function ourCol(header) {
  const plain = String(header || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return ALIAS[plain] || '';
}

function cleanText(v) {
  return String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^(\d+)\.0$/, '$1');
}

function cleanNum(v) {
  const s = String(v ?? '').replace(/[^\d.-]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && Math.abs(n) < 1e9 ? n : null;
}

function parseDate(raw, dayFirst) {
  const s = String(raw || '').trim();
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split(/[-/]/).map(Number);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (!m) return null;
  let a = Number(m[1]);
  let b = Number(m[2]);
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  const d = dayFirst ? a : b;
  const mo = dayFirst ? b : a;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export async function parseImportFile(file, maxDate) {
  const lower = (file.name || '').toLowerCase();
  if (!lower.endsWith('.csv') && !lower.endsWith('.txt') && !lower.endsWith('.tsv')) {
    throw new Error('Use a CSV (.csv, .tsv or .txt) file. In Excel, choose Save As → CSV.');
  }
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const rawRows = parseCsvRows(text);
  if (rawRows.length < 2) {
    throw new Error('There is nothing in this file that Quantiva understands.');
  }
  const headers = rawRows[0].map(ourCol);
  const colSet = new Set(headers.filter(Boolean));
  if (!colSet.has('name') && !colSet.has('sku')) {
    throw new Error('There is no column with product names.');
  }

  const records = rawRows.slice(1).map((r, i) => {
    const obj = { _row: i + 2 };
    headers.forEach((h, idx) => {
      if (h && !(h in obj)) obj[h] = r[idx] ?? '';
    });
    return obj;
  });

  const isSales = colSet.has('date');
  const problems = [];
  let skipped = 0;

  if (!isSales) {
    if (!colSet.has('name')) throw new Error('There is no column with product names.');
    if (!colSet.has('price')) throw new Error('There is no column with prices.');
    const kept = [];
    const seen = new Set();
    const bad = { name: [], price: [], neg: [], dup: [] };
    for (const r of records) {
      const name = cleanText(r.name);
      const price = cleanNum(r.price);
      const cost = cleanNum(r.cost);
      const stock = cleanNum(r.stock);
      const minimum = cleanNum(r.minimum);
      if (!name) {
        bad.name.push(r._row);
        skipped += 1;
      } else if (!(price > 0)) {
        bad.price.push(r._row);
        skipped += 1;
      } else if (
        (cost !== null && cost < 0) ||
        (stock !== null && stock < 0) ||
        (minimum !== null && minimum < 0)
      ) {
        bad.neg.push(r._row);
        skipped += 1;
      } else if (seen.has(name.toLowerCase())) {
        bad.dup.push(r._row);
        skipped += 1;
      } else {
        seen.add(name.toLowerCase());
        kept.push({
          name: name.slice(0, 160),
          sku: cleanText(r.sku).slice(0, 40),
          category: cleanText(r.category).slice(0, 60),
          price: round2(price),
          cost: cost === null ? null : round2(cost),
          stock: stock === null ? null : Math.round(stock),
          minimum: minimum === null ? null : Math.round(minimum),
          supplier: cleanText(r.supplier).slice(0, 120),
        });
      }
    }
    const report = (label, arr) => {
      if (!arr.length) return;
      const head = arr.slice(0, 3).join(', ');
      problems.push(`${label}: row ${head}${arr.length > 3 ? ` and ${arr.length - 3} more` : ''}.`);
    };
    report('No name', bad.name);
    report('No price', bad.price);
    report('Value below zero', bad.neg);
    report('The same product again', bad.dup);
    return { kind: 'products', rows: kept, skipped, problems };
  }

  // Sales file
  if (!colSet.has('price') && !colSet.has('total')) {
    throw new Error('There is no column with prices or totals.');
  }
  // Detect day-first vs month-first
  let monthFirst = false;
  for (const r of records) {
    const m = String(r.date || '')
      .trim()
      .match(/^(\d{1,2})[-/.](\d{1,2})[-/.]/);
    if (m && Number(m[2]) > 12) monthFirst = true;
  }
  const dayFirst = !monthFirst;
  const kept = [];
  const bad = { prod: [], date: [], future: [], qty: [], price: [] };
  for (const r of records) {
    const name = cleanText(r.name);
    const sku = cleanText(r.sku);
    const d = parseDate(r.date, dayFirst);
    const q = colSet.has('quantity') ? cleanNum(r.quantity) : 1;
    const price = cleanNum(r.price);
    const total = cleanNum(r.total) ?? (price !== null && q !== null ? price * q : null);
    if (!name && !sku) {
      bad.prod.push(r._row);
      skipped += 1;
    } else if (!d) {
      bad.date.push(r._row);
      skipped += 1;
    } else if (d < '1990-01-01' || d > maxDate) {
      bad.future.push(r._row);
      skipped += 1;
    } else if (!(q >= 1 && Number.isInteger(q))) {
      bad.qty.push(r._row);
      skipped += 1;
    } else if (!(total > 0)) {
      bad.price.push(r._row);
      skipped += 1;
    } else {
      kept.push({
        name: name.slice(0, 160),
        sku: sku.slice(0, 40),
        category: cleanText(r.category).slice(0, 60),
        date: d,
        quantity: q,
        total: round2(total),
        cost: cleanNum(r.cost),
        customer: cleanText(r.customer).slice(0, 120),
        invoice: cleanText(r.invoice).slice(0, 40),
      });
    }
  }
  const report = (label, arr) => {
    if (!arr.length) return;
    const head = arr.slice(0, 3).join(', ');
    problems.push(`${label}: row ${head}${arr.length > 3 ? ` and ${arr.length - 3} more` : ''}.`);
  };
  report('No product', bad.prod);
  report('No date we can read', bad.date);
  report('The date is in the future', bad.future);
  report('The quantity is not a whole number above zero', bad.qty);
  report('No price', bad.price);
  return { kind: 'sales', rows: kept, skipped, problems };
}

export function previewImport(shop, parsed) {
  const known = new Set();
  for (const p of shop.products) {
    known.add(`sku:${p.sku.toLowerCase()}`);
    known.add(`name:${p.name.toLowerCase()}`);
  }
  const has = (r) =>
    (r.sku && known.has(`sku:${r.sku.toLowerCase()}`)) ||
    (r.name && known.has(`name:${r.name.toLowerCase()}`));
  if (parsed.kind === 'products') {
    const fresh = parsed.rows.filter((r) => !has(r)).length;
    return {
      kind: 'products',
      rows: parsed.rows.length,
      skipped: parsed.skipped,
      problems: parsed.problems,
      new_products: fresh,
      updated_products: parsed.rows.length - fresh,
    };
  }
  const missing = new Set();
  let first = null;
  let last = null;
  let total = 0;
  for (const r of parsed.rows) {
    if (!has(r)) missing.add((r.name || r.sku).toLowerCase());
    if (!first || r.date < first) first = r.date;
    if (!last || r.date > last) last = r.date;
    total += r.total;
  }
  return {
    kind: 'sales',
    rows: parsed.rows.length,
    skipped: parsed.skipped,
    problems: parsed.problems,
    new_products: missing.size,
    first_day: first,
    last_day: last,
    total: round2(total),
  };
}
