/** Builds the real Demo shop directly from public/sample/sample.json (zero server). */

import { emptyShopState } from './events';
import { isUnusualLine } from './forecasts';
import { round2 } from './utils';

export const DEMO_SHOP_ID = 'demo_sample';

export async function loadSampleShop() {
  const base = import.meta.env.BASE_URL || '/';
  const res = await fetch(`${base}sample/sample.json`);
  if (!res.ok) throw new Error("Couldn't load the demo shop data.");
  const raw = await res.json();

  const state = emptyShopState({
    id: DEMO_SHOP_ID,
    name: raw.name || 'Demo shop',
    currency: raw.currency || 'GBP',
    isSample: true,
    clock: raw.clock,
    team: [],
  });
  state.categories = raw.categories.map((c) => ({ ...c }));
  state.nextIds.category = state.categories.length + 1;

  const prodById = new Map();
  for (const [
    id,
    sku,
    name,
    categoryId,
    price,
    cost,
    stock,
    minimum,
    usualQty,
    usualPrice,
  ] of raw.products) {
    const prod = {
      id,
      sku,
      name,
      categoryId,
      price,
      cost,
      stock,
      minimum,
      supplier: '',
      usualQty,
      usualPrice,
      deletedAt: null,
    };
    state.products.push(prod);
    prodById.set(id, prod);
  }
  state.nextIds.product = raw.products.length + 1;

  let saleId = 1;
  for (const [number, dateIdx, custIdx, lines] of raw.sales) {
    const date = raw.dates[dateIdx];
    const customer = custIdx ? raw.customers[custIdx - 1] : '';
    let total = 0;
    let anyOdd = false;
    const outLines = lines.map(([productId, quantity, price]) => {
      const prod = prodById.get(productId);
      const amount = round2(quantity * price);
      total += amount;
      const unusual = prod ? isUnusualLine(quantity, price, prod.usualQty, prod.usualPrice) : false;
      if (unusual) anyOdd = true;
      return {
        productId,
        quantity,
        price,
        amount,
        cost: prod?.cost === null || prod?.cost === undefined ? null : round2(prod.cost * quantity),
        unusual,
      };
    });
    state.sales.push({
      id: saleId++,
      number,
      date,
      customer,
      total: round2(total),
      unusual: anyOdd,
      recordedBy: '',
      lines: outLines,
    });
  }
  state.nextIds.sale = saleId;
  return state;
}
