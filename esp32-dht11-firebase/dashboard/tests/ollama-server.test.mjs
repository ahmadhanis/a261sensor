import test from 'node:test';
import assert from 'node:assert/strict';
import { createDashboardServer } from '../server.mjs';

const snapshot = {
  deviceId: 'esp32-01', latest: { temperature: 28, humidity: 57, timestamp: 1700000040000, relay: false },
  readings: [0, 5000, 10000, 40000].map((offset, index) => ({ timestamp: 1700000000000 + offset, temperature: 25 + index, humidity: 60 - index })),
};
const post = (value = snapshot) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
const generated = (content = '{"summary":"Temperature rose while humidity fell."}', extra = {}) => Response.json({ done: true, done_reason: 'stop', message: { content }, ...extra });

async function start(t, fetchImpl, options = {}) {
  const server = createDashboardServer({ fetchImpl, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('status checks the installed model without starting inference', async (t) => {
  const url = await start(t, async (target) => {
    assert.equal(String(target), 'http://127.0.0.1:11434/api/tags');
    return Response.json({ models: [{ name: 'gemma3:270m' }] });
  });
  const response = await fetch(`${url}/api/ollama/status`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ready: true, model: 'gemma3:270m', error: null });
});

test('missing model and stopped Ollama have actionable errors', async (t) => {
  const missing = await start(t, async () => Response.json({ models: [] }));
  const missingResponse = await fetch(`${missing}/api/ollama/status`);
  assert.equal(missingResponse.status, 503);
  assert.match((await missingResponse.json()).error, /ollama pull gemma3:270m/);
  const stopped = await start(t, async () => { throw new Error('internal network details'); });
  const stoppedResponse = await fetch(`${stopped}/api/ollama/status`);
  assert.equal(stoppedResponse.status, 503);
  assert.match((await stoppedResponse.json()).error, /Open Ollama/);
});

test('analysis uses local Gemma and preserves exact measured values', async (t) => {
  const url = await start(t, async (target, options) => {
    assert.equal(String(target), 'http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'gemma3:270m');
    assert.equal(body.stream, false);
    assert.equal(body.format.type, 'object');
    assert.deepEqual(body.format.required, ['summary']);
    assert.match(body.messages[0].content, /Temperature increased/);
    assert.match(body.messages[0].content, /Humidity decreased/);
    assert.match(body.messages[0].content, /Gaps exist/);
    assert.equal(body.messages[0].content.includes('1700000'), false);
    return generated();
  });
  const response = await fetch(`${url}/api/ollama/analyze`, post());
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.analysis.summary, 'Temperature rose while humidity fell.');
  assert.equal(result.statistics.temperature.mean, 26.5);
  assert.equal(result.statistics.humidity.change, -3);
  assert.equal(result.statistics.gapCount, 1);
  assert.match(result.analysis.temperatureTrend, /25\.0 to 28\.0/);
  assert.match(result.analysis.humidityTrend, /-3\.0 percentage points/);
  assert.equal(result.model, 'gemma3:270m');
});

test('invalid data is rejected before calling the model', async (t) => {
  const url = await start(t, async () => { throw new Error('Model must not be called'); });
  assert.equal((await fetch(`${url}/api/ollama/analyze`, post({ ...snapshot, readings: [] }))).status, 400);
  assert.equal((await fetch(`${url}/api/ollama/analyze`, post({ ...snapshot, readings: [{ timestamp: null }] }))).status, 400);
  assert.equal((await fetch(`${url}/api/ollama/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' })).status, 400);
  assert.equal((await fetch(`${url}/api/ollama/analyze`, { method: 'POST', body: 'text' })).status, 415);
  assert.equal((await fetch(`${url}/api/ollama/analyze`, { ...post(), headers: { 'Content-Type': 'application/json', Origin: 'https://other.example' } })).status, 403);
  assert.equal((await fetch(`${url}/api/ollama/analyze`)).status, 405);
  assert.equal((await fetch(`${url}/.env`)).status, 404);
  assert.equal((await fetch(`${url}/../server.mjs`)).status, 404);
});

test('large requests are bounded', async (t) => {
  const url = await start(t, async () => { throw new Error('Model must not be called'); });
  const response = await fetch(`${url}/api/ollama/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ' '.repeat(196609) });
  assert.equal(response.status, 413);
});

test('invalid or truncated model output is an error, never a fabricated report', async (t) => {
  for (const [content, extra] of [['not json', {}], ['{"summary":""}', {}], ['{"summary":"ok"}', { done_reason: 'length' }]]) {
    const url = await start(t, async () => generated(content, extra));
    const response = await fetch(`${url}/api/ollama/analyze`, post());
    assert.equal(response.status, 502);
    const data = await response.json();
    assert.equal(data.analysis, undefined);
  }
});

test('model errors and timeouts are reported without leaking internal errors', async (t) => {
  const missing = await start(t, async () => new Response('internal path details', { status: 404 }));
  const response = await fetch(`${missing}/api/ollama/analyze`, post());
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /ollama pull gemma3:270m/);
  const timeout = await start(t, async (_target, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })), { timeoutMs: 15 });
  const timeoutResponse = await fetch(`${timeout}/api/ollama/analyze`, post());
  assert.equal(timeoutResponse.status, 504);
  assert.match((await timeoutResponse.json()).error, /did not respond in time/);
});

test('a browser cancelling analysis aborts the upstream Ollama request', async (t) => {
  let started;
  const began = new Promise((resolve) => { started = resolve; });
  let aborted;
  const ended = new Promise((resolve) => { aborted = resolve; });
  const url = await start(t, async (_target, options) => new Promise((_resolve, reject) => {
    started();
    options.signal.addEventListener('abort', () => { aborted(); reject(options.signal.reason); }, { once: true });
  }));
  const controller = new AbortController();
  const pending = fetch(`${url}/api/ollama/analyze`, { ...post(), signal: controller.signal });
  await began;
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await ended;
});

test('proxy cannot be pointed at a remote or authenticated URL', () => {
  assert.throws(() => createDashboardServer({ ollamaUrl: 'https://remote.example' }), /local HTTP address/);
  assert.throws(() => createDashboardServer({ ollamaUrl: 'http://user:pass@localhost:11434' }), /local HTTP address/);
});
