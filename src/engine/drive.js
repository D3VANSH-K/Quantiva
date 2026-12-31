/**
 * Google Sign-In & conflict-safe Google Drive sync (zero backend server needed).
 *
 * Uses Google Identity Services (GIS) in the browser with the user's own OAuth Client ID.
 * Each shop lives in a Google Drive folder owned by the shop owner:
 *   Quantiva - <Shop Name>/
 *     manifest.json          (name, currency, inviteCode, team roster)
 *     slips/slip-*.json      (append-only change slips — never overwritten!)
 *     savepoints/cp-*.json   (named/auto snapshots for fast load & restore)
 *
 * When the owner invites someone by email + role inside Quantiva Settings → Team,
 * this module calls Drive's permissions API automatically so nobody has to open Drive.
 */

import { getMeta, setMeta } from './db';

const SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.file';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

let tokenState = null; // { accessToken, expiresAt }
let gisLoaded = null;

export async function getGoogleClientId() {
  const fromEnv = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
  return (await getMeta('google_client_id', '')) || fromEnv;
}

export async function setGoogleClientId(id) {
  await setMeta('google_client_id', String(id || '').trim());
}

export function hasActiveToken() {
  return Boolean(tokenState && Date.now() < tokenState.expiresAt - 30_000);
}

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoaded) return gisLoaded;
  gisLoaded = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = resolve;
    script.onerror = () =>
      reject(new Error("Couldn't reach Google Sign-In. Check your internet connection."));
    document.head.appendChild(script);
  });
  return gisLoaded;
}

export async function signInWithGoogle() {
  const clientId = await getGoogleClientId();
  if (!clientId) {
    throw new Error('Add a Google Sign-In Client ID first (one-time free setup).');
  }
  await loadGis();
  const token = await new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      callback: (resp) => {
        if (resp.error)
          reject(new Error(resp.error_description || 'Google sign-in was cancelled.'));
        else resolve(resp);
      },
    });
    client.requestAccessToken({ prompt: 'consent' });
  });
  tokenState = {
    accessToken: token.access_token,
    expiresAt: Date.now() + Number(token.expires_in || 3600) * 1000,
  };
  const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenState.accessToken}` },
  });
  if (!infoRes.ok) throw new Error("Couldn't read your Google profile.");
  const info = await infoRes.json();
  return {
    id: info.sub,
    name: info.name || info.email.split('@')[0],
    email: String(info.email || '').toLowerCase(),
    picture: info.picture || '',
    provider: 'google',
  };
}

export function clearGoogleToken() {
  if (tokenState?.accessToken && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(tokenState.accessToken);
    } catch {
      // ignore
    }
  }
  tokenState = null;
}

async function driveFetch(url, options = {}) {
  if (!hasActiveToken()) {
    throw new Error('Google session expired. Sign in again to sync with Drive.');
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${tokenState.accessToken}`,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error?.message || `Google Drive request failed (${res.status}).`);
  }
  return res;
}

async function createFolder(name, parentId = null) {
  const metadata = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    ...(parentId ? { parents: [parentId] } : {}),
  };
  const res = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  return res.json();
}

async function uploadJsonFile(name, data, parentId, existingFileId = null) {
  const boundary = 'quantiva_boundary_' + Math.random().toString(36).slice(2);
  const metadata = existingFileId ? { name } : { name, parents: [parentId] };
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json\r\n\r\n' +
    `${JSON.stringify(data)}\r\n` +
    `--${boundary}--`;
  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,name`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name';
  const res = await driveFetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return res.json();
}

async function listFiles(parentId, queryExtra = '') {
  const q = encodeURIComponent(`'${parentId}' in parents and trashed = false${queryExtra}`);
  const out = [];
  let pageToken = '';
  do {
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name,createdTime)&pageSize=200${pageToken ? `&pageToken=${pageToken}` : ''}`;
    const data = await (await driveFetch(url)).json();
    out.push(...(data.files || []));
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return out;
}

async function readJsonFile(fileId) {
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  return res.json();
}

export async function createDriveShopFolder(manifest) {
  const root = await createFolder(`Quantiva - ${manifest.name}`);
  const slips = await createFolder('slips', root.id);
  const savepoints = await createFolder('savepoints', root.id);
  const mf = await uploadJsonFile('manifest.json', manifest, root.id);
  return {
    folderId: root.id,
    slipsFolderId: slips.id,
    savepointsFolderId: savepoints.id,
    manifestFileId: mf.id,
  };
}

export async function discoverDriveShopFolders() {
  const q = encodeURIComponent(
    "mimeType = 'application/vnd.google-apps.folder' and name contains 'Quantiva - ' and trashed = false",
  );
  const data = await (
    await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=50`,
    )
  ).json();
  const shops = [];
  for (const folder of data.files || []) {
    try {
      const children = await listFiles(folder.id);
      const mf = children.find((f) => f.name === 'manifest.json');
      const slips = children.find((f) => f.name === 'slips');
      const cps = children.find((f) => f.name === 'savepoints');
      if (mf && slips && cps) {
        const manifest = await readJsonFile(mf.id);
        shops.push({
          ...manifest,
          driveFolderId: folder.id,
          slipsFolderId: slips.id,
          savepointsFolderId: cps.id,
          manifestFileId: mf.id,
        });
      }
    } catch {
      // skip unreadable folder
    }
  }
  return shops;
}

export async function openDriveShopByFolderId(folderId) {
  const children = await listFiles(folderId);
  const mf = children.find((f) => f.name === 'manifest.json');
  const slips = children.find((f) => f.name === 'slips');
  const cps = children.find((f) => f.name === 'savepoints');
  if (!mf || !slips || !cps) {
    throw new Error(
      "That link doesn't point to a Quantiva shop folder, or you don't have access yet.",
    );
  }
  const manifest = await readJsonFile(mf.id);
  return {
    ...manifest,
    driveFolderId: folderId,
    slipsFolderId: slips.id,
    savepointsFolderId: cps.id,
    manifestFileId: mf.id,
  };
}

export async function updateDriveManifest(meta, manifest) {
  if (!meta.manifestFileId) return;
  await uploadJsonFile('manifest.json', manifest, meta.driveFolderId, meta.manifestFileId);
}

export async function pushDriveSlip(meta, ev) {
  if (!meta.slipsFolderId) return;
  await uploadJsonFile(`slip-${ev.ts}-${ev.id}.json`, ev, meta.slipsFolderId);
}

export async function pullDriveSlips(meta, knownIds) {
  if (!meta.slipsFolderId) return [];
  const files = await listFiles(meta.slipsFolderId);
  const fresh = files.filter((f) => !knownIds.has(f.name));
  const events = [];
  for (const f of fresh) {
    try {
      const ev = await readJsonFile(f.id);
      events.push({ fileName: f.name, event: ev });
    } catch {
      // ignore corrupted partial slip
    }
  }
  return events;
}

export async function pushDriveSavepoint(meta, cp) {
  if (!meta.savepointsFolderId) return;
  await uploadJsonFile(
    `cp-${cp.createdAt.replace(/[:.]/g, '-')}-${cp.id}.json`,
    cp,
    meta.savepointsFolderId,
  );
}

export async function pullDriveSavepoints(meta) {
  if (!meta.savepointsFolderId) return [];
  const files = await listFiles(meta.savepointsFolderId);
  const list = [];
  for (const f of files) {
    try {
      list.push(await readJsonFile(f.id));
    } catch {
      // ignore
    }
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Share the shop's Drive folder automatically with a teammate's Gmail address. */
export async function shareDriveFolder(folderId, email) {
  await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${folderId}/permissions?sendNotificationEmail=true`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'user',
        role: 'writer',
        emailAddress: String(email).trim().toLowerCase(),
      }),
    },
  );
}
