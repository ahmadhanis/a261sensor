# ESP32 Environment Monitor and Local AI Dashboard

Monitor temperature and humidity with an ESP32 and DHT11, save readings in Firebase, control a relay from a web dashboard, and summarize the readings locally using Ollama with `gemma3:270m`.

Use this guide in order for the first setup. Once everything is installed, use [Daily startup](#daily-startup).

## What runs where

```mermaid
flowchart LR
    ESP["ESP32 + DHT11"] -->|"Latest readings and history"| DB["Firebase Realtime Database"]
    DB -->|"Relay command"| ESP
    ESP --> RELAY["Relay on D18"]
    DB <-->|"Read data / save relay command"| WEB["Dashboard in your browser"]
    WEB -->|"Analyze readings"| SERVER["Local Node.js server"]
    SERVER -->|"Local inference"| AI["Ollama: gemma3:270m"]
```

The ESP32 needs Wi-Fi and internet access to send readings to Firebase. The dashboard needs internet to fetch fresh readings and send relay commands. AI inference runs on the computer running Ollama; already loaded readings can be analyzed locally without internet.

## Current configuration

| Setting | Value |
| --- | --- |
| Wi-Fi | `myUUM_Guest`, no password |
| Firebase project | `iotprojects-62001` |
| Database URL | `https://iotprojects-62001-default-rtdb.asia-southeast1.firebasedatabase.app` |
| Default device ID | `esp32-01` |
| DHT11 data pin | D4 / GPIO 4 |
| Relay input pin | D18 / GPIO 18 |
| Relay polarity | Active-high by default: `RELAY_ACTIVE_LOW = false` |
| Sensor upload interval | 5 seconds |
| Relay command poll interval | 2 seconds |
| Serial Monitor speed | 115200 baud |
| Local dashboard | `http://localhost:8080` |
| Ollama API | `http://127.0.0.1:11434` |
| AI model | `gemma3:270m` |

## 1. Prepare the hardware and software

You need:

- An ESP32 DevKit, USB data cable, and a computer.
- A DHT11 sensor/module and jumper wires.
- A relay module with an input compatible with ESP32 3.3 V logic.
- Access to the Firebase Realtime Database above, or your own database.
- [Arduino IDE](https://www.arduino.cc/en/software) for uploading the sketch.
- [Node.js](https://nodejs.org/en/download), version 22 or later, for the local dashboard server.
- [Ollama](https://ollama.com/download) for local AI.

After installing Node.js and Ollama, open a new PowerShell window and check:

```powershell
node --version
ollama --version
```

No `npm install` or AI API key is required for this app.

## 2. Wire the ESP32, DHT11, and relay

Disconnect power while wiring.

| Component pin | Connect to |
| --- | --- |
| DHT11 VCC | ESP32 3V3 |
| DHT11 DATA | ESP32 D4 / GPIO 4 |
| DHT11 GND | ESP32 GND |
| Relay IN | ESP32 D18 / GPIO 18 |
| Relay GND | Common GND with the ESP32 |
| Relay VCC | The supply required by the module, commonly 5 V |

A bare DHT11 needs a 4.7–10 kOhm pull-up resistor between DATA and 3V3. Many DHT11 modules already include it. Follow the labels on your sensor: pin order varies between modules.

Use a relay module rather than connecting a bare coil to a GPIO. Keep the DHT11 DATA signal at 3.3 V, and use a low-voltage load for initial relay testing.

## 3. Set up Firebase

The firmware and dashboard use **Realtime Database**. Open the [Firebase console](https://console.firebase.google.com/) and select `iotprojects-62001`, then open its Realtime Database.

### Publish the database rules

1. Open [firebase/database.rules.json](firebase/database.rules.json).
2. Review the database's existing rules before replacing them.
3. Copy the supplied rules into the Firebase **Rules** tab and click **Publish**.

These are public demo rules. Anyone who knows the database URL can read the allowed device fields and change relay commands. Add authentication before using this beyond a demo.

### Create the initial relay command

In the database **Data** tab, create:

```text
/devices/esp32-01/relay = false
```

Use the **boolean** type. `true` means ON and `false` means OFF. Strings such as `"true"` or `"ON"` and numbers such as `1` are not valid relay commands for this sketch.

For an empty database, you can instead import [firebase/database.example.json](firebase/database.example.json). Avoid importing it over existing readings; create the relay field manually in a database that already contains data. The example's sensor values and timestamp are placeholders until the first successful upload.

### If you use a different database

Set the same database URL in both files:

| File | Setting |
| --- | --- |
| [Arduino sketch](arduino/esp32_dht11_relay_firebase/esp32_dht11_relay_firebase.ino) | `FIREBASE_URL` |
| [Dashboard configuration](dashboard/dist/app.js) | `CONFIG.databaseUrl` |

Keep `https://` and omit the trailing slash. The current demo uses public database rules, so it does not require a Firebase login or API key for sensor data and relay control.

## 4. Configure and upload the Arduino sketch

### Install the ESP32 board package

1. Open Arduino IDE **Preferences**.
2. Add this URL to **Additional Boards Manager URLs** if ESP32 is not already available:

   ```text
   https://espressif.github.io/arduino-esp32/package_esp32_index.json
   ```

3. Open **Boards Manager** and install **esp32 by Espressif Systems**.

See the [official ESP32 installation guide](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html) for more detail.

### Install the sensor libraries

In Arduino IDE **Library Manager**, install:

- **DHT sensor library by Adafruit**.
- **Adafruit Unified Sensor**.

The required Wi-Fi and HTTPS libraries come with the ESP32 board package.

### Open and configure the project

Open:

```text
arduino/esp32_dht11_relay_firebase/esp32_dht11_relay_firebase.ino
```

Keep `firebase_ca.h` in the same sketch folder. It contains the root certificates used for HTTPS.

The settings at the top of the sketch are:

```cpp
const char* WIFI_SSID = "myUUM_Guest";
const char* FIREBASE_URL = "https://iotprojects-62001-default-rtdb.asia-southeast1.firebasedatabase.app";
const char* DEVICE_ID = "esp32-01";
const int DHT_PIN = 4;
const int RELAY_PIN = 18;
const bool RELAY_ACTIVE_LOW = false;
```

This sketch connects to an open Wi-Fi network using `WiFi.begin(WIFI_SSID)`. A network requiring a password needs both `WiFi.begin` calls updated to supply that password.

Give each ESP32 a unique `DEVICE_ID`, such as `esp32-01` or `esp32-02`. Use letters, digits, hyphens, and underscores; use at most 64 characters to match the dashboard.

Set `RELAY_ACTIVE_LOW` to `true` if your relay module switches ON when its input is LOW. The default `false` uses HIGH for ON.

### Upload and check the output

1. Connect the ESP32 using a USB data cable.
2. Select **ESP32 Dev Module**, or your board's matching entry, and the correct serial port.
3. Click **Upload**. Some boards need the **BOOT** button held when the IDE starts connecting.
4. Open **Serial Monitor** at **115200 baud**.
5. Wait for Wi-Fi to connect and the clock to synchronize.

A successful upload to Firebase produces messages similar to:

```text
Device ID: esp32-01
Connecting to myUUM_Guest...
Wi-Fi connected. Synchronizing clock...
Temperature: 28.3 C | Humidity: 55.1 % | Firebase HTTP: 200
History saved: /devices/esp32-01/history/1795651199800
```

These are illustrative values. HTTP `200` indicates the database accepted the request.

The firmware synchronizes time before using certificate-verified HTTPS. Guest Wi-Fi must allow internet/NTP access; connecting to an SSID alone does not complete a captive-portal login.

### Optional: PlatformIO

From this project folder:

```powershell
pio run
pio run --target upload
pio device monitor
```

The board and libraries are configured in [platformio.ini](platformio.ini).

## 5. Prepare Ollama and Gemma

Open Ollama on the computer that will run the dashboard. Check the installed models:

```powershell
ollama list
```

If `gemma3:270m` is missing, download it once:

```powershell
ollama pull gemma3:270m
```

You can optionally try it in the terminal:

```powershell
ollama run gemma3:270m
```

Enter `/bye` to exit the chat. The dashboard uses Ollama's API; a terminal chat does not need to remain open. Keep the Ollama application/service running.

If you run Ollama without its desktop application, start its server in a separate terminal:

```powershell
ollama serve
```

If that reports that port `11434` is already in use, Ollama may already be running. Check the service from PowerShell:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags"
```

The response should include `gemma3:270m`. See the [Ollama quickstart](https://docs.ollama.com/quickstart) for installation and local-model basics.

## 6. Start and use the dashboard

Open PowerShell in the **esp32-dht11-firebase** folder, the folder containing `platformio.ini` and `dashboard`.

Run:

```powershell
node dashboard/server.mjs
```

You should see:

```text
Dashboard: http://localhost:8080
Local AI: gemma3:270m through Ollama
```

Open **http://localhost:8080** in a modern browser on that computer. Leave the terminal running; press **Ctrl+C** when you want to stop the dashboard server.

Use this Node server for the full app. Opening `index.html` directly, using a static preview, or serving `dashboard/dist` with Python does not provide the local AI proxy. The server binds to your computer's loopback address; the ESP32 does not need to connect to this server.

### Select a device and check the readings

1. Enter the same ID used in the Arduino sketch, for example `esp32-01`.
2. Click **Connect**.
3. Check the temperature, humidity, and last sensor update.

The dashboard remembers the selected device in your browser. It refreshes about every 5 seconds. Click **Refresh** for a manual update or **Auto-refresh** to pause/resume polling. A reading older than 30 seconds is marked stale; this status is inferred from the sensor timestamp.

### Control the relay

Click **ON** or **OFF** in **Relay control**. The dashboard writes the boolean command to Firebase, and the ESP32 checks it about every 2 seconds.

The displayed state is the **stored command**, not electrical feedback from the relay contacts. Network requests can delay response. The firmware starts with the relay OFF and switches it OFF when it detects disconnected Wi-Fi, a failed command read, or a missing/invalid command. If Firebase still stores `true` when connectivity returns, the relay can turn ON again.

### View and export history

- Switch the chart between **Temperature** and **Humidity**.
- Select the latest **100**, **300**, or **1,000** readings.
- Use **Show more readings** to expand the table.
- Click **Export CSV** to download all fetched readings, not just the visible table rows.

The table shows newest first. Dashboard dates use the browser's local timezone. CSV includes Unix milliseconds and UTC time.

### Run local AI analysis

1. Keep Ollama running and confirm `gemma3:270m` is installed.
2. Wait for at least **3 saved readings** in the selected history window.
3. Click **Analyze readings**.
4. Read the Gemma commentary alongside the measured temperature/humidity trends, sampling checks, and data notes.

Use **Check Ollama** if the app was started before Ollama or the model was installed afterward.

Analysis runs only when clicked. JavaScript calculates numerical statistics from the selected readings; Gemma receives a compact qualitative description and writes a short commentary. `gemma3:270m` is a small model and may make inaccurate statements, so compare its commentary with the measured values.

AI does not change the relay. Reports describe a snapshot, are not saved to Firebase, and are cleared when you switch devices. If new readings arrive, analyze again to update the report.

## Daily startup

After the first setup:

1. Power the wired ESP32 and let it connect to Wi-Fi.
2. Open Ollama with `gemma3:270m` installed.
3. In this project folder, run `node dashboard/server.mjs`.
4. Open `http://localhost:8080` and connect to your device ID.
5. View readings, control the relay, or click **Analyze readings**.

The ESP32 continues uploading to Firebase while powered and connected, even if the dashboard is closed. Closing the dashboard does not automatically send an OFF command. Set the relay OFF explicitly if that is the command you want before closing it.

## Where readings are stored

For device `esp32-01`:

| Firebase path | Purpose |
| --- | --- |
| `/devices/esp32-01/temperature` | Latest temperature in Celsius |
| `/devices/esp32-01/humidity` | Latest relative humidity in percent |
| `/devices/esp32-01/timestamp` | Firebase server upload time, Unix milliseconds |
| `/devices/esp32-01/relay` | Boolean relay command |
| `/devices/esp32-01/history/<timestamp>` | A saved temperature, humidity, and timestamp record |

The history key is the ESP32's NTP-synchronized sample time in Unix milliseconds. The record's `timestamp` is Firebase's server upload time, so the two can differ slightly. A successful sensor upload updates the latest fields and adds the history record together while preserving the relay command.

Failed sensor reads or uploads leave the previous values unchanged. Missed readings are not queued offline. History remains until you delete it; the dashboard fetches only the selected latest records.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Arduino IDE cannot find the board or serial port | Install the ESP32 board package, use a USB data cable, and select the matching board/port. |
| Upload is stuck connecting | Try holding BOOT while upload connects, then release when writing begins. |
| `DHT11 read failed` | Check sensor pin labels, 3V3/GND/D4 wiring, and the DATA pull-up. |
| Relay behavior is reversed | Change `RELAY_ACTIVE_LOW` to match the module and upload again. |
| Repeated Wi-Fi retries | Check `myUUM_Guest`, 2.4 GHz availability, and any guest-network/captive-portal authorization. |
| Firmware waits at clock synchronization | Allow NTP/internet access; HTTPS verification needs a valid clock. |
| Firebase HTTP `401`/`403`, or dashboard permission errors | Publish the supplied database rules, including history access, and check the database URL in both the sketch and `app.js`. |
| Dashboard has no readings | Match the device ID to the sketch, check Serial Monitor for HTTP `200`, and confirm data exists under `/devices/<id>`. |
| Reading is stale | Check ESP32 power, Wi-Fi, sensor read errors, and the last timestamp. |
| `node` or `ollama` is not recognized | Install the software and reopen PowerShell so PATH is refreshed. |
| Dashboard port is already in use | Stop the previous server or choose another `PORT` as shown below. |
| AI says the local server is required | Start with `node dashboard/server.mjs` and use `http://localhost:8080`, rather than a static/hosted page. |
| Ollama is not reachable | Open Ollama, verify `/api/tags`, then click **Check Ollama**. |
| Model is not installed | Run `ollama pull gemma3:270m`, then click **Check Ollama**. |
| Analyze button is disabled | Check Ollama readiness and wait for at least 3 saved history records. |
| Model response is incomplete or times out | Wait for the current request to finish, check Ollama, and retry. The first request may need to load the model. |

### Change the local server port

In PowerShell, before starting the server:

```powershell
$env:PORT = "8081"
node dashboard/server.mjs
```

Then open `http://localhost:8081`. To return to the default in that terminal:

```powershell
Remove-Item Env:PORT
```

Advanced model/endpoint settings and API tests are documented in the [dashboard README](dashboard/README.md).

## Project files

| Location | Purpose |
| --- | --- |
| [Arduino sketch](arduino/esp32_dht11_relay_firebase/esp32_dht11_relay_firebase.ino) | ESP32 sensor upload and relay control |
| [firebase_ca.h](arduino/esp32_dht11_relay_firebase/firebase_ca.h) | HTTPS trust certificates |
| [firebase/database.rules.json](firebase/database.rules.json) | Public demo rules for device fields/history |
| [firebase/database.example.json](firebase/database.example.json) | Initial values for an empty database |
| [dashboard/dist](dashboard/dist) | Dashboard HTML, CSS, and browser JavaScript |
| [dashboard/server.mjs](dashboard/server.mjs) | Local web server and Ollama proxy |
| [dashboard/tests](dashboard/tests) | Local API tests |
| [platformio.ini](platformio.ini) | Optional PlatformIO build configuration |

The optional Firebase page Analytics key remains blank and is independent of sensor access and local AI. Ollama does not need a Gemini API key, Firebase AI Logic, or App Check setup. The hosted/static dashboard can still display Firebase data and relay controls, but local Ollama analysis requires the local Node server.
