'use strict';
const path = require('path');
const { fileURLToPath } = require('url');

const DEV_ORIGINS = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);

function localFile(raw) {
  try {
    const url = new URL(String(raw));
    if (url.protocol !== 'file:' || url.host || url.username || url.password) return null;
    return path.resolve(fileURLToPath(url));
  } catch {
    return null;
  }
}

function isTrustedFileUrl(raw, allowedFiles) {
  const file = localFile(raw);
  return !!file && allowedFiles.some((allowed) => path.resolve(allowed).toLowerCase() === file.toLowerCase());
}

function isTrustedPageUrl(raw, { isDev = false, appPath }) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (isDev) return DEV_ORIGINS.has(url.origin);
  const file = localFile(url.href);
  if (!file) return false;
  const dist = path.resolve(appPath, 'dist');
  const relative = path.relative(dist, file);
  const inDist = relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
  return inDist || isTrustedFileUrl(url.href, [path.join(appPath, 'electron', 'island.html')]);
}

function isTrustedMainPageUrl(raw, { isDev = false, appPath }) {
  if (isDev) return isTrustedPageUrl(raw, { isDev, appPath });
  return isTrustedFileUrl(raw, [path.join(appPath, 'dist', 'index.html')]);
}

function isTrustedEvent(event, options) {
  try {
    const sender = event && event.sender;
    const frame = event && event.senderFrame;
    if (!sender || sender.isDestroyed() || !frame || frame !== sender.mainFrame) return false;
    const window = options.BrowserWindow.fromWebContents(sender);
    return !!window && !window.isDestroyed() && isTrustedPageUrl(frame.url, options);
  } catch {
    return false;
  }
}

module.exports = { isTrustedEvent, isTrustedFileUrl, isTrustedMainPageUrl, isTrustedPageUrl };
