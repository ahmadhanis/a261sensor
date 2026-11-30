export const AI_CONFIG = Object.freeze({
  model: 'gemma3:270m',
  statusUrl: '/api/ollama/status',
  analysisUrl: '/api/ollama/analyze',
  timeoutMs: 125000,
});

export async function checkOllama() {
  try {
    const response = await fetch(AI_CONFIG.statusUrl, { cache: 'no-store', signal: AbortSignal.timeout(7000) });
    if (response.status === 404 || !response.headers.get('content-type')?.includes('application/json')) {
      return { ready: false, model: AI_CONFIG.model, error: 'Local AI needs the dashboard server. Run node dashboard/server.mjs and open http://localhost:8080.' };
    }
    return await response.json();
  } catch {
    return { ready: false, model: AI_CONFIG.model, error: 'Could not reach the local dashboard server. Run node dashboard/server.mjs and check again.' };
  }
}

export async function analyzeWithOllama(snapshot, signal) {
  const response = await fetch(AI_CONFIG.analysisUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snapshot),
    signal: AbortSignal.any([signal, AbortSignal.timeout(AI_CONFIG.timeoutMs)]),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The local AI request failed.');
  return data;
}
