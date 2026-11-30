import { AI_CONFIG, checkOllama, analyzeWithOllama } from './ollama-client.js';
import { prepareSnapshot, validateAnalysis } from './analysis-data.js';

const element = (id) => document.getElementById(id);
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const ai = { device: null, busy: false, generation: 0, controller: null, model: AI_CONFIG.model, report: null, error: false, ready: false, checking: false, connectionMessage: 'Checking local Ollama…' };

function currentSnapshot() {
  return window.getFieldworkSnapshot?.() || { deviceId: 'esp32-01', latest: {}, readings: [] };
}

function updatePanel() {
  const snapshot = currentSnapshot();
  if (ai.device !== snapshot.deviceId) {
    ai.generation++;
    ai.controller?.abort();
    ai.device = snapshot.deviceId;
    ai.busy = false; ai.report = null; ai.error = false;
    element('ai-report').hidden = true;
    element('ai-error').hidden = true;
    element('ai-loading').hidden = true;
    element('ai-empty').hidden = false;
  }
  const rows = snapshot.readings;
  element('ai-scope').textContent = rows.length
    ? `${snapshot.deviceId} · ${rows.length.toLocaleString()} readings · ${time.format(new Date(rows[0].timestamp))}–${time.format(new Date(rows.at(-1).timestamp))}`
    : `${snapshot.deviceId} · waiting for saved readings`;
  element('analyze-readings').disabled = ai.busy || !ai.ready || rows.length < 3;
  element('analyze-readings').setAttribute('aria-busy', String(ai.busy));
  if (!ai.busy) {
    element('ai-status').textContent = !ai.ready ? ai.connectionMessage : rows.length < 3
      ? 'At least 3 saved readings are needed for trend analysis.'
      : 'Runs on demand on this computer. Gemma summarizes observed trends; JavaScript calculates the measured values. Relay control stays manual.';
  }
  if (ai.report) {
    const stats = ai.report.statistics;
    const newer = rows.at(-1)?.timestamp !== stats.end || rows.length !== stats.readingCount;
    element('ai-report-meta').textContent = `Analyzed ${dateTime.format(new Date(ai.report.analyzedAt))} · ${stats.readingCount} measured readings over ${stats.spanMinutes.toFixed(1)} minutes · local model ${ai.report.model}${newer ? ' · New readings available; analyze again to update.' : ''}`;
  }
}

function reportError(error) {
  if (error.name === 'AbortError') return 'Analysis was cancelled or timed out. You can try again.';
  const message = String(error.message || '');
  if (error instanceof TypeError || /fetch|network/i.test(message)) return 'Could not reach the local server. Run node dashboard/server.mjs, then check Ollama again.';
  return /^(Ollama|Model not installed|At least|The local)/.test(message) ? message : 'The local model could not complete the analysis. Please try again.';
}

async function checkConnection() {
  if (ai.checking) return;
  ai.checking = true;
  element('check-ollama').disabled = true;
  ai.connectionMessage = 'Checking local Ollama…';
  updatePanel();
  const status = await checkOllama();
  ai.ready = status.ready === true;
  ai.model = status.model || AI_CONFIG.model;
  ai.connectionMessage = status.error || 'Local Ollama is ready.';
  element('ai-model').textContent = `${ai.model} · local`;
  ai.checking = false;
  element('check-ollama').disabled = false;
  updatePanel();
}

function showList(id, items, empty) {
  const list = element(id);
  list.replaceChildren();
  for (const item of items.length ? items : [empty]) {
    const row = document.createElement('li'); row.textContent = item; list.append(row);
  }
}

async function analyze() {
  if (ai.busy || !ai.ready) return;
  let snapshot;
  try { snapshot = prepareSnapshot(currentSnapshot()); }
  catch (error) { element('ai-error').textContent = reportError(error); element('ai-error').hidden = false; return; }
  const generation = ai.generation;
  const controller = new AbortController();
  ai.controller = controller;
  ai.busy = true;
  ai.error = false;
  element('ai-error').hidden = true;
  element('ai-report').hidden = true;
  element('ai-empty').hidden = true;
  element('ai-loading').hidden = false;
  element('ai-status').textContent = 'Ollama is summarizing this snapshot locally. New sensor readings continue to refresh.';
  updatePanel();
  try {
    const result = await analyzeWithOllama(currentSnapshot(), controller.signal);
    if (generation !== ai.generation) return;
    const analysis = validateAnalysis(result.analysis);
    element('ai-summary').textContent = analysis.summary;
    element('ai-temperature-trend').textContent = analysis.temperatureTrend;
    element('ai-humidity-trend').textContent = analysis.humidityTrend;
    showList('ai-anomalies', analysis.anomalies, 'No sampling gaps detected in this snapshot.');
    showList('ai-recommendations', analysis.recommendations, 'Continue collecting readings to observe longer-term patterns.');
    showList('ai-limitations', analysis.limitations, 'Interpretation applies only to the supplied readings.');
    ai.report = { statistics: result.statistics, analyzedAt: result.analyzedAt, model: result.model };
    element('ai-report').hidden = false;
  } catch (error) {
    if (generation !== ai.generation) return;
    ai.error = true;
    ai.report = null;
    element('ai-error').textContent = reportError(error);
    element('ai-error').hidden = false;
    element('ai-empty').hidden = false;
  } finally {
    if (generation === ai.generation) { ai.busy = false; element('ai-loading').hidden = true; updatePanel(); }
  }
}

element('analyze-readings').addEventListener('click', analyze);
element('check-ollama').addEventListener('click', checkConnection);
window.addEventListener('fieldwork:data', updatePanel);
window.addEventListener('online', updatePanel);
window.addEventListener('offline', updatePanel);
updatePanel();
checkConnection();
