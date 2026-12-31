/** Client-side analytics, reports, and sales queries for Quantiva. */

import { forecastAllProducts30, productTrends, reorderAmount, whyUnusual } from './forecasts';
import { round2, shiftDays, sum, todayIso } from './utils';

const WEEKS = 25;
const YEAR_DAYS = 364;
const OTHER_STYLE = 5;

export function shopToday(shop) {
  return shop.clock || todayIso();
}

export function asOfDay(shop) {
  const cur = shopToday(shop);
  let latest = '';
  for (const s of shop.sales) {
    if (s.date > latest) latest = s.date;
  }
  if (latest && latest < shiftDays(cur, -56)) return latest;
  return latest && latest > cur ? latest : cur;
}

export function isLow(product) {
  return product.minimum > 0 && product.stock <= product.minimum;
}

function catMap(shop) {
  return new Map(shop.categories.map((c) => [c.id, c]));
}

function prodMap(shop) {
  return new Map(shop.products.map((p) => [p.id, p]));
}

export function getCategories(shop) {
  const counts = new Map();
  for (const p of shop.products) {
    if (!p.deletedAt) counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
  }
  return [...shop.categories]
    .sort((a, b) => a.style - b.style || a.id - b.id)
    .map((c) => ({ id: c.id, name: c.name, style: c.style, products: counts.get(c.id) || 0 }));
}

export function productTotals(shop, firstDay) {
  const map = new Map();
  for (const sale of shop.sales) {
    if (sale.date < firstDay) continue;
    for (const line of sale.lines) {
      let cur = map.get(line.productId);
      if (!cur) {
        cur = { sales: 0, units: 0, profit: 0, knownSales: 0, hasProfit: false };
        map.set(line.productId, cur);
      }
      cur.sales += line.amount;
      cur.units += line.quantity;
      if (line.cost !== null && line.cost !== undefined) {
        cur.profit += line.amount - line.cost;
        cur.knownSales += line.amount;
        cur.hasProfit = true;
      }
    }
  }
  return map;
}

export function urgency(p) {
  return [p.stock / Math.max(p.minimum, 1), -p.minimum];
}

function cmpUrgency(a, b) {
  const ua = urgency(a);
  const ub = urgency(b);
  return ua[0] - ub[0] || ua[1] - ub[1];
}

export function getOverview(shop, granularity = 'week', startParam = '', endParam = '') {
  const lastAll = asOfDay(shop);
  let earliestAll = lastAll;
  for (const s of shop.sales) {
    if (s.date < earliestAll) earliestAll = s.date;
  }
  const gran = ['day', 'week', 'month', 'year'].includes(granularity) ? granularity : 'week';
  const cats = getCategories(shop);
  const cm = catMap(shop);
  const pm = prodMap(shop);
  const months = new Map();
  const totals = new Map();

  // Clamp requested start/end safely to shop data bounds and per-granularity readable limits
  const end = endParam && endParam <= lastAll ? endParam : lastAll;
  let first;
  if (startParam) {
    first = startParam <= end ? startParam : end;
  } else if (gran === 'day') {
    first = shiftDays(end, -27);
  } else if (gran === 'week') {
    first = shiftDays(end, -(WEEKS * 7 - 1));
  } else if (gran === 'month') {
    first = shiftDays(end, -364);
  } else {
    first = earliestAll;
  }
  if (first < earliestAll) first = earliestAll;

  // Enforce readable max span per granularity
  const spanDays = Math.max(1, Math.round((Date.parse(end) - Date.parse(first)) / 86_400_000) + 1);
  if (gran === 'day' && spanDays > 60) first = shiftDays(end, -59);
  if (gran === 'week' && spanDays > 365) first = shiftDays(end, -364);
  if (gran === 'month' && spanDays > 730) first = shiftDays(end, -729);

  // Build ordered bucket keys across [first .. end]
  let bucketKeys = [];
  let keyOf;
  if (gran === 'day') {
    const totalDays = Math.max(
      1,
      Math.round((Date.parse(end) - Date.parse(first)) / 86_400_000) + 1,
    );
    bucketKeys = Array.from({ length: totalDays }, (_, i) => shiftDays(first, i));
    keyOf = (date) => date;
  } else if (gran === 'week') {
    const totalWeeks = Math.max(
      1,
      Math.ceil((Math.round((Date.parse(end) - Date.parse(first)) / 86_400_000) + 1) / 7),
    );
    bucketKeys = Array.from({ length: totalWeeks }, (_, i) => shiftDays(first, i * 7));
    keyOf = (date) => {
      const idx = Math.floor((Date.parse(date) - Date.parse(first)) / (7 * 86_400_000));
      return idx >= 0 && idx < totalWeeks ? bucketKeys[idx] : null;
    };
  } else if (gran === 'month') {
    const set = new Set();
    let cur = `${first.slice(0, 7)}-01`;
    const endYm = end.slice(0, 7);
    while (cur.slice(0, 7) <= endYm && set.size < 24) {
      set.add(cur.slice(0, 7));
      const [y, m] = cur.slice(0, 7).split('-').map(Number);
      cur = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`;
    }
    bucketKeys = [...set].sort();
    keyOf = (date) => date.slice(0, 7);
  } else {
    const y0 = Number(first.slice(0, 4));
    const y1 = Number(end.slice(0, 4));
    for (let y = y0; y <= y1; y += 1) bucketKeys.push(String(y));
    keyOf = (date) => date.slice(0, 4);
  }

  const keyIndex = new Map(bucketKeys.map((k, i) => [k, i]));
  const numBuckets = Math.max(2, bucketKeys.length);
  const layers = Array.from({ length: OTHER_STYLE + 1 }, () => Array(numBuckets).fill(0));
  const last = end;

  for (const sale of shop.sales) {
    if (sale.date < first || sale.date > last) continue;
    const k = keyOf(sale.date);
    const bIdx = k ? keyIndex.get(k) : undefined;
    if (bIdx === undefined) continue;
    const ym = sale.date.slice(0, 7);
    for (const line of sale.lines) {
      const prod = pm.get(line.productId);
      if (!prod) continue;
      const cat = cm.get(prod.categoryId);
      const style = cat ? cat.style : OTHER_STYLE;
      layers[style][bIdx] += line.amount;
      months.set(ym, (months.get(ym) || 0) + line.amount);
      totals.set(prod.id, (totals.get(prod.id) || 0) + line.amount);
    }
  }
  const singleBucket = bucketKeys.length === 1;
  if (singleBucket) {
    for (const arr of layers) arr[1] = arr[0];
    bucketKeys.push(bucketKeys[0]);
  }

  const sharing = cats.filter((c) => c.style === OTHER_STYLE);
  const live = shop.products.filter((p) => !p.deletedAt);
  const best = [...totals.entries()]
    .filter(([id]) => pm.get(id) && !pm.get(id).deletedAt)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, sales]) => ({ id, name: pm.get(id).name, sales: round2(sales) }));
  const low = live
    .filter(isLow)
    .sort(cmpUrgency)
    .slice(0, 5)
    .map((p) => ({ id: p.id, name: p.name, stock: p.stock, minimum: p.minimum }));

  return {
    granularity: gran,
    labels: bucketKeys,
    first_day: first,
    last_day: last,
    min_date: earliestAll,
    max_date: lastAll,
    total: round2(sum(layers.flat()) / (singleBucket ? 2 : 1)),
    months: [...months.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, sales]) => ({ month, sales: round2(sales) })),
    layers: layers.map((weeks, style) => ({
      name:
        style === OTHER_STYLE && sharing.length >= 2
          ? 'Everything else'
          : cats.find((c) => c.style === style)?.name || '',
      weeks: weeks.map(round2),
    })),
    low,
    best,
    products: live.length,
    conflicts: shop.conflicts?.length || 0,
  };
}

export function getProducts(shop) {
  const first = shiftDays(asOfDay(shop), -(YEAR_DAYS - 1));
  const totals = productTotals(shop, first);
  const cm = catMap(shop);
  const items = shop.products
    .filter((p) => !p.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => {
      const cat = cm.get(p.categoryId);
      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        category: cat?.name || 'Uncategorised',
        category_id: p.categoryId,
        style: cat?.style ?? 0,
        price: p.price,
        cost: p.cost,
        stock: p.stock,
        minimum: p.minimum,
        supplier: p.supplier,
        low: isLow(p),
        sales: round2(totals.get(p.id)?.sales || 0),
      };
    });
  return { items, categories: getCategories(shop) };
}

export function getOneProduct(shop, productId) {
  const p = shop.products.find((x) => x.id === Number(productId) && !x.deletedAt);
  if (!p) return null;
  const cm = catMap(shop);
  const cat = cm.get(p.categoryId);
  const asOf = asOfDay(shop);
  const expected = forecastAllProducts30(shop, asOf).get(p.id) || 0;
  const tr = productTrends(shop, asOf).get(p.id) || null;
  const recent = [];
  for (let i = shop.sales.length - 1; i >= 0 && recent.length < 3; i -= 1) {
    const sale = shop.sales[i];
    for (const l of sale.lines) {
      if (l.productId === p.id && recent.length < 3) {
        recent.push({
          id: sale.id,
          customer: sale.customer,
          date: sale.date,
          quantity: l.quantity,
        });
      }
    }
  }
  const changes = shop.stockChanges
    .filter((c) => c.productId === p.id && c.reason !== 'sold')
    .slice(-3)
    .reverse()
    .map((c) => ({ change: c.change, reason: c.reason, by: c.by, at: c.at }));

  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: cat?.name || 'Uncategorised',
    category_id: p.categoryId,
    style: cat?.style ?? 0,
    price: p.price,
    cost: p.cost,
    stock: p.stock,
    minimum: p.minimum,
    supplier: p.supplier,
    low: isLow(p),
    expected_30_days: Math.round(expected),
    reorder: reorderAmount(p, expected),
    trend: tr,
    recent_sales: recent,
    stock_changes: changes,
  };
}

function saleSummary(sale, pm) {
  const odd = sale.lines.filter((l) => l.unusual);
  const pool = odd.length ? odd : sale.lines;
  const main = pool.reduce((a, b) => (b.amount > a.amount ? b : a), pool[0]);
  const prod = pm.get(main.productId);
  return {
    id: sale.id,
    number: sale.number,
    date: sale.date,
    customer: sale.customer,
    total: sale.total,
    product: prod?.name || 'Product',
    quantity: main.quantity,
    others: Math.max(0, sale.lines.length - 1),
    unusual:
      odd.length && prod
        ? whyUnusual(main.quantity, main.price, prod.usualQty, prod.usualPrice)
        : null,
  };
}

export function getSales(
  shop,
  { search = '', start = '', end = '', unusual = false, skip = 0, limit = 60 } = {},
) {
  const pm = prodMap(shop);
  const q = String(search || '')
    .trim()
    .toLowerCase();
  const matched = [];
  for (let i = shop.sales.length - 1; i >= 0; i -= 1) {
    const s = shop.sales[i];
    if (start && s.date < start) continue;
    if (end && s.date > end) continue;
    if (unusual && !s.unusual) continue;
    if (q) {
      const hitMeta = s.number.toLowerCase().includes(q) || s.customer.toLowerCase().includes(q);
      const hitProd =
        !hitMeta &&
        s.lines.some((l) => (pm.get(l.productId)?.name || '').toLowerCase().includes(q));
      if (!hitMeta && !hitProd) continue;
    }
    matched.push(s);
  }
  matched.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const total = round2(sum(matched.map((s) => s.total)));
  const slice = matched.slice(skip, skip + limit);
  const days = {};
  if (slice.length) {
    const lo = slice[slice.length - 1].date;
    const hi = slice[0].date;
    for (const s of matched) {
      if (s.date < lo || s.date > hi) continue;
      if (!days[s.date]) days[s.date] = { count: 0, total: 0 };
      days[s.date].count += 1;
      days[s.date].total = round2(days[s.date].total + s.total);
    }
  }
  return {
    count: matched.length,
    total,
    days,
    items: slice.map((s) => saleSummary(s, pm)),
    rawMatched: matched,
  };
}

export const DELETE_SALE_MS = 15 * 60 * 1000;

export function getOneSale(shop, saleId, user = null) {
  const sale = shop.sales.find((s) => s.id === Number(saleId));
  if (!sale) return null;
  const pm = prodMap(shop);
  const hasAllCosts = sale.lines.every((l) => l.cost !== null && l.cost !== undefined);
  const profit = hasAllCosts ? round2(sum(sale.lines.map((l) => l.amount - l.cost))) : null;
  const isOwnerOfSale = Boolean(
    user && sale.createdAt && sale.recordedByEmail && sale.recordedByEmail === user.email,
  );
  const elapsed = sale.createdAt ? Date.now() - sale.createdAt : Infinity;
  const canDelete = isOwnerOfSale && elapsed >= 0 && elapsed <= DELETE_SALE_MS;
  const minutesLeft = canDelete ? Math.max(1, Math.ceil((DELETE_SALE_MS - elapsed) / 60_000)) : 0;
  return {
    ...saleSummary(sale, pm),
    profit,
    recorded_by: sale.recordedBy,
    can_delete: canDelete,
    delete_minutes_left: minutesLeft,
    lines: sale.lines.map((l) => {
      const prod = pm.get(l.productId);
      return {
        product_id: prod && !prod.deletedAt ? prod.id : null,
        product: prod?.name || 'Product',
        quantity: l.quantity,
        price: l.price,
        amount: l.amount,
        unusual:
          l.unusual && prod
            ? whyUnusual(l.quantity, l.price, prod.usualQty, prod.usualPrice)
            : null,
      };
    }),
  };
}

export function getPerformance(shop, { days = 364, groupBy = 'category' } = {}) {
  const last = asOfDay(shop);
  const first = days === 'all' ? '1900-01-01' : shiftDays(last, -(Number(days || YEAR_DAYS) - 1));
  const cm = catMap(shop);
  const pm = prodMap(shop);
  const byGroup = new Map();
  let firstSale = null;

  for (const sale of shop.sales) {
    if (sale.date < first) continue;
    if (!firstSale || sale.date < firstSale) firstSale = sale.date;
    const seenGroups = new Set();
    for (const line of sale.lines) {
      const prod = pm.get(line.productId);
      if (!prod) continue;
      const cat = cm.get(prod.categoryId);
      let key;
      let label;
      let style = cat?.style ?? 0;
      if (groupBy === 'customer') {
        key = sale.customer || 'Walk-in';
        label = key;
        style = 3;
      } else if (groupBy === 'product') {
        key = String(prod.id);
        label = prod.name;
      } else {
        key = String(cat?.id ?? 0);
        label = cat?.name || 'Uncategorised';
      }
      let cur = byGroup.get(key);
      if (!cur) {
        cur = {
          id: groupBy === 'category' ? Number(key) : key,
          name: label,
          style,
          sales: 0,
          known_sales: 0,
          profit: 0,
          orders: 0,
        };
        byGroup.set(key, cur);
      }
      cur.sales += line.amount;
      if (line.cost !== null && line.cost !== undefined) {
        cur.known_sales += line.amount;
        cur.profit += line.amount - line.cost;
      }
      if (!seenGroups.has(key)) {
        cur.orders += 1;
        seenGroups.add(key);
      }
    }
  }

  const pTotals = productTotals(shop, first);
  const earners = [...pTotals.entries()]
    .filter(([id, t]) => pm.get(id) && !pm.get(id).deletedAt && t.hasProfit)
    .map(([id, t]) => {
      const p = pm.get(id);
      return {
        id,
        name: p.name,
        style: cm.get(p.categoryId)?.style ?? 0,
        sales: round2(t.knownSales),
        profit: round2(t.profit),
      };
    })
    .sort((a, b) => b.profit - a.profit);

  const sortedGroups = [...byGroup.values()]
    .sort((a, b) => (groupBy === 'category' ? a.style - b.style || a.id - b.id : b.sales - a.sales))
    .slice(0, groupBy === 'category' ? 12 : 6)
    .map((c) => ({
      ...c,
      sales: round2(c.sales),
      known_sales: round2(c.known_sales),
      profit: round2(c.profit),
    }));

  return {
    first_day: firstSale,
    group_by: groupBy,
    days,
    categories: sortedGroups,
    best: earners.slice(0, 5),
    worst: earners.slice(5).slice(-5).reverse(),
  };
}

export function getReorderList(shop) {
  const asOf = asOfDay(shop);
  const expected = forecastAllProducts30(shop, asOf);
  const cm = catMap(shop);
  return shop.products
    .filter((p) => !p.deletedAt && isLow(p))
    .sort(cmpUrgency)
    .map((p) => ({
      id: p.id,
      name: p.name,
      style: cm.get(p.categoryId)?.style ?? 0,
      stock: p.stock,
      minimum: p.minimum,
      order: reorderAmount(p, expected.get(p.id) || 0),
      cost: p.cost,
    }));
}

export function getMonths(shop) {
  const last = asOfDay(shop);
  const startMonth = `${Number(last.slice(0, 4)) - 1}-${last.slice(5, 7)}-01`;
  const map = new Map();
  for (const s of shop.sales) {
    if (s.date < startMonth) continue;
    const ym = s.date.slice(0, 7);
    const cur = map.get(ym) || { month: ym, orders: 0, sales: 0 };
    cur.orders += 1;
    cur.sales = round2(cur.sales + s.total);
    map.set(ym, cur);
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export function getCustomers(shop, limit = 10) {
  const first = shiftDays(asOfDay(shop), -(YEAR_DAYS - 1));
  const map = new Map();
  for (const s of shop.sales) {
    if (s.date < first || !s.customer) continue;
    const cur = map.get(s.customer) || { name: s.customer, orders: 0, sales: 0 };
    cur.orders += 1;
    cur.sales = round2(cur.sales + s.total);
    map.set(s.customer, cur);
  }
  return [...map.values()].sort((a, b) => b.sales - a.sales).slice(0, limit);
}

export function getStockValue(shop) {
  const cm = catMap(shop);
  const groups = new Map();
  let withoutCost = 0;
  for (const p of shop.products) {
    if (p.deletedAt) continue;
    const cat = cm.get(p.categoryId);
    const name = cat?.name || 'Uncategorised';
    const cur = groups.get(p.categoryId) || { name, units: 0, value: 0 };
    cur.units += p.stock;
    cur.value += p.stock * (p.cost || 0);
    groups.set(p.categoryId, cur);
    if (p.cost === null) withoutCost += 1;
  }
  return {
    categories: [...groups.values()]
      .sort((a, b) => b.value - a.value)
      .map((g) => ({ ...g, value: round2(g.value) })),
    without_cost: withoutCost,
  };
}

export function getReports(shop) {
  const year = getPerformance(shop);
  const first = shiftDays(asOfDay(shop), -(YEAR_DAYS - 1));
  const pm = prodMap(shop);
  const pTotals = productTotals(shop, first);
  const ranked = [...pTotals.entries()]
    .filter(([id]) => pm.get(id) && !pm.get(id).deletedAt)
    .sort((a, b) => b[1].sales - a[1].sales);
  const liveCount = shop.products.filter((p) => !p.deletedAt).length;
  return {
    date: asOfDay(shop),
    products: liveCount,
    sales: round2(sum(year.categories.map((c) => c.sales))),
    known_sales: round2(sum(year.categories.map((c) => c.known_sales))),
    profit: round2(sum(year.categories.map((c) => c.profit))),
    stock: getStockValue(shop),
    reorder: getReorderList(shop),
    months: getMonths(shop),
    best: ranked.length ? pm.get(ranked[0][0]).name : null,
    slowest: ranked.length > 1 ? pm.get(ranked[ranked.length - 1][0]).name : null,
    best_products: year.best,
    worst_products: year.worst,
    customers: getCustomers(shop, 10),
  };
}

export function searchAll(shop, q) {
  const term = String(q || '')
    .trim()
    .toLowerCase();
  if (!term) return { products: [], sales: [] };
  const products = shop.products
    .filter(
      (p) =>
        !p.deletedAt && (p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term)),
    )
    .sort((a, b) => a.name.length - b.name.length)
    .slice(0, 4)
    .map((p) => ({ id: p.id, name: p.name, stock: p.stock, price: p.price }));
  const pm = prodMap(shop);
  const sales = [];
  for (let i = shop.sales.length - 1; i >= 0 && sales.length < 4; i -= 1) {
    const s = shop.sales[i];
    if (s.number.toLowerCase().includes(term) || s.customer.toLowerCase().includes(term)) {
      sales.push(saleSummary(s, pm));
    }
  }
  return { products, sales };
}
