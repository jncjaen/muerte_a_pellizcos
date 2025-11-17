const FORCE_HTTPS = import.meta.env.VITE_FORCE_HTTPS === 'true';

function buildApiBase() {
  let base = import.meta.env.VITE_API_URL || '/api';
  if (base.endsWith('/')) {
    base = base.slice(0, -1);
  }

  if (!FORCE_HTTPS) {
    return base;
  }

  if (base.startsWith('http://')) {
    return 'https://' + base.slice('http://'.length);
  }
  if (base.startsWith('//')) {
    return `https:${base}`;
  }
  if (base.startsWith('https://')) {
    return base;
  }
  if (base.startsWith('/')) {
    const origin = window.location.origin.replace(/^http:/, 'https:');
    return origin + base;
  }
  return `https://${base}`;
}

const API_BASE = buildApiBase();

async function apiFetch(path, options = {}) {
  const { headers, body, ...rest } = options;
  const finalHeaders = {
    'Content-Type': 'application/json',
    ...(headers || {})
  };
  const payload = typeof body === 'string' || body === undefined ? body : JSON.stringify(body);

  const finalUrl = path.startsWith('http') ? path : `${API_BASE}${path}`;

  const res = await fetch(finalUrl, {
    ...rest,
    headers: finalHeaders,
    body: payload
  });

  if (!res.ok) {
    const raw = await res.text();
    // Detect HTML error (e.g. nginx 502) and normalize
    if (/^\s*<!DOCTYPE html>|<html[\s>]/i.test(raw)) {
      const err = new Error(`Upstream error (${res.status})`);
      err.code = res.status;
      err.isProxyError = true;
      throw err;
    }
    let parsed;
    try { parsed = JSON.parse(raw); } catch {}
    const message = parsed?.error || raw || `Request failed (${res.status})`;
    const err = new Error(message);
    err.code = res.status;
    throw err;
  }

  if (res.status === 204) return null;
  // Attempt safe JSON parse
  const text = await res.text();
  try { return JSON.parse(text); } catch { return text; }
}

export const api = {
  createRoom: (payload) => apiFetch('/rooms', { method: 'POST', body: payload }),
  joinRoom: (payload) => apiFetch('/rooms/join', { method: 'POST', body: payload }),
  getRoom: (roomId) => apiFetch(`/rooms/${roomId}`),
  getRoomByToken: (token) => apiFetch(`/rooms/token/${token}`),
  listFills: (limit = 20) => apiFetch(`/cards/fills?limit=${limit}`, { method: 'GET' }),
  listPrompts: () => apiFetch('/cards/prompts', { method: 'GET' }),

  // Test helpers for manual flows
  testRoomState: (roomId) => apiFetch(`/test/state/room/${roomId}`),
  testStartRound: (payload) => apiFetch('/test/round/start', { method: 'POST', body: payload }),
  testSubmission: (payload) => apiFetch('/test/submission', { method: 'POST', body: payload }),
  testJudgingOptions: (payload) => apiFetch('/test/judging/options', { method: 'POST', body: payload }),
  testPickWinner: (payload) => apiFetch('/test/judging/pick', { method: 'POST', body: payload })
};
