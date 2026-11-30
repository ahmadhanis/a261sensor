# Fieldwork sensor dashboard

Plain HTML, CSS, and JavaScript with a small, dependency-free Node.js server for local Ollama analysis. No npm install, cloud AI key, or framework is needed.

For the complete first-time setup, including **Arduino wiring/upload, Firebase rules, Ollama installation, and daily startup**, follow the [main app guide](../README.md).

## Open locally

From this project's root folder, run:

```powershell
node dashboard/server.mjs
```

Open `http://localhost:8080` on the computer running Ollama. Keep Ollama open with `gemma3:270m` installed. The server binds only to `127.0.0.1` and proxies AI requests to local Ollama, so no CORS changes or exposed Ollama port are needed. Node.js 22 or later is required.

Leave that terminal open while using the dashboard. Press **Ctrl+C** to stop the server. If your terminal is already inside the `dashboard` folder, use `node server.mjs` instead.

## Using the dashboard

| Task | Steps |
| --- | --- |
| Choose an ESP32 | Enter the sketch's `DEVICE_ID`, then click **Connect**. The browser remembers the ID. |
| Read current values | Check the temperature, humidity, last sensor update, and online/stale status. |
| Refresh readings | Leave automatic refresh enabled, or click **Refresh**. Use **Auto-refresh** to pause/resume polling. |
| Change the relay command | Click **ON** or **OFF**. The buttons report Firebase's stored command, not physical relay feedback. |
| Inspect a chart | Select **Temperature** or **Humidity**, then choose the latest 100, 300, or 1,000 readings. |
| Read the table | Scroll to **Reading history** and use **Show more readings**. Newest records are first. |
| Download data | Click **Export CSV**; the download includes every fetched record, not only the visible rows. |
| Analyze locally | Wait for at least 3 saved readings, then click **Analyze readings**. Read the model commentary alongside the measured values. |
| Recheck the AI service | Open Ollama and click **Check Ollama** after starting the service or installing the model. |

The ESP32 keeps uploading when the dashboard is closed, provided it remains powered and online. Closing this page or server does not send an OFF command to the relay.

## Files

- `dist/index.html`: dashboard layout.
- `dist/styles.css`: responsive styling.
- `dist/app.js`: Firebase reads, relay commands, history chart, and CSV download. Change `CONFIG.databaseUrl` or `CONFIG.defaultDevice` here if needed.
- `dist/firebase-client.js`: optional Firebase page Analytics, independent of AI. The API key remains blank and page Analytics stays inactive.
- `dist/analytics.js`: on-demand local AI analysis and its UI.
- `dist/ollama-client.js`: local proxy endpoints and request timeout.
- `server.mjs`: local HTTP server, Ollama model status, bounded requests, and inference proxy.
- `dist/analysis-data.js`: measured statistics, local model prompt, input validation, and output validation.

The device defaults to `esp32-01`. Enter another device ID and press **Connect** to switch; the choice is remembered in your browser. The dashboard refreshes every 5 seconds and lets you pause automatic refresh or refresh manually. History requests fetch only the selected latest 100, 300, or 1,000 records; the table shows newest first and CSV includes all fetched records. Chart statistics apply to the fetched records.

Latest values are read individually from `/devices/<device-id>/temperature`, `humidity`, `timestamp`, and `relay`. History comes from `/devices/<device-id>/history`, queried by its timestamp keys (`orderBy="$key"`) without requiring a custom Firebase index. Fetched rows are sorted by their stored server timestamp for display. The supplied `firebase/database.rules.json` supports the dashboard without granting reads to the whole device or database. Publish that rules file if you have not already done so. Times are shown in the browser's local timezone; CSV also includes UTC and Unix milliseconds.

The ON/OFF buttons write only the boolean `/devices/<device-id>/relay`. They show the command confirmed by Firebase. The firmware polls it every 2 seconds; physical relay feedback is not available. A stale or disconnected device may apply a saved ON command when it reconnects. Freshness is inferred from the sensor timestamp (30-second threshold), not a hardware heartbeat.

No sample readings are displayed as live data. Empty, stale, disconnected, and permission-denied states are shown explicitly. Google Fonts is optional and falls back to a local sans-serif font.

## Local Ollama analysis

The AI provider is **Ollama**, using your installed **gemma3:270m** model at `http://127.0.0.1:11434`. No Gemini or Firebase AI Logic requests are made. The existing sensor database and relay paths remain unchanged.

1. Open Ollama. Check `ollama list` for `gemma3:270m`; if missing, run `ollama pull gemma3:270m`.
2. From this project's root folder, run `node dashboard/server.mjs`.
3. Open `http://localhost:8080`, wait for at least 3 saved readings, then click **Analyze readings**. Use **Check Ollama** if you start Ollama after opening the dashboard.

All selected readings (up to 1,000) are processed locally to calculate exact first/last values, ranges, means, net changes, sampling intervals, and gaps. Gemma receives a compact qualitative description of the observed directions and gaps and writes a short commentary. Numerical trends, sampling checks, and suggested checks are produced from measured data in JavaScript, not model arithmetic. The panel labels these separately. This small model can make inaccurate statements; compare its commentary with the measured values.

Analysis runs only when clicked. It does not control the relay or save reports to Firebase. Changing device discards the previous report and cancels its in-progress request. New readings are flagged without triggering inference automatically. Missing models, a stopped Ollama service, incomplete output, and timeouts produce visible errors instead of fabricated reports. Previously loaded readings can be analyzed without internet access while the local server and Ollama are running; fetching fresh Firebase readings still needs internet.

The local server accepts only the required static files and AI endpoints, checks browser request origins, bounds request sizes, and aborts inference requests when the browser cancels. It does not expose credentials, change Ollama settings, or download models automatically.

Optional settings, in PowerShell before starting the server:

```powershell
$env:PORT = "8081"
$env:OLLAMA_MODEL = "gemma3:270m"
$env:OLLAMA_URL = "http://127.0.0.1:11434"
node dashboard/server.mjs
```

`OLLAMA_URL` must be a loopback HTTP address. Open the dashboard on the selected port. A hosted/static-only copy can still show Firebase readings and relay controls, but local AI requires the Node server on your computer. Its panel explains how to open the local dashboard. Serving only `dashboard/dist` with Python does not provide the Ollama proxy.

The optional Firebase page Analytics module is separate from local AI; its removed API key stays blank. No AI API key or Firebase App Check setup is required for Ollama.

Run API tests with `node --test dashboard/tests/ollama-server.test.mjs`.

## Quick checks and troubleshooting

Run these from the project root in PowerShell:

```powershell
node --version
ollama list
Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags"
```

With the dashboard server running, its status endpoint can be checked with:

```powershell
Invoke-RestMethod -Uri "http://localhost:8080/api/ollama/status"
```

When the model is available, this reports `ready: true` and `model: gemma3:270m`. If the page says a local server is required, check that it was opened at `http://localhost:8080` and started with Node rather than a static-only server. If port 8080 is occupied, set `$env:PORT = "8081"` before starting and open the matching URL.

An unavailable model needs `ollama pull gemma3:270m`. A disabled Analyze button also requires at least 3 saved readings. For empty or stale readings and Firebase permission errors, see the [main troubleshooting guide](../README.md#troubleshooting).

References: [Ollama chat API](https://docs.ollama.com/api/chat), [structured JSON output](https://docs.ollama.com/capabilities/structured-outputs), [Gemma 3 270M](https://ollama.com/library/gemma3:270m).

Firebase access follows the existing public demo rules. Anyone with the database URL can access those allowed paths; the website's audience does not change Firebase's rules.

See [Firebase REST queries](https://firebase.google.com/docs/database/rest/retrieve-data#filtering-data) for the history query format. The `.openai/hosting.json` file describes optional Sites hosting; it is not needed to run locally.
