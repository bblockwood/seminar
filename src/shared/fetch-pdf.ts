// Fetches a PDF from a web address the person gave (Ben, 2026-12-02). The browser asks that site
// directly: no cookies, no referrer, and nothing passes through a server of ours. A site that does
// not allow other sites to read its files can't be loaded from, and the browser does not say that
// this is why, so the message names it as the likely reason.
import { looksLikePdf } from "../core/pdf-link";
import { DeckError } from "./deck";

const MAX_BYTES = 300 * 1024 * 1024;

export async function fetchPdf(url: URL, onProgress: (fraction: number) => void): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(url, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer", redirect: "follow" });
  } catch {
    throw new DeckError(
      `Could not load from ${url.hostname}. Either it can't be reached, or that site does not let other sites load its files. Download the PDF and open it from this device instead.`,
    );
  }
  if (!response.ok) throw new DeckError(`${url.hostname} answered "${response.status}" for that address. Check the link.`);
  const total = Number(response.headers.get("content-length")) || 0;
  if (total > MAX_BYTES) throw new DeckError("That file is too large to load from a link.");
  const reader = response.body?.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      if (got > MAX_BYTES) {
        void reader.cancel();
        throw new DeckError("That file is too large to load from a link.");
      }
      if (total > 0) onProgress(Math.min(1, got / total));
    }
  } else {
    const all = new Uint8Array(await response.arrayBuffer());
    parts.push(all);
    got = all.length;
  }
  const bytes = new Uint8Array(got);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  if (!looksLikePdf(bytes)) throw new DeckError("That address did not give a PDF. Link to the PDF file itself, not to a page that shows it.");
  return bytes.buffer;
}
