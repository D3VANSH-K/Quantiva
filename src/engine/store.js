/**
 * Active Quantiva workspace controller (zero server required).
 *
 * Manages:
 * - Guest demo session ("Try demo") vs Google Sign-In session
 * - Multiple shops cached in IndexedDB + synced seamlessly via Google Drive change slips
 * - Save Points (checkpoints) — create manually, auto before big imports, restore anytime
 * - Sample shop removal & restore
 * - Conflict-safe team invites (automatically shares Drive folder + assigns role)
 */

import { askAssistant, getGeminiKey, summariseReport } from './assistant';
import { deleteShopRecords, getMeta, idb, setMeta } from './db';
import {
  clearGoogleToken,
  createDriveShopFolder,
  discoverDriveShopFolders,
  getGoogleClientId,
  hasActiveToken,
  openDriveShopByFolderId,
  pullDriveSavepoints,
  pullDriveSlips,
  pushDriveSavepoint,
  pushDriveSlip,
  shareDriveFolder,
  signInWithGoogle,
  updateDriveManifest,
} from './drive';
import { applyEvent, cloneState, emptyShopState, makeEvent, replayEvents } from './events';
import { forecastTarget } from './forecasts';
import { parseImportFile, previewImport } from './importer';
import {
  DELETE_SALE_MS,
  getOneProduct,
  getOneSale,
  getOverview,
  getPerformance,
  getProducts,
  getReports,
  getSales,
  searchAll,
  shopToday,
} from './insights';
import { DEMO_SHOP_ID, loadSampleShop } from './sample';
import { inviteCode, toCsv, uid } from './utils';

const DEMO_USER = {
  id: 'demo_user',
  name: 'Demo Owner',
  email: 'demo@quantiva.app',
  role: 'admin',
  provider: 'demo',
};

let currentUser = null;
const shopsCache = new Map(); // shopId -> full state
const driveMeta = new Map(); // shopId -> { driveFolderId, slipsFolderId, savepointsFolderId, manifestFileId, seenSlipNames: Set }
let googleSampleUsers = new Set(); // emails that explicitly chose to add the sample shop
let loaded = false;

export async function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  const savedUser = await getMeta('current_user', null);
  currentUser = savedUser || null;
  googleSampleUsers = new Set(await getMeta('google_sample_users', []));
  const savedShops = await idb.getAll('shops');
  for (const s of savedShops) shopsCache.set(s.id, s);
  const savedDrive = await idb.getAll('meta');
  for (const row of savedDrive) {
    if (row.key.startsWith('drive:')) {
      const sid = row.key.slice(6);
      driveMeta.set(sid, { ...row.value, seenSlipNames: new Set(row.value.seenSlipNames || []) });
    }
  }
}

async function saveSampleUsers() {
  await setMeta('google_sample_users', [...googleSampleUsers]);
}

function visibleShopsFor(user) {
  const all = [...shopsCache.values()];
  if (!user) return [];
  if (user.provider === 'demo') return all;
  // Signed-in Google users should never inherit the guest "Try demo" shop automatically;
  // they only see shops they own/joined OR the sample shop if they explicitly chose to load it.
  return all.filter((s) => {
    if (s.isSample) return googleSampleUsers.has(user.email);
    if (!s.ownerEmail) return true;
    if (s.ownerEmail === user.email) return true;
    return (s.team || []).some((m) => m.email === user.email);
  });
}

async function persistShop(state) {
  shopsCache.set(state.id, state);
  await idb.put('shops', state);
}

async function persistDriveMeta(shopId, meta) {
  driveMeta.set(shopId, meta);
  await idb.put('meta', {
    key: `drive:${shopId}`,
    value: { ...meta, seenSlipNames: [...(meta.seenSlipNames || [])] },
  });
}

function getShop(shopId) {
  const visible = visibleShopsFor(currentUser);
  if (shopId) {
    const match = visible.find((s) => s.id === shopId);
    if (match) return match;
  }
  if (!visible.length) return null;
  return visible.find((s) => !s.isSample) || visible[0];
}

function roleInShop(user, shop) {
  if (!user) return 'staff';
  if (user.provider === 'demo' || shop?.isSample) return 'admin';
  if (!shop || !shop.ownerEmail) return 'admin';
  if (shop.ownerEmail === user.email) return 'admin';
  const entry = (shop.team || []).find((m) => m.email === user.email);
  return entry?.role || 'staff';
}

function userOut(shop) {
  if (!currentUser) return null;
  return {
    id: currentUser.id,
    name: currentUser.name,
    email: currentUser.email,
    phone: currentUser.phone || '',
    picture: currentUser.picture || '',
    provider: currentUser.provider,
    role: roleInShop(currentUser, shop),
  };
}

function shopSummary(shop) {
  let first = null;
  let last = null;
  for (const s of shop.sales) {
    if (!first || s.date < first) first = s.date;
    if (!last || s.date > last) last = s.date;
  }
  return {
    id: shop.id,
    name: shop.name,
    currency: shop.currency,
    is_sample: Boolean(shop.isSample),
    today: shopToday(shop),
    products: shop.products.filter((p) => !p.deletedAt).length,
    sales: shop.sales.length,
    first_sale: first,
    last_sale: last,
    drive_connected: Boolean(driveMeta.get(shop.id)?.driveFolderId),
    invite_code: shop.inviteCode || '',
    drive_folder_id: driveMeta.get(shop.id)?.driveFolderId || '',
    conflicts: shop.conflicts?.length || 0,
  };
}

async function recordChange(shop, type, payload) {
  const ev = makeEvent(shop.id, type, payload, currentUser || DEMO_USER);
  const res = applyEvent(shop, ev);
  await idb.put('events', ev);
  await persistShop(shop);
  const dm = driveMeta.get(shop.id);
  if (dm?.driveFolderId && hasActiveToken()) {
    try {
      await pushDriveSlip(dm, ev);
      dm.seenSlipNames.add(`slip-${ev.ts}-${ev.id}.json`);
      await persistDriveMeta(shop.id, dm);
    } catch {
      // Slip stays saved locally in IndexedDB; will appear on manual refresh/retry
    }
  }
  return res;
}

export async function createSavepoint(shopId, label, { auto = false } = {}) {
  const shop = getShop(shopId);
  if (!shop) throw new Error('No active shop.');
  const cp = {
    id: uid('cp'),
    shopId: shop.id,
    label: String(label || (auto ? 'Automatic save point' : 'Save point'))
      .trim()
      .slice(0, 80),
    auto,
    createdAt: new Date().toISOString(),
    by: currentUser?.name || 'Owner',
    productsCount: shop.products.filter((p) => !p.deletedAt).length,
    salesCount: shop.sales.length,
    snapshot: cloneState(shop),
  };
  await idb.put('savepoints', cp);
  const dm = driveMeta.get(shop.id);
  if (dm?.driveFolderId && hasActiveToken()) {
    try {
      await pushDriveSavepoint(dm, cp);
    } catch {
      // kept locally
    }
  }
  return {
    id: cp.id,
    label: cp.label,
    auto: cp.auto,
    createdAt: cp.createdAt,
    by: cp.by,
    productsCount: cp.productsCount,
    salesCount: cp.salesCount,
  };
}

export async function listSavepoints(shopId) {
  const shop = getShop(shopId);
  if (!shop) return [];
  const local = await idb.getByIndex('savepoints', 'byShop', shop.id);
  const byId = new Map(local.map((cp) => [cp.id, cp]));
  const dm = driveMeta.get(shop.id);
  if (dm?.driveFolderId && hasActiveToken()) {
    try {
      const remote = await pullDriveSavepoints(dm);
      for (const cp of remote) {
        if (!byId.has(cp.id)) {
          byId.set(cp.id, cp);
          await idb.put('savepoints', cp);
        }
      }
    } catch {
      // show local savepoints
    }
  }
  return [...byId.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(({ id, label, auto, createdAt, by, productsCount, salesCount }) => ({
      id,
      label,
      auto,
      createdAt,
      by,
      productsCount,
      salesCount,
    }));
}

export async function restoreSavepoint(shopId, cpId) {
  const shop = getShop(shopId);
  if (!shop) throw new Error('No active shop.');
  const cp = await idb.get('savepoints', cpId);
  if (!cp || cp.shopId !== shop.id) throw new Error("That save point isn't available.");
  // Create a safety save point first so even a restore can be undone!
  await createSavepoint(shop.id, `Before restoring "${cp.label}"`, { auto: true });
  const restored = cloneState(cp.snapshot);
  restored.revision = (shop.revision || 0) + 1;
  await persistShop(restored);
  return shopSummary(restored);
}

export async function deleteSavepoint(cpId) {
  await idb.del('savepoints', cpId);
}

export async function syncDriveShop(shopId) {
  const shop = getShop(shopId);
  const dm = shop && driveMeta.get(shop.id);
  if (!dm?.driveFolderId || !hasActiveToken()) {
    return { synced: false, added: 0, conflicts: shop?.conflicts?.length || 0 };
  }
  const pulled = await pullDriveSlips(dm, dm.seenSlipNames);
  if (!pulled.length) return { synced: true, added: 0, conflicts: shop.conflicts?.length || 0 };
  const localEvents = await idb.getByIndex('events', 'byShop', shop.id);
  const knownEvIds = new Set(localEvents.map((e) => e.id));
  const fresh = [];
  for (const { fileName, event } of pulled) {
    dm.seenSlipNames.add(fileName);
    if (!knownEvIds.has(event.id)) {
      await idb.put('events', event);
      knownEvIds.add(event.id);
      fresh.push(event);
    }
  }
  await persistDriveMeta(shop.id, dm);
  if (fresh.length) {
    const next = replayEvents(shop, fresh);
    await persistShop(next);
  }
  return { synced: true, added: fresh.length, conflicts: getShop(shopId).conflicts?.length || 0 };
}

export async function startDemoMode() {
  await ensureLoaded();
  currentUser = { ...DEMO_USER };
  await setMeta('current_user', currentUser);
  if (!shopsCache.has(DEMO_SHOP_ID)) {
    const sample = await loadSampleShop();
    await persistShop(sample);
  }
  return userOut(getShop(DEMO_SHOP_ID));
}

export async function startGoogleSignIn() {
  await ensureLoaded();
  const profile = await signInWithGoogle();
  currentUser = { ...profile, role: 'admin' };
  await setMeta('current_user', currentUser);
  // Discover existing Quantiva shop folders in their Google Drive
  try {
    const remoteShops = await discoverDriveShopFolders();
    for (const r of remoteShops) {
      if (!shopsCache.has(r.id)) {
        const s = emptyShopState(r);
        await persistShop(s);
      }
      if (!driveMeta.has(r.id)) {
        await persistDriveMeta(r.id, {
          driveFolderId: r.driveFolderId,
          slipsFolderId: r.slipsFolderId,
          savepointsFolderId: r.savepointsFolderId,
          manifestFileId: r.manifestFileId,
          seenSlipNames: new Set(),
        });
      }
      await syncDriveShop(r.id);
    }
  } catch {
    // Drive discovery is optional if offline
  }
  return userOut(getShop(null));
}

export async function joinShopByInvite(rawCodeOrFolderId, codeInput = '') {
  await ensureLoaded();
  if (!currentUser || currentUser.provider !== 'google') {
    throw new Error('Sign in with Google first to join a shared shop.');
  }
  const folderId = String(rawCodeOrFolderId || '').trim();
  const code = String(codeInput || '')
    .trim()
    .toUpperCase();
  const remote = await openDriveShopByFolderId(folderId);
  if (remote.inviteCode && code && remote.inviteCode.toUpperCase() !== code) {
    throw new Error("That invite code doesn't match this shop.");
  }
  const s = emptyShopState(remote);
  await persistShop(s);
  await persistDriveMeta(s.id, {
    driveFolderId: remote.driveFolderId,
    slipsFolderId: remote.slipsFolderId,
    savepointsFolderId: remote.savepointsFolderId,
    manifestFileId: remote.manifestFileId,
    seenSlipNames: new Set(),
  });
  // Load latest savepoint if one exists, then replay slips
  const cps = await pullDriveSavepoints(driveMeta.get(s.id));
  if (cps.length) {
    const restored = cloneState(cps[0].snapshot);
    await persistShop(restored);
  }
  await syncDriveShop(s.id);
  return shopSummary(getShop(s.id));
}

export async function signOutAll() {
  clearGoogleToken();
  currentUser = null;
  await setMeta('current_user', null);
}

/** Main router handling all `/api/...` calls seamlessly inside the browser. */
export async function dispatch(method, fullPath, { json, file, shop: shopId } = {}) {
  await ensureLoaded();
  const [rawPath, qs] = fullPath.split('?');
  const params = new URLSearchParams(qs || '');
  const path = rawPath.replace(/^\/api/, '');
  const shop = getShop(shopId);

  // Health & Auth
  if (path === '/health') return { status: 'ok' };
  if (path === '/auth/setup') return { needed: false };
  if (path === '/auth/me') {
    if (!currentUser) throw new Error('Not signed in');
    return userOut(shop);
  }
  if (path === '/auth/profile' && method === 'PUT') {
    if (!currentUser) throw new Error('Not signed in');
    const name = String(json?.name || '')
      .trim()
      .slice(0, 80);
    if (!name) throw new Error('Your name cannot be empty.');
    currentUser = {
      ...currentUser,
      name,
      phone: String(json?.phone || '')
        .trim()
        .slice(0, 40),
    };
    await setMeta('current_user', currentUser);
    // Keep display name updated inside active shop roster too
    if (shop && Array.isArray(shop.team)) {
      const m = shop.team.find((x) => x.email === currentUser.email);
      if (m) {
        m.name = name;
        await persistShop(shop);
      }
    }
    return userOut(shop);
  }
  if (path === '/auth/sign-out') {
    await signOutAll();
    return null;
  }
  if (path === '/auth/demo') return startDemoMode();
  if (path === '/auth/google') return startGoogleSignIn();
  if (path === '/auth/google-client-id') {
    if (method === 'GET') return { clientId: await getGoogleClientId() };
    return { ok: true };
  }

  // Shops list & lifecycle
  if (path === '/shops' && method === 'GET') {
    const list = visibleShopsFor(currentUser).sort(
      (a, b) => Number(b.isSample) - Number(a.isSample) || a.name.localeCompare(b.name),
    );
    return list.map(shopSummary);
  }
  if (path === '/shops' && method === 'POST') {
    const name = String(json?.name || '').trim();
    const currency = json?.currency || 'INR';
    if (!name) throw new Error('It needs a name.');
    if (visibleShopsFor(currentUser).some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('You already have a shop with this name.');
    }
    const id = uid('shop');
    const code = inviteCode();
    const team = currentUser?.email
      ? [
          {
            id: currentUser.id,
            email: currentUser.email,
            name: currentUser.name,
            role: 'admin',
            addedAt: new Date().toISOString(),
          },
        ]
      : [];
    const created = emptyShopState({
      id,
      name,
      currency,
      isSample: false,
      ownerEmail: currentUser?.email || '',
      inviteCode: code,
      team,
    });
    if (currentUser?.provider === 'google' && hasActiveToken()) {
      const dm = await createDriveShopFolder({
        id,
        name,
        currency,
        ownerEmail: created.ownerEmail,
        inviteCode: code,
        team,
      });
      created.driveFolderId = dm.folderId;
      await persistDriveMeta(id, {
        driveFolderId: dm.folderId,
        slipsFolderId: dm.slipsFolderId,
        savepointsFolderId: dm.savepointsFolderId,
        manifestFileId: dm.manifestFileId,
        seenSlipNames: new Set(),
      });
    }
    await persistShop(created);
    return shopSummary(created);
  }
  if (path === '/shops/sample' && method === 'POST') {
    await deleteShopRecords(DEMO_SHOP_ID);
    shopsCache.delete(DEMO_SHOP_ID);
    const sample = await loadSampleShop();
    await persistShop(sample);
    if (currentUser?.provider === 'google' && currentUser.email) {
      googleSampleUsers.add(currentUser.email);
      await saveSampleUsers();
    }
    return shopSummary(sample);
  }
  if (path === '/shops/sample' && method === 'DELETE') {
    if (currentUser?.provider === 'google' && currentUser.email) {
      googleSampleUsers.delete(currentUser.email);
      await saveSampleUsers();
    } else {
      await deleteShopRecords(DEMO_SHOP_ID);
      shopsCache.delete(DEMO_SHOP_ID);
    }
    return null;
  }
  const shopDelMatch = path.match(/^\/shops\/([^/]+)$/);
  if (shopDelMatch && method === 'DELETE') {
    const id = shopDelMatch[1];
    await deleteShopRecords(id);
    shopsCache.delete(id);
    driveMeta.delete(id);
    return null;
  }
  if (path === '/shops/sync' && method === 'POST') {
    return syncDriveShop(shop?.id);
  }
  if (path === '/shops/savepoints' && method === 'GET') {
    return listSavepoints(shop?.id);
  }
  if (path === '/shops/savepoints' && method === 'POST') {
    return createSavepoint(shop?.id, json?.label, { auto: false });
  }
  const cpRestore = path.match(/^\/shops\/savepoints\/([^/]+)\/restore$/);
  if (cpRestore && method === 'POST') {
    return restoreSavepoint(shop?.id, cpRestore[1]);
  }
  const cpDel = path.match(/^\/shops\/savepoints\/([^/]+)$/);
  if (cpDel && method === 'DELETE') {
    await deleteSavepoint(cpDel[1]);
    return null;
  }
  const cfDel = path.match(/^\/shops\/conflicts\/([^/]+)\/resolve$/);
  if (cfDel && method === 'POST') {
    if (!shop) throw new Error('No active shop.');
    await recordChange(shop, 'conflict.resolve', { id: cfDel[1] });
    return { ok: true };
  }

  // Imports
  if (path === '/shops/import/check' && method === 'POST') {
    const newShop = params.get('new_shop') === 'true';
    const target =
      newShop || !shop ? emptyShopState({ id: 'tmp', name: 'tmp', currency: 'INR' }) : shop;
    const maxDate = shopToday(target);
    const parsed = await parseImportFile(file, maxDate);
    return previewImport(target, parsed);
  }
  if (path === '/shops/import' && method === 'POST') {
    if (!shop) throw new Error('Start a shop first.');
    const parsed = await parseImportFile(file, shopToday(shop));
    if (!parsed.rows.length) throw new Error('No row in this file can be used.');
    // Auto safety save point before every import!
    if (shop.products.length || shop.sales.length) {
      await createSavepoint(shop.id, `Before importing ${file.name}`, { auto: true });
    }
    const res = await recordChange(
      shop,
      parsed.kind === 'products' ? 'import.products' : 'import.sales',
      {
        rows: parsed.rows,
      },
    );
    return {
      kind: parsed.kind,
      skipped: parsed.skipped,
      already_here: res.alreadyHere || 0,
      new_products: res.newProducts || 0,
      added: res.added || 0,
      updated: res.updated || 0,
    };
  }

  if (!shop) throw new Error('No shop is open yet. Create one in Settings → Data.');

  // Overview / Insights / Forecast / Reports / Assistant
  if (path === '/overview') {
    return getOverview(
      shop,
      params.get('by') || 'week',
      params.get('start') || '',
      params.get('end') || '',
    );
  }
  if (path === '/insights/performance') {
    const rawDays = params.get('days') || '364';
    return getPerformance(shop, {
      days: rawDays === 'all' ? 'all' : Number(rawDays) || 364,
      groupBy: params.get('group') || 'category',
    });
  }
  if (path === '/insights/reports') return { ...getReports(shop), gemini: Boolean(getGeminiKey()) };
  const sumMatch = path.match(/^\/insights\/reports\/([^/]+)\/summary$/);
  if (sumMatch && method === 'POST') return summariseReport(shop, sumMatch[1]);
  const fcMatch = path.match(/^\/insights\/forecast\/(.+)$/);
  if (fcMatch && method === 'GET') {
    const days = Number(params.get('days') || 14);
    const scope = params.get('scope') || (fcMatch[1] === 'all' ? 'shop' : 'product');
    const metric = params.get('metric') || 'units';
    const granularity =
      params.get('granularity') || (days > 180 ? 'month' : days > 45 ? 'week' : 'day');
    const rawTarget = decodeURIComponent(fcMatch[1]);
    const targetId = scope === 'shop' ? null : scope === 'customer' ? rawTarget : Number(rawTarget);
    const asOf = shop.sales.length ? getOverview(shop).last_day : shopToday(shop);
    return forecastTarget(shop, asOf, { scope, targetId, days, metric, granularity });
  }
  if (path === '/assistant' && method === 'POST') {
    return askAssistant(shop, json?.question || '');
  }

  // Products
  if (path === '/products' && method === 'GET') return getProducts(shop);
  if (path === '/products' && method === 'POST') {
    const name = String(json?.name || '').trim();
    if (shop.products.some((p) => !p.deletedAt && p.name.toLowerCase() === name.toLowerCase())) {
      const err = new Error('You already have a product with this name.');
      err.status = 409;
      throw err;
    }
    const created = await recordChange(shop, 'product.add', json);
    return getOneProduct(shop, created.id);
  }
  const prodMatch = path.match(/^\/products\/(\d+)$/);
  if (prodMatch && method === 'GET') return getOneProduct(shop, prodMatch[1]);
  if (prodMatch && method === 'PUT') {
    const id = Number(prodMatch[1]);
    const name = String(json?.name || '').trim();
    if (
      shop.products.some(
        (p) => !p.deletedAt && p.id !== id && p.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      const err = new Error('You already have a product with this name.');
      err.status = 409;
      throw err;
    }
    await recordChange(shop, 'product.edit', { ...json, id });
    return getOneProduct(shop, id);
  }
  if (prodMatch && method === 'DELETE') {
    await recordChange(shop, 'product.delete', { id: Number(prodMatch[1]) });
    return null;
  }
  const prodRestore = path.match(/^\/products\/(\d+)\/restore$/);
  if (prodRestore && method === 'POST') {
    const id = Number(prodRestore[1]);
    await recordChange(shop, 'product.restore', { id });
    return getOneProduct(shop, id);
  }
  const prodStock = path.match(/^\/products\/(\d+)\/stock$/);
  if (prodStock && method === 'POST') {
    const id = Number(prodStock[1]);
    await recordChange(shop, 'stock.change', { id, ...json });
    return getOneProduct(shop, id);
  }

  // Sales
  if (path === '/sales' && method === 'GET') {
    const res = getSales(shop, {
      search: params.get('search') || '',
      start: params.get('start') || '',
      end: params.get('end') || '',
      unusual: params.has('unusual'),
      skip: Number(params.get('skip') || 0),
      limit: Number(params.get('limit') || 60),
    });
    return { count: res.count, total: res.total, days: res.days, items: res.items };
  }
  if (path === '/sales.csv' && method === 'GET') {
    const res = getSales(shop, {
      search: params.get('search') || '',
      start: params.get('start') || '',
      end: params.get('end') || '',
      unusual: params.has('unusual'),
      skip: 0,
      limit: 500_000,
    });
    const pm = new Map(shop.products.map((p) => [p.id, p]));
    const rows = [['date', 'invoice', 'customer', 'sku', 'product', 'quantity', 'price', 'total']];
    for (const s of res.rawMatched) {
      for (const l of s.lines) {
        const p = pm.get(l.productId);
        rows.push([
          s.date,
          s.number,
          s.customer,
          p?.sku || '',
          p?.name || '',
          l.quantity,
          l.price,
          l.amount,
        ]);
      }
    }
    return new Blob(['\ufeff', toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  }
  if (path === '/sales' && method === 'POST') {
    const prod = shop.products.find((p) => p.id === Number(json?.product_id));
    if (!prod) throw new Error("That product isn't here any more.");
    if (prod.stock < Number(json?.quantity || 1)) {
      throw new Error(prod.stock ? `Only ${prod.stock} left.` : 'There are none left to sell.');
    }
    const sale = await recordChange(shop, 'sale.record', {
      productId: prod.id,
      quantity: json.quantity,
      customer: json.customer || '',
      discount: json.discount || 0,
      date: shopToday(shop),
    });
    return { ...getOneSale(shop, sale.id, currentUser), left: prod.stock };
  }
  const saleMatch = path.match(/^\/sales\/(\d+)$/);
  if (saleMatch && method === 'GET') return getOneSale(shop, saleMatch[1], currentUser);
  if (saleMatch && method === 'DELETE') {
    const sale = shop.sales.find((s) => s.id === Number(saleMatch[1]));
    if (!sale) throw new Error("That sale isn't here any more.");
    if (!currentUser || !sale.recordedByEmail || sale.recordedByEmail !== currentUser.email) {
      throw new Error('Only the person who recorded this sale can delete it.');
    }
    if (!sale.createdAt || Date.now() - sale.createdAt > DELETE_SALE_MS) {
      throw new Error('Sales can only be deleted within 15 minutes of being recorded.');
    }
    await recordChange(shop, 'sale.delete', { id: sale.id });
    return null;
  }
  if (path === '/customers' && method === 'GET') {
    const q = (params.get('search') || '').trim().toLowerCase();
    const seen = new Set();
    const list = [];
    for (let i = shop.sales.length - 1; i >= 0 && list.length < 30; i -= 1) {
      const c = shop.sales[i].customer;
      if (c && !seen.has(c) && (!q || c.toLowerCase().includes(q))) {
        seen.add(c);
        list.push(c);
      }
    }
    return list;
  }
  if (path === '/search' && method === 'GET') return searchAll(shop, params.get('q') || '');

  // Team & Auto-Sharing via Google Drive
  if (path === '/team' && method === 'GET') {
    return { members: shop.team || [], waiting: [] };
  }
  if (path === '/team/invite' && method === 'POST') {
    const email = String(json?.email || '')
      .trim()
      .toLowerCase();
    const role = json?.role || 'staff';
    if (!email || !/^\S+@\S+\.\S+$/.test(email))
      throw new Error('Enter a valid Google email address.');
    await recordChange(shop, 'team.add', { email, name: json?.name || email.split('@')[0], role });
    const dm = driveMeta.get(shop.id);
    let shared = false;
    if (dm?.driveFolderId && hasActiveToken()) {
      await shareDriveFolder(dm.driveFolderId, email);
      await updateDriveManifest(dm, {
        id: shop.id,
        name: shop.name,
        currency: shop.currency,
        ownerEmail: shop.ownerEmail,
        inviteCode: shop.inviteCode,
        team: shop.team,
      });
      shared = true;
    }
    return {
      members: shop.team,
      shared,
      inviteLink: dm?.driveFolderId
        ? `${location.origin}${location.pathname}#/join/${dm.driveFolderId}/${shop.inviteCode}`
        : '',
    };
  }
  const teamRole = path.match(/^\/team\/([^/]+)\/role$/);
  if (teamRole && method === 'PUT') {
    await recordChange(shop, 'team.role', { id: teamRole[1], role: json.role });
    const dm = driveMeta.get(shop.id);
    if (dm?.driveFolderId && hasActiveToken()) {
      await updateDriveManifest(dm, {
        id: shop.id,
        name: shop.name,
        currency: shop.currency,
        ownerEmail: shop.ownerEmail,
        inviteCode: shop.inviteCode,
        team: shop.team,
      }).catch(() => {});
    }
    return { ok: true };
  }
  const teamDel = path.match(/^\/team\/([^/]+)$/);
  if (teamDel && method === 'DELETE') {
    await recordChange(shop, 'team.remove', { id: teamDel[1] });
    const dm = driveMeta.get(shop.id);
    if (dm?.driveFolderId && hasActiveToken()) {
      await updateDriveManifest(dm, {
        id: shop.id,
        name: shop.name,
        currency: shop.currency,
        ownerEmail: shop.ownerEmail,
        inviteCode: shop.inviteCode,
        team: shop.team,
      }).catch(() => {});
    }
    return null;
  }

  throw new Error(`Unsupported action: ${method} ${path}`);
}
