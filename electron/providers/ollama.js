'use strict';

const { spawn, execFile } = require('child_process');

const FALLBACK_MODELS = ['qwen2.5:1.5b', 'qwen2.5:3b', 'qwen3:4b'];
const OPEN_THINK = '<think>';
const CLOSE_THINK = '</think>';

function createThinkFilter() {
  let pending = '';
  let thinking = false;

  function safePrefixLength(value, token) {
    const max = Math.min(value.length, token.length - 1);
    for (let size = max; size > 0; size--) {
      if (token.startsWith(value.slice(-size).toLowerCase())) return size;
    }
    return 0;
  }

  return {
    push(chunk) {
      pending += String(chunk || '');
      let output = '';
      while (pending) {
        const token = thinking ? CLOSE_THINK : OPEN_THINK;
        const index = pending.toLowerCase().indexOf(token);
        if (index >= 0) {
          if (!thinking) output += pending.slice(0, index);
          pending = pending.slice(index + token.length);
          thinking = !thinking;
          continue;
        }
        const keep = safePrefixLength(pending, token);
        if (!thinking) output += pending.slice(0, pending.length - keep);
        pending = keep ? pending.slice(-keep) : '';
        break;
      }
      return output;
    },
    finish() {
      const output = thinking ? '' : pending;
      pending = '';
      return output;
    }
  };
}

function normalizeModelName(name) {
  return String(name || '').replace(/:latest$/, '');
}

function resolveModel(installedModels, requestedModel) {
  const installed = new Set((installedModels || []).map((model) => normalizeModelName(typeof model === 'string' ? model : model.name)));
  const requested = normalizeModelName(requestedModel);
  if (requested && installed.has(requested)) return requestedModel;
  return FALLBACK_MODELS.find((model) => installed.has(model)) || null;
}

function createOllamaService({
  fetchImpl = globalThis.fetch,
  spawnImpl = spawn,
  execFileImpl = execFile,
  platform = process.platform,
  getSettings = () => ({}),
  onProgress = () => {},
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  readinessAttempts = 30,
  readinessInterval = 500
} = {}) {
  let startPromise = null;
  const pulls = new Map();

  const baseUrl = (settings) => String(settings.ollamaUrl || process.env.OLLAMA_API_URL || 'http://localhost:11434').replace(/\/+$/, '');
  const isLocalDefault = (url) => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname) && (!parsed.port || parsed.port === '11434');
    } catch { return false; }
  };

  async function getTags(settings) {
    const response = await fetchImpl(baseUrl(settings) + '/api/tags', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Ollama respondió HTTP ${response.status} al consultar los modelos.`);
    const result = await response.json();
    return Array.isArray(result.models) ? result.models : [];
  }

  async function ensureServer(settings = getSettings()) {
    if (startPromise) return startPromise;
    startPromise = (async () => {
      try { return await getTags(settings); } catch (initialError) {
        const url = baseUrl(settings);
        if (!isLocalDefault(url)) throw new Error(`No se puede conectar con Ollama en ${url}. Comprueba que el servicio remoto está disponible. (${initialError.message})`);

        for (let attempt = 0; attempt < 3; attempt++) {
          await wait(400);
          try { return await getTags(settings); } catch {}
        }

        let startError = null;
        const command = platform === 'win32' ? 'tasklist.exe' : 'pgrep';
        const args = platform === 'win32' ? ['/FI', 'IMAGENAME eq ollama.exe', '/NH'] : ['-x', 'ollama'];
        const alreadyRunning = await new Promise((resolve) => {
          execFileImpl(command, args, { windowsHide: true, encoding: 'utf8' }, (error, output) => {
            resolve(!error && (platform === 'win32' ? /ollama\.exe/i.test(output) : Boolean(String(output).trim())));
          });
        });
        if (!alreadyRunning) {
          try {
            const child = spawnImpl('ollama', ['serve'], {
              detached: true,
              windowsHide: platform === 'win32',
              stdio: 'ignore',
              shell: false
            });
            child.once('error', (error) => { startError = error; });
            child.unref();
          } catch (error) {
            startError = error;
          }
        }

        for (let attempt = 0; attempt < readinessAttempts; attempt++) {
          await wait(readinessInterval);
          try { return await getTags(settings); } catch {}
        }
        const reason = startError ? `No se pudo iniciar «ollama serve»: ${startError.message}` : `Ollama no respondió en ${url} después de iniciar el servicio.`;
        throw new Error(`${reason} Instala Ollama o comprueba su configuración. (${initialError.message})`);
      }
    })().finally(() => { startPromise = null; });
    return startPromise;
  }

  async function models(settings = getSettings()) {
    try {
      const installed = await ensureServer(settings);
      const requested = settings.model || process.env.OLLAMA_MODEL || FALLBACK_MODELS[0];
      const effectiveModel = resolveModel(installed, requested);
      return {
        models: installed.map((model) => ({ name: model.name, gb: Math.round((model.size / 1e9) * 10) / 10 })),
        requestedModel: requested,
        effectiveModel,
        error: effectiveModel ? undefined : 'No hay modelos compatibles instalados. Descarga uno desde esta pantalla.'
      };
    } catch (error) {
      return { models: [], effectiveModel: null, error: error.message };
    }
  }

  async function pull(name, settings = getSettings()) {
    if (!/^[a-zA-Z0-9._:/-]{2,60}$/.test(name)) throw new Error('Nombre de modelo no válido.');
    if (pulls.has(name)) return pulls.get(name);
    const operation = (async () => {
      await ensureServer(settings);
      const response = await fetchImpl(baseUrl(settings) + '/api/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, stream: true }),
        signal: AbortSignal.timeout(2 * 60 * 60 * 1000)
      });
      if (!response.ok) throw new Error(`Ollama respondió HTTP ${response.status} al descargar «${name}».`);
      if (!response.body) throw new Error('Ollama no devolvió el flujo de descarga.');
      const decoder = new TextDecoder();
      let buffer = '', lastStatus = '';
      const consume = (line) => {
        if (!line.trim()) return;
        const item = JSON.parse(line);
        if (item.error) throw new Error(`Ollama no pudo descargar «${name}»: ${item.error}`);
        lastStatus = item.status || lastStatus;
        onProgress({ name, status: lastStatus, pct: item.total ? Math.round((item.completed / item.total) * 100) : null });
      };
      for await (const part of response.body) {
        buffer += decoder.decode(part, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) consume(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) consume(buffer);
      onProgress({ name, pct: 100, status: lastStatus, done: true });
      return { ok: true };
    })().finally(() => pulls.delete(name));
    pulls.set(name, operation);
    return operation;
  }

  async function stream({ messages, settings = {}, onChunk = () => {} }) {
    const installed = await ensureServer(settings);
    const requested = settings.model || process.env.OLLAMA_MODEL || FALLBACK_MODELS[0];
    const model = resolveModel(installed, requested);
    if (!model) throw new Error('No hay un modelo de Ollama instalado. Abre Ajustes → IA y descarga uno antes de iniciar el chat.');

    let response;
    try {
      response = await fetchImpl(baseUrl(settings) + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          think: false,
          options: {
            num_ctx: parseInt(settings.numCtx || process.env.OLLAMA_NUM_CTX, 10) || 4096,
            temperature: Number.isFinite(parseFloat(settings.temperature)) ? parseFloat(settings.temperature) : 0.5,
            repeat_penalty: 1.1
          }
        }),
        signal: AbortSignal.timeout(30 * 60 * 1000)
      });
    } catch (error) {
      throw new Error(`No se pudo iniciar la respuesta de Ollama: ${error.message}`);
    }
    if (!response.ok) {
      const details = response.status === 404
        ? `El modelo «${model}» no está disponible. Descárgalo desde Ajustes → IA.`
        : `Ollama respondió HTTP ${response.status} al iniciar el chat.`;
      throw new Error(details);
    }
    if (!response.body) throw new Error('Ollama no devolvió el flujo de respuesta.');

    const decoder = new TextDecoder();
    const filter = createThinkFilter();
    let buffer = '', full = '';
    const consume = (line) => {
      if (!line.trim()) return;
      let item;
      try { item = JSON.parse(line); } catch (error) { throw new Error(`Ollama devolvió una línea de streaming no válida: ${error.message}`); }
      if (item.error) throw new Error(`Ollama interrumpió la respuesta: ${item.error}`);
      const visible = filter.push(item.message?.content || '');
      if (visible) { full += visible; onChunk(visible); }
    };
    for await (const part of response.body) {
      buffer += decoder.decode(part, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) consume(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
    const tail = filter.finish();
    if (tail) { full += tail; onChunk(tail); }
    return full;
  }

  return { ensureServer, models, pull, stream };
}

const service = createOllamaService();
module.exports = {
  ...service,
  configure: (options) => Object.assign(service, createOllamaService(options)),
  createOllamaService,
  createThinkFilter,
  resolveModel,
  FALLBACK_MODELS
};
