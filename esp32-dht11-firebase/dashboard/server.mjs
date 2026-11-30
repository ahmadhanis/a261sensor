import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { prepareSnapshot, measuredAnalysis, ollamaPrompt } from './dist/analysis-data.js';

const ROOT = new URL('./dist/', import.meta.url);
const MAX_BODY = 196608;
const SUMMARY_SCHEMA = {
  type: 'object', properties: { summary: { type: 'string', minLength: 1, maxLength: 600 } },
  required: ['summary'], additionalProperties: false,
};
const ASSETS = new Map([
  ['/', ['index.html', 'text/html']], ['/index.html', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']], ['/app.js', ['app.js', 'text/javascript']],
  ['/analytics.js', ['analytics.js', 'text/javascript']], ['/ollama-client.js', ['ollama-client.js', 'text/javascript']],
  ['/analysis-data.js', ['analysis-data.js', 'text/javascript']], ['/firebase-client.js', ['firebase-client.js', 'text/javascript']],
]);

export function createDashboardServer({
  ollamaUrl = process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
  model = process.env.OLLAMA_MODEL || 'gemma3:270m',
  fetchImpl = fetch, timeoutMs = 120000,
} = {}) {
  const base = new URL(ollamaUrl);
  if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) || base.username || base.password || base.search || base.hash || base.pathname !== '/') {
    throw new Error('OLLAMA_URL must be a local HTTP address, for example http://127.0.0.1:11434.');
  }
  if (!/^[A-Za-z0-9_.:/-]{1,100}$/.test(model)) throw new Error('Invalid OLLAMA_MODEL setting.');

  return createServer(async (req, res) => {
    const port = res.socket.localPort;
    const hosts = [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`];
    const send = (status, body) => {
      if (res.destroyed) return;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (!hosts.includes(req.headers.host)) { send(403, { error: 'Use the local dashboard URL.' }); return; }
    const url = new URL(req.url, `http://${req.headers.host}`);
    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
      if (url.pathname === '/api/ollama/status' && req.method === 'GET') {
        let response;
        try { response = await fetchImpl(new URL('/api/tags', base), { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) }); }
        catch { send(503, { ready: false, model, error: 'Ollama is not reachable. Open Ollama on this computer, then check again.' }); return; }
        if (!response.ok) { send(502, { ready: false, model, error: 'Ollama could not list its installed models.' }); return; }
        const data = await response.json();
        const installed = data.models?.some((item) => item.name === model || item.model === model) === true;
        send(installed ? 200 : 503, { ready: installed, model, error: installed ? null : `Model not installed. Run: ollama pull ${model}` });
        return;
      }
      if (url.pathname === '/api/ollama/analyze') {
        if (req.method !== 'POST') { send(405, { error: 'Use POST for analysis.' }); return; }
        if (req.headers.origin && req.headers.origin !== url.origin) { send(403, { error: 'Request analysis from the local dashboard.' }); return; }
        if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) { send(415, { error: 'Send JSON readings.' }); return; }
        if (Number(req.headers['content-length']) > MAX_BODY) { send(413, { error: 'Too many readings in this request.' }); return; }
        let bytes = 0; const chunks = [];
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > MAX_BODY) { send(413, { error: 'Too many readings in this request.' }); return; }
          chunks.push(chunk);
        }
        let snapshot;
        try { snapshot = prepareSnapshot(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch (error) { send(400, { error: error instanceof SyntaxError ? 'Send valid JSON readings.' : error.message }); return; }
        let response;
        try {
          response = await fetchImpl(new URL('/api/chat', base), {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model, stream: false, format: SUMMARY_SCHEMA,
              messages: [{ role: 'user', content: ollamaPrompt(snapshot) }],
              options: { temperature: 0, num_predict: 180, num_ctx: 2048 },
            }),
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]),
          });
        } catch {
          send(504, { error: 'Ollama did not respond in time. Check that it is running and try again.' }); return;
        }
        if (!response.ok) {
          send(response.status === 404 ? 503 : 502, { error: response.status === 404 ? `Model not installed. Run: ollama pull ${model}` : 'Ollama could not complete the analysis. Please try again.' }); return;
        }
        const generated = await response.json();
        if (!generated.done || generated.done_reason !== 'stop') { send(502, { error: 'Ollama returned an incomplete response. Please try again.' }); return; }
        let summary;
        try { summary = JSON.parse(generated.message?.content).summary; } catch { /* Report malformed model output below. */ }
        if (typeof summary !== 'string' || !summary.trim() || summary.length > 600) { send(502, { error: 'Ollama returned an invalid summary. Please try again.' }); return; }
        send(200, {
          analysis: measuredAnalysis(snapshot, summary.trim()), model, analyzedAt: Date.now(),
          statistics: snapshot.statistics, sourceTimestamp: snapshot.latest.timestamp,
        });
        return;
      }
      if (ASSETS.has(url.pathname) && ['GET', 'HEAD'].includes(req.method)) {
        const [name, type] = ASSETS.get(url.pathname);
        const data = await readFile(new URL(name, ROOT));
        res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
        res.end(req.method === 'HEAD' ? undefined : data);
        return;
      }
      send(404, { error: 'Not found.' });
    } catch { send(500, { error: 'The local dashboard request could not be completed.' }); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080);
  const server = createDashboardServer();
  server.on('error', (error) => { console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Close the other server or choose PORT.` : 'Could not start the local dashboard.'); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`Dashboard: http://localhost:${port}\nLocal AI: ${process.env.OLLAMA_MODEL || 'gemma3:270m'} through Ollama`));
}
