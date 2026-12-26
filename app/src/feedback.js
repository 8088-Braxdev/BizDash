// Feedback goes to the BizDash inbox by email (FormSubmit relay, no API key
// in the browser). FormSubmit can take many seconds to answer, so the dialog
// shows success at once and delivery runs in the background. Each message
// stays in a small local queue until FormSubmit accepts it, and pending
// messages are retried when the app opens again or comes back online.
const FEEDBACK_ENDPOINT =
  "https://formsubmit.co/ajax/braxtonbruzzzy@gmail.com";
const STORAGE_KEY = "bizdash_feedback_queue";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 10;

const inFlight = new Set();

function readQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    const cutoff = Date.now() - MAX_AGE_MS;
    return list.filter(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.createdAt === "number" &&
        item.createdAt >= cutoff &&
        item.payload &&
        typeof item.payload === "object",
    );
  } catch (error) {
    console.error("Could not read pending feedback", error);
    return [];
  }
}

function writeQueue(list) {
  try {
    if (list.length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-MAX_ITEMS)));
  } catch (error) {
    console.error("Could not save pending feedback", error);
  }
}

function removeFromQueue(id) {
  writeQueue(readQueue().filter((item) => item.id !== id));
}

async function deliver(item) {
  if (inFlight.has(item.id)) return false;
  inFlight.add(item.id);
  try {
    const response = await fetch(FEEDBACK_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(item.payload),
      keepalive: true,
    });
    if (!response.ok) return false;
    removeFromQueue(item.id);
    return true;
  } catch (error) {
    console.warn("Feedback will be retried later", error);
    return false;
  } finally {
    inFlight.delete(item.id);
  }
}

// Queue the message and start the send in the background. The caller can show
// the thank-you screen at once; a failed send stays queued for a retry.
export function sendFeedback(payload) {
  const item = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    createdAt: Date.now(),
    payload,
  };
  const queue = readQueue();
  queue.push(item);
  writeQueue(queue);
  return deliver(item);
}

// Retry messages that are still waiting from an earlier send.
export function flushPendingFeedback() {
  readQueue().forEach((item) => {
    deliver(item);
  });
}
