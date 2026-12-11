// Finds out why this device can't connect to the others. A browser says nothing about why a
// WebSocket failed, so the page asks around: is there a network at all, does the relay answer
// over plain https, and what does the relay say about this page's address and this talk's room.
import { relayHttpUrl } from "../core/link-problem";
import type { LinkProblem } from "../core/link-problem";
import { RELAY_URLS } from "./relay-client";

const TIMEOUT_MS = 5000;

async function reaches(url: string, init: RequestInit): Promise<Response | null> {
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: stop.signal, ...init });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Call when the connection has stayed down for a few seconds. Null when nothing can be told. */
export async function whyNotConnected(roomId: string): Promise<LinkProblem | null> {
  if (navigator.onLine === false) return "offline";
  // The site itself, past the service worker's copies (it lets its own script through to the network).
  const site = await reaches(`${import.meta.env.BASE_URL}sw.js?probe=${Date.now()}`, { method: "HEAD" });
  if (!site) return "offline";
  let answered = false;
  for (const relay of RELAY_URLS) {
    const base = relayHttpUrl(relay);
    // What the relay itself says: is this page's address accepted, and is the room full?
    const check = await reaches(`${base}/check/${roomId}`, { mode: "cors" });
    if (check?.ok) {
      answered = true;
      try {
        const said = (await check.json()) as { allowed?: unknown; full?: unknown };
        if (said.allowed === false) return "refused";
        if (said.full === true) return "full";
      } catch {
        // an older relay: it answers, and that is all that is known
      }
      continue;
    }
    // An older relay has no /check, and a filter may strip what makes the answer readable: any
    // answer at all still shows that the address can be reached.
    if (check || (await reaches(`${base}/health`, { mode: "no-cors" }))) answered = true;
  }
  return answered ? "no-live" : "blocked";
}
