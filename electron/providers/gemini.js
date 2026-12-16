function officialGeminiBase(settings) {
  const fallback = 'https://generativelanguage.googleapis.com/v1beta';
  const raw = String((settings && settings.geminiApiUrl) || process.env.GEMINI_API_URL || fallback).trim() || fallback;
  let url;
  try { url = new URL(raw); } catch { throw new Error('Nova solo habla con la API oficial de Gemini. Revisa la dirección en la configuración.'); }
  const pathName = (url.pathname || '/v1beta').replace(/\/+$/, '') || '/v1beta';
  if (url.protocol !== 'https:' || url.hostname !== 'generativelanguage.googleapis.com' || !pathName.startsWith('/v1')) {
    throw new Error('Nova solo envía la clave de Gemini a Google. Quita cualquier otra dirección de la configuración.');
  }
  return 'https://generativelanguage.googleapis.com' + pathName;
}

async function stream({ messages, settings, onChunk }) {
  const key = String(settings.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) { const has = Object.prototype.hasOwnProperty.call(settings || {}, 'geminiApiKey'); const hint = has ? 'La clave est? vac?a en Ajustes.' : 'Nova no recibi? la clave guardada.'; throw new Error('Falta la clave de Gemini. ' + hint + ' Abre Ajustes > IA, pega la clave y pulsa GUARDAR.'); }
  const model = String(settings.geminiModel || process.env.GEMINI_MODEL || 'gemini-flash-latest').trim() || 'gemini-flash-latest';
  const base = officialGeminiBase(settings);
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n').trim();
  const contents = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    const role = m.role === 'assistant' ? 'model' : 'user';
    const text = String(m.content || '').trim();
    if (!text) continue;
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts[0].text += '\n\n' + text;
    else contents.push({ role, parts: [{ text }] });
  }
  if (!contents.length) contents.push({ role: 'user', parts: [{ text: 'Hola' }] });
  const temp = Number.isFinite(parseFloat(settings.temperature)) ? parseFloat(settings.temperature) : 0.5;
  const body = { contents, generationConfig: { temperature: temp, maxOutputTokens: 2048 } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const url = `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  const transient = new Set([429, 500, 502, 503, 504]);
  let res;
  let lastStatus = 0;
  let lastDetail = '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) }); }
    catch (e) { if (e && e.name === 'TimeoutError') throw new Error('Gemini tardó demasiado en responder. Revisa tu conexión o inténtalo de nuevo.'); throw new Error('No se pudo conectar con Gemini. Revisa tu conexión a internet.'); }
    if (res.ok) { lastStatus = 0; break; }
    lastStatus = res.status;
    lastDetail = '';
    try { const j = await res.json(); lastDetail = j?.error?.message || ''; } catch {}
    if (transient.has(res.status) && attempt < 2) {
      await new Promise((r) => setTimeout(r, res.status === 429 ? 2500 * (attempt + 1) : 1500 * (attempt + 1)));
      continue;
    }
    break;
  }
  if (!res || !res.ok) {
    if (lastStatus === 400 || lastStatus === 401 || lastStatus === 403) throw new Error('Gemini rechazó la solicitud. Revisa la clave API y el modelo.' + (lastDetail ? ' (' + String(lastDetail).slice(0, 140) + ')' : ''));
    if (lastStatus === 404) throw new Error(`Gemini no encontró el modelo "${model}". Prueba con "gemini-flash-latest" en Ajustes > IA.`);
    if (lastStatus === 429) throw new Error('Gemini alcanzó el límite de uso por ahora. Espera un momento y vuelve a probar, o cambia a Ollama en Ajustes > IA.');
    if (lastStatus === 503) throw new Error('Gemini está saturado ahora mismo (alta demanda). Espera un momento y vuelve a probar. Si sigue así, cambia a Ollama en Ajustes > IA o prueba otro modelo.');
    if (lastStatus === 500 || lastStatus === 502 || lastStatus === 504) throw new Error('Gemini tuvo un problema temporal (' + lastStatus + '). Espera un momento y vuelve a probar.');
    throw new Error(`Gemini respondió ${lastStatus || 'sin estado'}.` + (lastDetail ? ' ' + String(lastDetail).slice(0, 140) : ''));
  }
  const dec = new TextDecoder();
  let buf = '';
  let full = '';
  for await (const part of res.body) {
    buf += dec.decode(part, { stream: true });
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      const l = line.trim();
      if (!l || !l.startsWith('data:')) continue;
      const data = l.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let obj;
      try { obj = JSON.parse(data); } catch { continue; }
      if (obj?.error?.message) throw new Error('Gemini: ' + String(obj.error.message).slice(0, 160));
      const parts = obj?.candidates?.[0]?.content?.parts || [];
      for (const p of parts) {
        const t = typeof p.text === 'string' ? p.text : '';
        if (t) { full += t; onChunk(t); }
      }
    }
  }
  if (buf.trim().startsWith('data:')) {
    const data = buf.trim().slice(5).trim();
    if (data && data !== '[DONE]') {
      try {
        const obj = JSON.parse(data);
        const parts = obj?.candidates?.[0]?.content?.parts || [];
        for (const p of parts) { const t = typeof p.text === 'string' ? p.text : ''; if (t) { full += t; onChunk(t); } }
      } catch {}
    }
  }
  return full;
}
module.exports = { stream };
