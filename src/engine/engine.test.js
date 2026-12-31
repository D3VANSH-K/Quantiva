import { describe, expect, it } from 'vitest';

import { askAssistant } from './assistant';
import { applyEvent, emptyShopState, makeEvent, replayEvents } from './events';
import { forecastTarget } from './forecasts';
import { getOverview, getProducts, getReports } from './insights';

function makeShop() {
  const s = emptyShopState({
    id: 'shop_1',
    name: 'Test Shop',
    currency: 'INR',
    clock: '2026-12-10',
  });
  applyEvent(
    s,
    makeEvent('shop_1', 'product.add', {
      name: 'Desk lamp',
      category: 'Lights',
      price: 500,
      cost: 300,
      stock: 5,
      minimum: 3,
    }),
  );
  return s;
}

describe('conflict-safe event slips', () => {
  it('replays concurrent sales and flags oversell conflicts without losing data', () => {
    const base = makeShop();
    const e1 = makeEvent(
      'shop_1',
      'sale.record',
      { productId: 1, quantity: 4, date: '2026-12-10', customer: 'Asha' },
      { name: 'Staff A' },
    );
    const e2 = makeEvent(
      'shop_1',
      'sale.record',
      { productId: 1, quantity: 3, date: '2026-12-10', customer: 'Ravi' },
      { name: 'Staff B' },
    );
    const replayed = replayEvents(base, [e1, e2]);
    expect(replayed.sales).toHaveLength(2);
    expect(replayed.products[0].stock).toBe(0);
    expect(replayed.conflicts).toHaveLength(1);
    expect(replayed.conflicts[0].message).toContain('Possible double-sale');
  });

  it('tracks soft delete and restore cleanly', () => {
    const s = makeShop();
    applyEvent(s, makeEvent('shop_1', 'product.delete', { id: 1 }));
    expect(getProducts(s).items).toHaveLength(0);
    applyEvent(s, makeEvent('shop_1', 'product.restore', { id: 1 }));
    expect(getProducts(s).items).toHaveLength(1);
  });

  it('undoes a mistaken sale and restores stock cleanly', () => {
    const s = makeShop();
    const sale = applyEvent(
      s,
      makeEvent(
        'shop_1',
        'sale.record',
        { productId: 1, quantity: 3, date: '2026-12-10', customer: 'Asha' },
        { name: 'Dev', email: 'dev@example.com' },
      ),
    );
    expect(s.products[0].stock).toBe(2);
    applyEvent(
      s,
      makeEvent(
        'shop_1',
        'sale.delete',
        { id: sale.id },
        { name: 'Dev', email: 'dev@example.com' },
      ),
    );
    expect(s.sales).toHaveLength(0);
    expect(s.products[0].stock).toBe(5);
    expect(s.stockChanges.at(-1).reason).toBe('sale undone');
  });
});

describe('overview granularity', () => {
  it('groups Overview layers by day, week, month, and year', () => {
    const s = makeShop();
    applyEvent(
      s,
      makeEvent('shop_1', 'sale.record', {
        productId: 1,
        quantity: 2,
        date: '2026-12-10',
        customer: 'Asha',
      }),
    );
    for (const gran of ['day', 'week', 'month', 'year']) {
      const ov = getOverview(s, gran);
      expect(ov.granularity).toBe(gran);
      expect(ov.total).toBe(1000);
      expect(ov.layers[0].weeks.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('analytics & forecasting', () => {
  it('computes overview, reports, and fallback average on young shop', () => {
    const s = makeShop();
    applyEvent(
      s,
      makeEvent('shop_1', 'sale.record', {
        productId: 1,
        quantity: 2,
        date: '2026-12-10',
        customer: 'Asha',
      }),
    );
    const ov = getOverview(s);
    expect(ov.total).toBe(1000);
    const rep = getReports(s);
    expect(rep.profit).toBe(400);
    const fc = forecastTarget(s, '2026-12-10', { scope: 'shop', days: 14 });
    expect(fc.method).toBe('average');
    expect(fc.expected).toBeGreaterThan(0);
  });

  it('supports day, week, month, year, customer, category, and revenue granularities', () => {
    const s = makeShop();
    applyEvent(
      s,
      makeEvent('shop_1', 'sale.record', {
        productId: 1,
        quantity: 2,
        date: '2026-12-10',
        customer: 'Asha',
      }),
    );
    for (const granularity of ['day', 'week', 'month', 'year']) {
      const r = forecastTarget(s, '2026-12-10', {
        scope: 'shop',
        metric: 'revenue',
        days: 30,
        granularity,
      });
      expect(r.buckets.length).toBeGreaterThan(0);
      expect(r.granularity).toBe(granularity);
    }
    const cust = forecastTarget(s, '2026-12-10', { scope: 'customer', targetId: 'Asha', days: 14 });
    expect(cust.target.name).toBe('Asha');
    const cat = forecastTarget(s, '2026-12-10', { scope: 'category', targetId: 1, days: 14 });
    expect(cat.scope).toBe('category');
    const zero = forecastTarget(s, '2026-12-10', {
      scope: 'customer',
      targetId: 'Nobody',
      days: 14,
    });
    expect(zero.method).toBe('zero');
    expect(zero.expected).toBe(0);
  });

  it('treats dormant products (no sales in 42 days) honestly as zero', () => {
    const s = makeShop();
    applyEvent(
      s,
      makeEvent('shop_1', 'sale.record', {
        productId: 1,
        quantity: 4,
        date: '2026-08-01',
        customer: 'Asha',
      }),
    );
    const dormant = forecastTarget(s, '2026-12-10', { scope: 'product', targetId: 1, days: 14 });
    expect(dormant.method).toBe('dormant');
    expect(dormant.expected).toBe(0);
  });

  it('backtests uploaded shops on their own history instead of borrowing sample accuracy', () => {
    const s = emptyShopState({
      id: 'own_1',
      name: 'Own Shop',
      currency: 'INR',
      clock: '2026-12-10',
    });
    applyEvent(
      s,
      makeEvent('own_1', 'product.add', {
        name: 'Tea',
        category: 'Drinks',
        price: 100,
        cost: 50,
        stock: 5000,
        minimum: 10,
      }),
    );
    for (let i = 150; i >= 0; i -= 1) {
      const d = new Date(Date.parse('2026-12-10T00:00:00Z') - i * 86_400_000)
        .toISOString()
        .slice(0, 10);
      applyEvent(
        s,
        makeEvent('own_1', 'sale.record', {
          productId: 1,
          quantity: 5,
          date: d,
          customer: 'Walk-in',
        }),
      );
    }
    const fc = forecastTarget(s, '2026-12-10', { scope: 'shop', days: 14 });
    expect(fc.method).toBe('model');
    expect(fc.accuracy_source).toBe('shop_backtest');
    expect(fc.accuracy).toBeGreaterThan(0.9);
  });
});

describe('upgraded assistant', () => {
  it('handles greetings, thanks, off-topic questions, and shop lookups', async () => {
    const s = makeShop();
    applyEvent(
      s,
      makeEvent('shop_1', 'sale.record', {
        productId: 1,
        quantity: 2,
        date: '2026-12-10',
        customer: 'Asha',
      }),
    );

    const hi = await askAssistant(s, 'Hello');
    expect(hi.text).toMatch(/hello/i);

    const thx = await askAssistant(s, 'Thanks!');
    expect(thx.text).toMatch(/help/i);

    const off = await askAssistant(s, 'What is the weather on Mars?');
    expect(off.text).toMatch(/only know about your shop/i);

    const low = await askAssistant(s, 'Show products with stock less than 10');
    expect(low.table.rows).toHaveLength(1);
    expect(low.sql).toContain('stock < 10');

    const who = await askAssistant(s, 'Who are my biggest customers?');
    expect(who.text).toContain('Asha');
  });
});
