// Optional Firebase page Analytics only. Local Ollama does not use this key.
// Sensor data stays in the IoT database configured in app.js.
export const firebaseConfig = Object.freeze({
  apiKey: '',
  authDomain: 'ai-projects-abf22.firebaseapp.com',
  projectId: 'ai-projects-abf22',
  storageBucket: 'ai-projects-abf22.firebasestorage.app',
  messagingSenderId: '125313470603',
  appId: '1:125313470603:web:d2500a48add5b32ec9048e',
  measurementId: 'G-87WJLED12G',
});

export const ANALYTICS_ENABLED = true;

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0';
let appPromise;

export function isFirebaseConfigured() {
  return typeof firebaseConfig.apiKey === 'string' && firebaseConfig.apiKey.trim().length > 0;
}

export function getFirebaseApp() {
  if (!isFirebaseConfigured()) return Promise.reject(new Error('Firebase API key is not configured.'));
  if (!appPromise) {
    appPromise = import(`${SDK}/firebase-app.js`)
      .then(({ initializeApp, getApps }) => getApps().find((app) => app.name === 'fieldwork-ai') || initializeApp(firebaseConfig, 'fieldwork-ai'))
      .catch((error) => { appPromise = null; throw error; });
  }
  return appPromise;
}

// Analytics is optional: unsupported browsers or blocked trackers must never
// interrupt live readings, relay control, or local analysis.
async function initializeAnalytics() {
  if (!ANALYTICS_ENABLED || !isFirebaseConfigured()) return;
  const { getAnalytics, isSupported } = await import(`${SDK}/firebase-analytics.js`);
  if (await isSupported()) getAnalytics(await getFirebaseApp());
}

initializeAnalytics().catch(() => { console.info('Firebase Analytics could not initialize; dashboard features remain available.'); });
