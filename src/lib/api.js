/** Drop-in API client routed directly to Quantiva's in-browser engine (zero server). */

import { dispatch } from '../engine/store';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let shopId = null;

export function setRequestShop(id) {
  shopId = id;
}

async function call(method, path, options = {}) {
  try {
    return await dispatch(method, path, { ...options, shop: options.shop ?? shopId });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err?.status || 400, err?.message || 'Something went wrong.');
  }
}

export const api = {
  get: (path) => call('GET', path),
  post: (path, json, options) => call('POST', path, { json, ...options }),
  put: (path, json) => call('PUT', path, { json }),
  delete: (path, options) => call('DELETE', path, options),
  upload: (path, file, options) => call('POST', path, { file, ...options }),
  download: (path) => call('GET', path),
};

export function query(values) {
  const used = Object.entries(values).filter(([, v]) => v !== '' && v != null && v !== false);
  const text = new URLSearchParams(used).toString();
  return text ? `?${text}` : '';
}
