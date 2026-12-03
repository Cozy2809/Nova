'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { createThinkFilter, createOllamaService, resolveModel } = require('../electron/providers/ollama');

test('el filtro think oculta tags y contenido aunque se partan entre chunks', () => {
  const filter = createThinkFilter();
  const visible = [
    filter.push('Hola. <thi'),
    filter.push('nk>razonamiento en inglés'),
    filter.push('</thi'),
    filter.push('nk>Respuesta'),
    filter.finish()
  ].join('');
  assert.equal(visible, 'Hola. Respuesta');
});

test('el selector respeta el modelo configurado y usa el primer fallback instalado', () => {
  const installed = [{ name: 'qwen3:4b' }, { name: 'qwen2.5:1.5b' }];
  assert.equal(resolveModel(installed, 'qwen3:4b'), 'qwen3:4b');
  assert.equal(resolveModel(installed, 'qwen3:8b'), 'qwen2.5:1.5b');
  assert.equal(resolveModel([{ name: 'custom:latest' }], 'custom'), 'custom');
  assert.equal(resolveModel([{ name: 'llama3:8b' }], 'missing'), null);
});

test('el servidor local se inicia sin shell y solo una vez para llamadas simultáneas', async () => {
  let ready = false, started = 0, launch;
  const service = createOllamaService({
    fetchImpl: async () => {
      if (!ready) throw new Error('sin conexión');
      return { ok: true, json: async () => ({ models: [] }) };
    },
    execFileImpl: (_command, _args, _options, callback) => callback(null, ''),
    spawnImpl: (command, args, options) => {
      started++;
      launch = { command, args, options };
      ready = true;
      return { once() {}, unref() {} };
    },
    wait: async () => {},
    readinessAttempts: 2,
    readinessInterval: 0
  });
  await Promise.all([service.ensureServer(), service.ensureServer()]);
  assert.equal(started, 1);
  assert.equal(launch.command, 'ollama');
  assert.deepEqual(launch.args, ['serve']);
  assert.equal(launch.options.shell, false);
  assert.equal(launch.options.detached, true);
});

test('la descarga procesa progreso NDJSON y notifica su finalización', async () => {
  const progress = [];
  const service = createOllamaService({
    fetchImpl: async (url) => {
      if (url.endsWith('/api/tags')) return { ok: true, json: async () => ({ models: [] }) };
      return {
        ok: true,
        body: Readable.from([
          Buffer.from('{"status":"downloading","completed":50,'),
          Buffer.from('"total":100}\n{"status":"success"}\n')
        ])
      };
    },
    onProgress: (item) => progress.push(item)
  });
  assert.deepEqual(await service.pull('qwen2.5:1.5b'), { ok: true });
  assert.ok(progress.some((item) => item.pct === 50));
  assert.ok(progress.some((item) => item.done === true && item.pct === 100));
});

test('el chat usa un fallback instalado y nunca emite el razonamiento en streaming', async () => {
  const requests = [];
  const emitted = [];
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options });
    if (url.endsWith('/api/tags')) return { ok: true, json: async () => ({ models: [{ name: 'qwen2.5:1.5b' }] }) };
    return {
      ok: true,
      body: Readable.from([
        Buffer.from('{"message":{"content":"Antes <thi'),
        Buffer.from('nk>no mostrar</think> después"},"done":false}\n')
      ])
    };
  };
  const ollama = createOllamaService({ fetchImpl, onProgress: () => {} });
  const text = await ollama.stream({
    messages: [{ role: 'user', content: 'hola' }],
    settings: { model: 'qwen3:4b', ollamaUrl: 'http://localhost:11434' },
    onChunk: (chunk) => emitted.push(chunk)
  });
  assert.equal(text, 'Antes  después');
  assert.equal(emitted.join(''), text);
  const chat = requests.find((request) => request.url.endsWith('/api/chat'));
  assert.equal(JSON.parse(chat.options.body).model, 'qwen2.5:1.5b');
});
