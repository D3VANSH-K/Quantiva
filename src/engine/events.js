/**
 * Append-only conflict-safe event replay engine for Quantiva.
 *
 * Every user change becomes an immutable "slip" (event). Because nobody overwrites
 * anyone else's slip, multiple teammates can work on the same Google Drive shop folder
 * simultaneously. When synced, slips replay in timestamp order on top of the latest
 * save point. If two people ever sell the last item at the exact same moment, both
 * slips stay and a clear conflict notice is recorded for a manager to resolve.
 */

import { isUnusualLine } from './forecasts';
import { hashText, median, round2, round4, uid } from './utils';

export function emptyShopState(meta) {
  return {
    id: meta.id,
    name: meta.name,
    currency: meta.currency || 'INR',
    isSample: Boolean(meta.isSample),
    clock: meta.clock || null,
    ownerEmail: meta.ownerEmail || '',
    driveFolderId: meta.driveFolderId || null,
    inviteCode: meta.inviteCode || '',
    team: meta.team || [], // [{ email, name, role: 'admin'|'manager'|'staff', addedAt }]
    categories: [], // [{ id, name, style }]
    products: [], // [{ id, sku, name, categoryId, price, cost, stock, minimum, supplier, usualQty, usualPrice, deletedAt }]
    stockChanges: [], // [{ productId, change, stockAfter, reason, by, at }]
    sales: [], // [{ id, number, date, customer, total, unusual, recordedBy, lines: [...] }]
    conflicts: [], // [{ id, productId, productName, at, message, by }]
    nextIds: { category: 1, product: 1, sale: 1, invoice: 1001, sku: 1001 },
    revision: 0,
  };
}

export function cloneState(state) {
  return structuredClone(state);
}

function getOrCreateCategory(state, name) {
  const clean =
    String(name || 'Uncategorised')
      .trim()
      .slice(0, 60) || 'Uncategorised';
  const existing = state.categories.find((c) => c.name.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  const cat = {
    id: state.nextIds.category++,
    name: clean,
    style: Math.min(state.categories.length, 5),
  };
  state.categories.push(cat);
  return cat;
}

function updateUsual(state, product) {
  const recent = [];
  for (let i = state.sales.length - 1; i >= 0 && recent.length < 200; i -= 1) {
    for (const l of state.sales[i].lines) {
      if (l.productId === product.id) recent.push(l);
    }
  }
  if (recent.length >= 10) {
    product.usualQty = round2(median(recent.map((l) => l.quantity)));
    product.usualPrice = round4(median(recent.map((l) => l.price)));
  }
}

export function makeEvent(shopId, type, payload, actor = {}) {
  return {
    id: uid('ev'),
    shopId,
    ts: Date.now(),
    by: actor.name || 'Owner',
    email: actor.email || '',
    type,
    payload,
  };
}

/** Mutates `state` in place by applying one event slip deterministically. */
export function applyEvent(state, ev) {
  const { type, payload, by, ts } = ev;
  const at = new Date(ts).toISOString();
  state.revision = (state.revision || 0) + 1;

  if (type === 'product.add') {
    const cat = getOrCreateCategory(state, payload.category);
    const id = payload.id || state.nextIds.product++;
    if (id >= state.nextIds.product) state.nextIds.product = id + 1;
    const sku = payload.sku || `SKU-${state.nextIds.sku++}`;
    const stock = Math.max(0, Number(payload.stock || 0));
    const prod = {
      id,
      sku,
      name: String(payload.name).trim(),
      categoryId: cat.id,
      price: round2(payload.price),
      cost:
        payload.cost === null || payload.cost === undefined || payload.cost === ''
          ? null
          : round2(payload.cost),
      stock,
      minimum: Math.max(0, Math.round(Number(payload.minimum || 0))),
      supplier: String(payload.supplier || '').trim(),
      usualQty: null,
      usualPrice: null,
      deletedAt: null,
    };
    state.products.push(prod);
    if (stock > 0) {
      state.stockChanges.push({
        productId: id,
        change: stock,
        stockAfter: stock,
        reason: 'added',
        by,
        at,
      });
    }
    return prod;
  }

  if (type === 'product.edit') {
    const prod = state.products.find((p) => p.id === Number(payload.id));
    if (!prod) return null;
    const cat = getOrCreateCategory(state, payload.category);
    prod.name = String(payload.name).trim();
    prod.categoryId = cat.id;
    prod.price = round2(payload.price);
    prod.cost =
      payload.cost === null || payload.cost === undefined || payload.cost === ''
        ? null
        : round2(payload.cost);
    prod.minimum = Math.max(0, Math.round(Number(payload.minimum || 0)));
    prod.supplier = String(payload.supplier || '').trim();
    return prod;
  }

  if (type === 'product.delete') {
    const prod = state.products.find((p) => p.id === Number(payload.id));
    if (prod) prod.deletedAt = at;
    return prod;
  }

  if (type === 'product.restore') {
    const prod = state.products.find((p) => p.id === Number(payload.id));
    if (prod) prod.deletedAt = null;
    return prod;
  }

  if (type === 'stock.change') {
    const prod = state.products.find((p) => p.id === Number(payload.id));
    if (!prod) return null;
    const delta =
      payload.count !== undefined && payload.count !== null
        ? Number(payload.count) - prod.stock
        : Number(payload.change || 0);
    if (delta === 0) return prod;
    const reason =
      payload.count !== undefined && payload.count !== null
        ? 'counted'
        : delta > 0
          ? 'added'
          : 'removed';
    if (prod.stock + delta < 0) {
      state.conflicts.push({
        id: uid('cf'),
        productId: prod.id,
        productName: prod.name,
        at,
        by,
        message: `${by} tried to take ${Math.abs(delta)} when only ${prod.stock} were left.`,
      });
      prod.stock = 0;
    } else {
      prod.stock += delta;
    }
    state.stockChanges.push({
      productId: prod.id,
      change: delta,
      stockAfter: prod.stock,
      reason,
      by,
      at,
    });
    return prod;
  }

  if (type === 'sale.record') {
    const prod = state.products.find((p) => p.id === Number(payload.productId));
    if (!prod) return null;
    const qty = Math.max(1, Math.round(Number(payload.quantity || 1)));
    if (prod.stock < qty) {
      state.conflicts.push({
        id: uid('cf'),
        productId: prod.id,
        productName: prod.name,
        at,
        by,
        message: `Possible double-sale: ${by} recorded ${qty} sold when only ${prod.stock} were left. Check the shelf count.`,
      });
      prod.stock = 0;
    } else {
      prod.stock -= qty;
    }
    const price = round4((prod.price * (100 - Number(payload.discount || 0))) / 100);
    const amount = round2(price * qty);
    const unusual = isUnusualLine(qty, price, prod.usualQty, prod.usualPrice);
    const number = String(payload.number || state.nextIds.invoice++);
    const sale = {
      id: payload.id || state.nextIds.sale++,
      number,
      date: payload.date,
      customer: String(payload.customer || '').trim(),
      total: amount,
      unusual,
      recordedBy: by,
      recordedByEmail: ev.email || '',
      createdAt: ts,
      lines: [
        {
          productId: prod.id,
          quantity: qty,
          price,
          amount,
          cost: prod.cost === null ? null : round2(prod.cost * qty),
          unusual,
        },
      ],
    };
    state.sales.push(sale);
    state.stockChanges.push({
      productId: prod.id,
      change: -qty,
      stockAfter: prod.stock,
      reason: 'sold',
      by,
      at,
    });
    updateUsual(state, prod);
    return sale;
  }

  if (type === 'sale.delete') {
    const idx = state.sales.findIndex((s) => s.id === Number(payload.id));
    if (idx < 0) return null;
    const [removed] = state.sales.splice(idx, 1);
    for (const line of removed.lines) {
      const prod = state.products.find((p) => p.id === line.productId);
      if (prod) {
        prod.stock += line.quantity;
        state.stockChanges.push({
          productId: prod.id,
          change: line.quantity,
          stockAfter: prod.stock,
          reason: 'sale undone',
          by,
          at,
        });
        updateUsual(state, prod);
      }
    }
    return removed;
  }

  if (type === 'import.products') {
    let added = 0;
    let updated = 0;
    for (const row of payload.rows) {
      const skuKey = (row.sku || '').toLowerCase();
      const nameKey = (row.name || '').toLowerCase();
      let prod = state.products.find(
        (p) => (skuKey && p.sku.toLowerCase() === skuKey) || p.name.toLowerCase() === nameKey,
      );
      const cat = getOrCreateCategory(state, row.category || 'Uncategorised');
      if (!prod) {
        prod = {
          id: state.nextIds.product++,
          sku: row.sku || `SKU-${state.nextIds.sku++}`,
          name: row.name,
          categoryId: cat.id,
          price: round2(row.price),
          cost: row.cost ?? null,
          stock: Math.max(0, Math.round(row.stock ?? 0)),
          minimum: Math.max(0, Math.round(row.minimum ?? 0)),
          supplier: row.supplier || '',
          usualQty: null,
          usualPrice: null,
          deletedAt: null,
        };
        state.products.push(prod);
        added += 1;
        if (prod.stock > 0) {
          state.stockChanges.push({
            productId: prod.id,
            change: prod.stock,
            stockAfter: prod.stock,
            reason: 'imported',
            by,
            at,
          });
        }
      } else {
        prod.deletedAt = null;
        prod.name = row.name;
        prod.price = round2(row.price);
        if (row.category) prod.categoryId = cat.id;
        if (row.cost !== null && row.cost !== undefined) prod.cost = round2(row.cost);
        if (row.minimum !== null && row.minimum !== undefined)
          prod.minimum = Math.max(0, Math.round(row.minimum));
        if (row.supplier) prod.supplier = row.supplier;
        if (row.stock !== null && row.stock !== undefined) {
          const before = prod.stock;
          prod.stock = Math.max(0, Math.round(row.stock));
          if (prod.stock !== before) {
            state.stockChanges.push({
              productId: prod.id,
              change: prod.stock - before,
              stockAfter: prod.stock,
              reason: 'imported',
              by,
              at,
            });
          }
        }
        updated += 1;
      }
    }
    return { added, updated };
  }

  if (type === 'import.sales') {
    const existingNums = new Set(state.sales.map((s) => s.number));
    const seen = new Map();
    const groups = new Map();
    let newProducts = 0;

    for (const row of payload.rows) {
      const skuKey = (row.sku || '').toLowerCase();
      const nameKey = (row.name || '').toLowerCase();
      let prod = state.products.find(
        (p) =>
          (skuKey && p.sku.toLowerCase() === skuKey) ||
          (nameKey && p.name.toLowerCase() === nameKey),
      );
      if (!prod) {
        const cat = getOrCreateCategory(state, row.category || 'Uncategorised');
        const unitPrice = round2(row.total / row.quantity);
        prod = {
          id: state.nextIds.product++,
          sku: row.sku || `SKU-${state.nextIds.sku++}`,
          name: (row.name || row.sku).slice(0, 160),
          categoryId: cat.id,
          price: unitPrice,
          cost: row.cost ?? null,
          stock: 0,
          minimum: 0,
          supplier: '',
          usualQty: null,
          usualPrice: null,
          deletedAt: null,
        };
        state.products.push(prod);
        newProducts += 1;
      }

      let invNum = row.invoice ? String(row.invoice).slice(0, 40) : '';
      if (!invNum) {
        const sig = `${row.date}|${row.customer || ''}|${prod.name}|${row.quantity}|${row.total}`;
        const n = (seen.get(sig) || 0) + 1;
        seen.set(sig, n);
        invNum = `F${hashText(`${sig}|${n}`).slice(0, 12)}`;
      }
      if (!groups.has(invNum)) {
        groups.set(invNum, {
          number: invNum,
          date: row.date,
          customer: row.customer || '',
          lines: [],
        });
      }
      const price = round4(row.total / row.quantity);
      const costUnit = row.cost !== null && row.cost !== undefined ? row.cost : prod.cost;
      groups.get(invNum).lines.push({
        productId: prod.id,
        quantity: row.quantity,
        price,
        amount: round2(row.total),
        cost: costUnit === null ? null : round2(costUnit * row.quantity),
        unusual: false,
      });
    }

    let added = 0;
    let alreadyHere = 0;
    const touched = new Set();
    for (const [invNum, g] of groups.entries()) {
      if (existingNums.has(invNum)) {
        alreadyHere += 1;
        continue;
      }
      const sale = {
        id: state.nextIds.sale++,
        number: invNum,
        date: g.date,
        customer: g.customer,
        total: round2(g.lines.reduce((s, l) => s + l.amount, 0)),
        unusual: false,
        recordedBy: by,
        lines: g.lines,
      };
      state.sales.push(sale);
      for (const l of g.lines) touched.add(l.productId);
      added += 1;
    }
    for (const pid of touched) {
      const prod = state.products.find((p) => p.id === pid);
      if (prod) updateUsual(state, prod);
    }
    return { added, alreadyHere, newProducts };
  }

  if (type === 'team.add') {
    const email = String(payload.email || '')
      .trim()
      .toLowerCase();
    if (!email) return null;
    const existing = state.team.find((m) => m.email === email);
    if (existing) {
      existing.role = payload.role || existing.role;
      existing.name = payload.name || existing.name;
    } else {
      state.team.push({
        id: uid('u'),
        email,
        name: payload.name || email.split('@')[0],
        role: payload.role || 'staff',
        addedAt: at,
      });
    }
    return state.team;
  }

  if (type === 'team.role') {
    const m = state.team.find((x) => x.email === payload.email || x.id === payload.id);
    if (m && m.email !== state.ownerEmail) m.role = payload.role;
    return m;
  }

  if (type === 'team.remove') {
    state.team = state.team.filter((x) => x.email !== payload.email && x.id !== payload.id);
    return state.team;
  }

  if (type === 'conflict.resolve') {
    state.conflicts = state.conflicts.filter((c) => c.id !== payload.id);
    return state.conflicts;
  }

  return null;
}

export function replayEvents(baseState, events) {
  const state = cloneState(baseState);
  const sorted = [...events].sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));
  for (const ev of sorted) applyEvent(state, ev);
  return state;
}
