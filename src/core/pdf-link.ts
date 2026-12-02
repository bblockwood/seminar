// Slides from a web address (Ben, 2026-12-02): the address a person pastes, and the link that
// loads the same deck for whoever opens it. DOM-free.

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The address to fetch, or null if what was typed is not one this app will fetch. Only https
 * (plain http for this computer itself, for development); "example.org/a.pdf" gets https put in
 * front. A link to a file's page on GitHub becomes the link to the file itself.
 */
export function parsePdfUrl(input: string): URL | null {
  const text = input.trim();
  if (text === "" || /\s/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.username !== "" || url.password !== "") return null;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL.has(url.hostname))) return null;
  if (!url.hostname.includes(".") && !LOCAL.has(url.hostname)) return null;
  const blob = url.hostname === "github.com" ? /^\/([^/]+)\/([^/]+)\/blob\/(.+)$/.exec(url.pathname) : null;
  if (blob) return new URL(`https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}`);
  url.hash = "";
  return url;
}

/** The link that loads `pdf` when opened: the app's own address with the PDF's after `#pdf=`. */
export function pdfLink(app: string, pdf: string): string {
  return `${app.replace(/#.*$/, "")}#pdf=${encodeURIComponent(pdf)}`;
}

/** The PDF address in such a link's hash, or null. */
export function pdfUrlFromHash(hash: string): URL | null {
  const found = /^#pdf=(.+)$/.exec(hash)?.[1];
  if (!found) return null;
  try {
    return parsePdfUrl(decodeURIComponent(found));
  } catch {
    return null;
  }
}

/** A name for the talk until the PDF's own title is known: the file's name in the address. */
export function nameFromUrl(url: URL): string {
  const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // keep it as written
  }
  return name || url.hostname;
}

/** A PDF starts with "%PDF-", possibly after a little junk. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}
