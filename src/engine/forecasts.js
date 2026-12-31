/**
 * Browser-native forecasting & anomaly engine powered by exported Quantiva model parameters.
 *
 * Supports:
 * - Scopes: whole shop, category, individual product, or specific customer
 * - Metrics: units or revenue
 * - Horizons: 7, 14, 30, 84 (12 weeks), or 365 (12 months) days
 * - Bucket granularities: day, week, month, or year
 * - Stress-tested safeguards: NaN/negative clamping, <91d average fallback, dormant-product decay
 */

import modelBundle from '../data/forecast-model.json';
import { diffDays, shiftDays, sum } from './utils';

export const MIN_HISTORY = 91;
export const YEAR_DAYS = 364;
const MAX_HISTORY = 800; // supports multi-year history cleanly

const MODEL_PARAMS = modelBundle.models;
const EVALUATION = modelBundle.evaluation;
const ANOMALY = modelBundle.anomaly;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function sanitize(v) {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function ewma(series, alpha) {
  if (!series.length) return 0;
  let num = 0;
  let den = 0;
  let w = 1;
  for (let i = series.length - 1; i >= 0; i -= 1) {
    num += sanitize(series[i]) * w;
    den += w;
    w *= 1 - alpha;
  }
  return den ? num / den : 0;
}

function seasonalLift(shopSeries, horizon, shrink) {
  const n = shopSeries.length;
  const yr = n - YEAR_DAYS;
  if (yr < 14 || shrink <= 0) return 1;
  const span = Math.min(horizon, 30);
  const slice = shopSeries.slice(yr, Math.min(n, yr + span));
  if (slice.length < Math.min(span, 7)) return 1;
  const totYr = sum(slice) * (span / slice.length);
  const preStart = Math.max(0, yr - 56);
  const pre = shopSeries.slice(preStart, yr);
  const preMean = pre.length ? sum(pre) / pre.length : 0;
  if (preMean <= 0) return 1;
  const raw = clamp(totYr / (preMean * span), 0.65, 2.0);
  return 1 + shrink * (raw - 1);
}

function firstBusyOffset(series) {
  for (let i = 0; i < series.length; i += 1) {
    if (sanitize(series[i]) > 0) return series.length - i;
  }
  return 0;
}

export function isUnusualLine(quantity, price, usualQty, usualPrice) {
  if (!usualQty || !usualPrice) return false;
  const logQ = Math.abs(Math.log(Math.max(quantity, 0.01) / Math.max(usualQty, 1)));
  const logP = Math.abs(Math.log(Math.max(price, 0.01) / Math.max(usualPrice, 0.01)));
  return logQ >= ANOMALY.abs_log_qty_threshold || logP >= ANOMALY.abs_log_price_threshold;
}

export function whyUnusual(quantity, price, usualQty, usualPrice) {
  if (usualQty && quantity >= usualQty * 2) return `People usually buy ${usualQty} at a time.`;
  if (usualPrice && price > usualPrice * 1.25) return 'The price was much higher than usual.';
  if (usualPrice && price < usualPrice * 0.75) return 'The price was much lower than usual.';
  return 'This combination of quantity and price is rare for this product.';
}

/** Group a daily array ending at `asOfDay` into day / week / month / year buckets. */
export function bucketSeries(daily, asOfDay, granularity) {
  const n = daily.length;
  if (granularity === 'day') {
    const start = Math.max(0, n - 56);
    const out = [];
    for (let i = start; i < n; i += 1) {
      const day = shiftDays(asOfDay, i - (n - 1));
      out.push({ key: day, label: day, value: Math.round(sanitize(daily[i])) });
    }
    return out;
  }
  if (granularity === 'week') {
    const map = new Map();
    const start = Math.max(0, n - 182);
    for (let i = start; i < n; i += 1) {
      const weekIdx = Math.floor((n - 1 - i) / 7);
      const weekStart = shiftDays(asOfDay, -(weekIdx * 7 + 6));
      map.set(weekStart, (map.get(weekStart) || 0) + sanitize(daily[i]));
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, value]) => ({ key, label: key, value: Math.round(value) }));
  }
  if (granularity === 'month') {
    const map = new Map();
    for (let i = 0; i < n; i += 1) {
      if (sanitize(daily[i]) === 0 && map.size === 0) continue;
      const day = shiftDays(asOfDay, i - (n - 1));
      const ym = day.slice(0, 7);
      map.set(ym, (map.get(ym) || 0) + sanitize(daily[i]));
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-18)
      .map(([key, value]) => ({ key, label: `${key}-01`, value: Math.round(value) }));
  }
  // year
  const map = new Map();
  for (let i = 0; i < n; i += 1) {
    if (sanitize(daily[i]) === 0 && map.size === 0) continue;
    const day = shiftDays(asOfDay, i - (n - 1));
    const yr = day.slice(0, 4);
    map.set(yr, (map.get(yr) || 0) + sanitize(daily[i]));
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, value]) => ({ key, label: `${key}-01-01`, value: Math.round(value) }));
}

export function buildDailyMatrix(shop, asOfDay) {
  let earliest = asOfDay;
  for (const s of shop.sales) {
    if (s.date < earliest) earliest = s.date;
  }
  const span = clamp(diffDays(earliest, asOfDay) + 1, MIN_HISTORY, MAX_HISTORY);
  const firstDay = shiftDays(asOfDay, -(span - 1));
  const shopUnits = new Float64Array(span);
  const shopRevenue = new Float64Array(span);
  const byProduct = new Map();
  const byProductRev = new Map();
  const byCategory = new Map();
  const catRevenue = new Map();
  const byCustomer = new Map();
  const byCustomerRev = new Map();

  for (const p of shop.products) {
    if (!p.deletedAt) {
      byProduct.set(p.id, new Float64Array(span));
      byProductRev.set(p.id, new Float64Array(span));
    }
  }
  for (const c of shop.categories) {
    byCategory.set(c.id, new Float64Array(span));
    catRevenue.set(c.id, new Float64Array(span));
  }
  const prodCat = new Map(shop.products.map((p) => [p.id, p.categoryId]));

  for (const sale of shop.sales) {
    const idx = diffDays(firstDay, sale.date);
    if (idx < 0 || idx >= span) continue;
    const cust = sale.customer || '';
    if (cust && !byCustomer.has(cust)) {
      byCustomer.set(cust, new Float64Array(span));
      byCustomerRev.set(cust, new Float64Array(span));
    }
    for (const line of sale.lines) {
      const q = sanitize(line.quantity);
      const a = sanitize(line.amount);
      shopUnits[idx] += q;
      shopRevenue[idx] += a;
      const pArr = byProduct.get(line.productId);
      if (pArr) pArr[idx] += q;
      const prArr = byProductRev.get(line.productId);
      if (prArr) prArr[idx] += a;
      const cid = prodCat.get(line.productId);
      if (cid !== undefined) {
        const cArr = byCategory.get(cid);
        if (cArr) cArr[idx] += q;
        const crArr = catRevenue.get(cid);
        if (crArr) crArr[idx] += a;
      }
      if (cust) {
        byCustomer.get(cust)[idx] += q;
        byCustomerRev.get(cust)[idx] += a;
      }
    }
  }
  return {
    firstDay,
    span,
    asOfDay,
    shopUnits,
    shopRevenue,
    byProduct,
    byProductRev,
    byCategory,
    catRevenue,
    byCustomer,
    byCustomerRev,
  };
}

function liveBacktest(series, refShop, cfg, horizon) {
  // Run up to 3 honest non-overlapping rolling origin checks directly on this shop's own history.
  const n = series.length;
  const maxOrigins = 3;
  let modErr = 0;
  let baseErr = 0;
  let actualSum = 0;
  let checks = 0;
  for (let k = 1; k <= maxOrigins; k += 1) {
    const endIdx = n - (k - 1) * horizon;
    const cut = endIdx - horizon;
    if (cut < MIN_HISTORY) break;
    const past = series.slice(0, cut);
    const pastRef = refShop.slice(0, cut);
    if (firstBusyOffset(pastRef) < MIN_HISTORY) break;
    const actual = sum(series.slice(cut, endIdx));
    const predMod = Math.max(
      0,
      ewma(past.slice(-cfg.window_days), cfg.alpha) *
        seasonalLift(pastRef, horizon, cfg.seasonal_shrink) *
        horizon,
    );
    const baseWindow = past.slice(Math.max(0, past.length - 56));
    const predBase = (sum(baseWindow) / Math.max(1, baseWindow.length)) * horizon;
    modErr += Math.abs(actual - predMod);
    baseErr += Math.abs(actual - predBase);
    actualSum += actual;
    checks += 1;
  }
  if (!checks || actualSum <= 0) return null;
  const modWape = modErr / actualSum;
  const baseWape = baseErr / actualSum;
  return {
    checks,
    wape: modWape,
    accuracy: Math.max(0, Math.min(1, 1 - modWape)),
    baseline_accuracy: Math.max(0, Math.min(1, 1 - baseWape)),
  };
}

function predictSeries(series, refShop, modelKey, days, granularity, asOfDay, isSample = false) {
  const cfg = MODEL_PARAMS[modelKey] || MODEL_PARAMS.product_units;
  const knownDays = firstBusyOffset(refShop);
  const window = series.slice(Math.max(0, series.length - cfg.window_days));
  const recent42 = sum(series.slice(Math.max(0, series.length - 42)));
  let expected;
  let method;
  let note = '';

  if (sum(series) === 0) {
    expected = 0;
    method = 'zero';
    note = 'No sales recorded for this selection yet.';
  } else if (recent42 === 0 && modelKey === 'product_units') {
    expected = 0;
    method = 'dormant';
    note = 'No sales in the last 6 weeks — treated as dormant until demand returns.';
  } else if (knownDays < MIN_HISTORY) {
    const avgLen = Math.max(1, Math.min(knownDays || 1, 56));
    const tail = series.slice(series.length - avgLen);
    expected = (sum(tail) / avgLen) * days;
    method = 'average';
  } else {
    const base = ewma(window, cfg.alpha);
    const lift = seasonalLift(refShop, days, cfg.seasonal_shrink);
    expected = Math.max(0, base * lift * days);
    method = 'model';
  }

  const multKey = days <= 7 ? '7' : days <= 14 ? '14' : '30';
  const mult = cfg.range_multipliers[multKey] || { low: 0.65, high: 1.45 };
  // Widen range modestly for longer horizons (12 weeks / 12 months)
  const stretch = days > 30 ? Math.min(1.35, 1 + (days - 30) / 1000) : 1;
  const low = method === 'model' ? Math.max(0, Math.round(expected * (mult.low / stretch))) : null;
  const high =
    method === 'model'
      ? Math.max(Math.round(expected), Math.round(expected * (mult.high * stretch)))
      : null;

  let check = null;
  if (days <= 30 && series.length > days + MIN_HISTORY) {
    const pastSeries = series.slice(0, series.length - days);
    const pastRef = refShop.slice(0, refShop.length - days);
    if (firstBusyOffset(pastRef) >= MIN_HISTORY && sum(pastSeries.slice(-MIN_HISTORY)) > 0) {
      const pBase = ewma(pastSeries.slice(-cfg.window_days), cfg.alpha);
      const pLift = seasonalLift(pastRef, days, cfg.seasonal_shrink);
      check = {
        expected: Math.round(Math.max(0, pBase * pLift * days)),
        sold: Math.round(sum(series.slice(series.length - days))),
      };
    }
  }

  // Honest accuracy: only use the exported Online Retail II hold-out score on the sample shop.
  // For any user-uploaded shop, run a real live rolling backtest on that shop's own history!
  let accuracy = null;
  let baselineAccuracy = null;
  let usualError = 0.25;
  let accuracySource = 'none';
  if (days <= 30 && method === 'model') {
    if (isSample) {
      const evalRow = EVALUATION.results[modelKey]?.[multKey];
      if (evalRow) {
        accuracy = evalRow.model_accuracy;
        baselineAccuracy = evalRow.baseline_8wk_accuracy;
        usualError = evalRow.model_wape;
        accuracySource = 'sample_holdout';
      }
    } else {
      const bt = liveBacktest(series, refShop, cfg, days);
      if (bt) {
        accuracy = bt.accuracy;
        baselineAccuracy = bt.baseline_accuracy;
        usualError = bt.wape;
        accuracySource = 'shop_backtest';
      }
    }
  }
  const buckets = bucketSeries(series, asOfDay, granularity);
  return {
    days,
    granularity,
    expected: Math.round(expected),
    low,
    high,
    method,
    note,
    buckets,
    history: Array.from(series.slice(Math.max(0, series.length - 56)), (v) =>
      Math.round(sanitize(v)),
    ),
    check,
    usual_error: usualError,
    accuracy,
    baseline_accuracy: baselineAccuracy,
    accuracy_source: accuracySource,
  };
}

export function forecastTarget(
  shop,
  asOfDay,
  { scope = 'shop', targetId = null, days = 14, metric = 'units', granularity = 'day' },
) {
  const mat = buildDailyMatrix(shop, asOfDay);
  const safeDays = clamp(Number(days) || 14, 7, 365);
  const gran = ['day', 'week', 'month', 'year'].includes(granularity) ? granularity : 'day';
  const met = metric === 'revenue' ? 'revenue' : 'units';
  const isSample = Boolean(shop.isSample);

  if (scope === 'shop') {
    const series = met === 'revenue' ? mat.shopRevenue : mat.shopUnits;
    const key = met === 'revenue' ? 'shop_revenue' : 'shop_units';
    return {
      ...predictSeries(series, series, key, safeDays, gran, asOfDay, isSample),
      last_day: asOfDay,
      scope: 'shop',
      metric: met,
      target: { id: 'all', name: 'All products', style: 0, stock: null, minimum: null },
    };
  }
  if (scope === 'category') {
    const cat = shop.categories.find((c) => c.id === Number(targetId));
    const series =
      (met === 'revenue' ? mat.catRevenue : mat.byCategory).get(Number(targetId)) ||
      new Float64Array(mat.span);
    const ref = met === 'revenue' ? mat.shopRevenue : mat.shopUnits;
    const key = met === 'revenue' ? 'category_revenue' : 'category_units';
    return {
      ...predictSeries(series, ref, key, safeDays, gran, asOfDay, isSample),
      last_day: asOfDay,
      scope: 'category',
      metric: met,
      target: {
        id: cat?.id,
        name: cat?.name || 'Category',
        style: cat?.style ?? 1,
        stock: null,
        minimum: null,
      },
    };
  }
  if (scope === 'customer') {
    const name = String(targetId || '');
    const series =
      (met === 'revenue' ? mat.byCustomerRev : mat.byCustomer).get(name) ||
      new Float64Array(mat.span);
    const ref = met === 'revenue' ? mat.shopRevenue : mat.shopUnits;
    return {
      ...predictSeries(series, ref, 'product_units', safeDays, gran, asOfDay, false),
      last_day: asOfDay,
      scope: 'customer',
      metric: met,
      target: { id: name, name: name || 'Customer', style: 3, stock: null, minimum: null },
    };
  }
  const prod = shop.products.find((p) => p.id === Number(targetId));
  const series =
    (met === 'revenue' ? mat.byProductRev : mat.byProduct).get(Number(targetId)) ||
    new Float64Array(mat.span);
  const style = prod ? (shop.categories.find((c) => c.id === prod.categoryId)?.style ?? 0) : 0;
  return {
    ...predictSeries(series, mat.shopUnits, 'product_units', safeDays, gran, asOfDay, isSample),
    last_day: asOfDay,
    scope: 'product',
    metric: met,
    product: prod
      ? { id: prod.id, name: prod.name, style, stock: prod.stock, minimum: prod.minimum }
      : null,
    target: prod
      ? { id: prod.id, name: prod.name, style, stock: prod.stock, minimum: prod.minimum }
      : { id: null, name: 'Product', style: 0, stock: null, minimum: null },
  };
}

export function forecastAllProducts30(shop, asOfDay) {
  const mat = buildDailyMatrix(shop, asOfDay);
  const cfg = MODEL_PARAMS.product_units;
  const known = firstBusyOffset(mat.shopUnits);
  const lift = known >= MIN_HISTORY ? seasonalLift(mat.shopUnits, 30, cfg.seasonal_shrink) : 1;
  const out = new Map();
  for (const [pid, arr] of mat.byProduct.entries()) {
    if (sum(arr.slice(Math.max(0, arr.length - 42))) === 0) {
      out.set(pid, 0);
    } else if (known < MIN_HISTORY) {
      const avgLen = Math.max(1, Math.min(known || 1, 56));
      out.set(pid, (sum(arr.slice(arr.length - avgLen)) / avgLen) * 30);
    } else {
      out.set(pid, Math.max(0, ewma(arr.slice(-cfg.window_days), cfg.alpha) * lift * 30));
    }
  }
  return out;
}

export function productTrends(shop, asOfDay) {
  const mat = buildDailyMatrix(shop, asOfDay);
  const known = firstBusyOffset(mat.shopUnits);
  const out = new Map();
  if (known < MIN_HISTORY) return out;
  for (const [pid, arr] of mat.byProduct.entries()) {
    const last30 = sum(arr.slice(-30));
    const prev60 = sum(arr.slice(-90, -30)) / 2;
    if (last30 < 15 && prev60 < 15) continue;
    const ratio = prev60 > 0 ? last30 / prev60 : 1;
    if (ratio >= 1.25) out.set(pid, 'rising');
    else if (ratio <= 0.75) out.set(pid, 'slowing');
    else out.set(pid, 'steady');
  }
  return out;
}

export function reorderAmount(product, expected30) {
  const wanted = Math.max(expected30, product.minimum) + product.minimum;
  return Math.max(1, Math.round(wanted - product.stock));
}

export function getEvaluationSummary() {
  return EVALUATION;
}
