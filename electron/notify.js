'use strict';
// Notificaciones push vÃ­a ntfy (JSON en UTF-8) + avisos programados en main.
// Parche "parche-notify" (oct-2026). Sustituye al notify.js anterior.
//
// Prueba sin abrir la app:   node electron\notify.js "Hola desde NOVA"

const path = require('path');
const fs = require('fs');
const { parseNotifyIntent, labelFor } = require('./notifyIntents.js');
const { isTrustedEvent } = require('./trustedPage');

try { require('dotenv').config({ path: path.join(__dirname, '..', '.env') }); } catch { /* sin dotenv */ }

let runtimeConfig = null;
const cfg = () => ({
  server: ((runtimeConfig?.server ?? process.env.NTFY_SERVER) || 'https://ntfy.sh').trim().replace(/\/+$/, ''),
  topic: String(runtimeConfig?.topic ?? process.env.NTFY_TOPIC ?? '').trim(),
  token: String(runtimeConfig?.token ?? process.env.NTFY_TOKEN ?? '').trim(),
});
const configure = (values = {}) => { runtimeConfig = { ...runtimeConfig, ...values }; };
const autoEnabled = () => runtimeConfig?.auto === undefined ? String(process.env.NTFY_AUTO).toLowerCase() !== 'false' : runtimeConfig.auto === true;

const log = (...a) => {
  console.log('[notify]', ...a);
  try { const { app } = require('electron'); fs.appendFileSync(path.join(app.getPath('userData'), 'notify.log'), new Date().toISOString() + ' ' + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n'); } catch { /* fuera de Electron */ }
};

function clampPriority(p) {
  const n = Math.round(Number(p));
  return n >= 1 && n <= 5 ? n : 3;
}

// Acepta: send({title, message, priority}) | send('mensaje') | send('titulo', 'mensaje', prioridad)
async function send(a, b, c) {
  let data = a;
  if (typeof a === 'string' && typeof b === 'string') data = { title: a, message: b, priority: c };
  else if (typeof a === 'string') data = { message: a };
  data = data || {};

  const message = String(data.message ?? data.text ?? data.body ?? '').trim().slice(0, 4000);
  const title = String(data.title || 'NOVA').trim().slice(0, 200);
  if (!message) return { success: false, ok: false, error: 'Mensaje vacÃ­o' };

  const { server, topic, token } = cfg();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) {
    return { success: false, ok: false, error: 'NTFY_TOPIC invÃ¡lido (solo letras, nÃºmeros, - y _)' };
  }

  // JSON al raÃ­z del servidor: evita cabeceras HTTP con tildes/emojis, que fallan o llegan rotas
  const body = { topic, title, message, priority: clampPriority(data.priority) };
  if (Array.isArray(data.tags)) body.tags = data.tags.slice(0, 5).map(String);
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`${server}/`, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    if (!res.ok) {
      const txt = (await res.text().catch(() => '')).slice(0, 200);
      log(`error ${res.status} en ${server}/${topic}:`, txt);
      return { success: false, ok: false, status: res.status, topic, server, error: `ntfy respondiÃ³ ${res.status}` };
    }
    log(`enviado a ${server}/${topic}:`, message.slice(0, 80));
    return { success: true, ok: true, status: res.status, topic, server };
  } catch (e) {
    const error = e && e.name === 'AbortError' ? 'Tiempo de espera agotado' : String((e && e.message) || e);
    log('fallo de red:', error);
    return { success: false, ok: false, topic, server, error };
  } finally {
    clearTimeout(timer);
  }
}

// Aviso de escritorio (si estamos dentro de Electron). Pasa por el centro de avisos de Nova; sin Ã©l, cae al aviso clÃ¡sico de Windows.
function desktop(title, body, extra = {}) {
  try {
    const r = require('./desktop/shell/noticeBus').push({ title, message: body, level: 'info', source: 'aviso', priority: 4, ...extra });
    if (r) return;
  } catch { /* sin centro de avisos */ }
  try {
    const { Notification } = require('electron');
    if (Notification && Notification.isSupported()) new Notification({ title, body }).show();
  } catch { /* fuera de Electron */ }
}

// ---- Avisos programados (viven en main: no se congelan con la ventana oculta) ----
const timers = new Map();
let nextId = 1;

function schedule(d = {}) {
  const ms = Math.round(Number(d.ms));
  if (!(ms >= 1000 && ms <= 7 * 86400000)) return { ok: false, error: 'DuraciÃ³n fuera de rango' };
  const label = d.label || labelFor(ms);
  const message = String(d.message || '').trim() || `Han pasado ${label}, SeÃ±or.`;
  const title = String(d.title || 'NOVA Â· Aviso');
  const id = nextId++;
  const at = Date.now() + ms;
  const handle = setTimeout(async () => {
    timers.delete(id);
    desktop(title, message);
    const r = await send({ title, message, priority: d.priority ?? 4, tags: ['alarm_clock'] });
    if (!r.success) {
      log('reintentando aviso', id, 'en 30 s');
      setTimeout(() => send({ title, message, priority: d.priority ?? 4, tags: ['alarm_clock'] }), 30000);
    }
  }, ms);
  timers.set(id, { handle, at, message });
  log(`aviso ${id} programado para dentro de ${label}`);
  return { ok: true, id, at, label };
}

function cancelAll() {
  const n = timers.size;
  for (const { handle } of timers.values()) clearTimeout(handle);
  timers.clear();
  return { ok: true, cancelled: n };
}

// ---- Respuesta local para frases de aviso que llegarÃ­an a Ollama ----
async function runIntent(it) {
  if (it.type === 'push_test') {
    const r = await send({ title: 'NOVA', message: 'Prueba de notificaciÃ³n. Si lee esto, funciona.' });
    return r.success ? `Prueba enviada, SeÃ±or: ntfy la ha aceptado en el tema Â«${r.topic}Â». Si no le llega, revise que la app ntfy del mÃ³vil estÃ© suscrita a ese tema.` : `No he podido enviar la prueba, SeÃ±or. Motivo: ${r.error}.`;
  }
  if (it.type === 'push_cancel') {
    const { cancelled } = cancelAll();
    return cancelled ? `He cancelado ${cancelled} aviso${cancelled === 1 ? '' : 's'} programado${cancelled === 1 ? '' : 's'}, SeÃ±or.` : 'No habÃ­a avisos programados, SeÃ±or.';
  }
  if (it.type === 'push_timer') {
    const r = schedule({ ms: it.ms, label: it.label, message: it.message });
    if (!r.ok) return `No he podido programar el aviso, SeÃ±or. ${r.error}.`;
    return `Entendido, SeÃ±or. Le avisarÃ© en el mÃ³vil dentro de ${it.label}.`;
  }
  if (it.type === 'push') {
    if (!it.message) return 'Â¿QuÃ© quiere que le mande al mÃ³vil, SeÃ±or?';
    const r = await send({ title: 'NOVA', message: it.message });
    return r.success ? `Aviso enviado, SeÃ±or: ntfy lo ha aceptado en el tema Â«${r.topic}Â».` : `No he podido enviar el aviso al mÃ³vil, SeÃ±or. Motivo: ${r.error}.`;
  }
  return null;
}

async function interceptChat(event, req) {
  const msgs = req && Array.isArray(req.messages) ? req.messages : null;
  if (!msgs) return null;
  const last = [...msgs].reverse().find((m) => m && m.role === 'user');
  if (!last || typeof last.content !== 'string') return null;
  const it = parseNotifyIntent(last.content);
  if (!it) return null;
  log('intenciÃ³n detectada antes de Ollama:', it.type);
  const text = await runIntent(it);
  if (!text) return null;
  try { event.sender.send('ai:chunk', { id: req.id, text }); } catch { /* ventana cerrada */ }
  return { text };
}

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  const { ipcMain } = require('electron');
  const origHandle = ipcMain.handle.bind(ipcMain);
  const origRemove = ipcMain.removeHandler.bind(ipcMain);
  const OWN = new Set(['notify:send', 'notify:schedule', 'notify:cancel']);

  const trusted = (e) => { try { const { app, BrowserWindow } = require('electron'); return isTrustedEvent(e, { BrowserWindow, isDev: process.env.ELECTRON_DEV === '1', appPath: app.getAppPath() }); } catch { return false; } };
  origHandle('notify:send', async (e, data) => { if (!trusted(e)) return { success: false, ok: false, error: 'Origen no permitido' };
    if (data && data.auto && !autoEnabled()) return { skipped: true };
    const r = await send(data);
    // Resultado visible para el usuario: aviso enviado al mÃ³vil o motivo del fallo (antes no llegaba al centro de avisos)
    try { const bus = require('./desktop/shell/noticeBus'); const t = String((data && data.title) || 'Nova'), m = String((data && (data.message || data.text)) || '');
      bus.push(r.success ? { title: t, message: m, level: 'info', source: 'mÃ³vil', priority: Number(data && data.priority) || 3 } : { title: 'No se pudo avisar al mÃ³vil', message: r.error || 'Error desconocido', level: 'warn', source: 'mÃ³vil', priority: 4 }); } catch { /* opcional */ }
    return r;
  });
  origHandle('notify:schedule', (e, d) => { if (!trusted(e)) return { ok: false, error: 'Origen no permitido' }; return schedule(d || {}); });
  origHandle('notify:cancel', (e) => { if (!trusted(e)) return { ok: false, error: 'Origen no permitido' }; return cancelAll(); });

  // Los handlers antiguos de estos canales se ignoran (evita el error de handler duplicado)
  ipcMain.handle = (channel, fn) => {
    if (OWN.has(channel)) { log('ignorado handler antiguo de', channel); return undefined; }
    if (channel === 'ai:chat') {
      return origHandle(channel, async (e, req) => {
        if (!trusted(e)) return { error: 'Origen no permitido' };
        try { const r = await interceptChat(e, req); if (r) return r; } catch (err) { log('error en intercepciÃ³n:', err); }
        return fn(e, req);
      });
    }
    return origHandle(channel, fn);
  };
  ipcMain.removeHandler = (channel) => (OWN.has(channel) ? undefined : origRemove(channel));
  const { server, topic } = cfg();
  log(`listo (${server}/${topic})`);
}

module.exports = Object.assign(send, {
  send, sendNotification: send, sendPush: send, sendNtfy: send, notify: send, default: send,
  schedule, cancelAll, install, interceptChat, runIntent, configure,
});

// Uso por lÃ­nea de comandos
if (require.main === module) {
  const msg = process.argv.slice(2).join(' ') || 'Prueba de NOVA desde la terminal';
  const { server, topic } = cfg();
  console.log(`Enviando a ${server}/${topic} ...`);
  send({ title: 'NOVA', message: msg }).then((r) => {
    console.log(r.success ? 'OK: revisa el mÃ³vil.' : `FALLO: ${r.error}`);
    process.exit(r.success ? 0 : 1);
  });
}

