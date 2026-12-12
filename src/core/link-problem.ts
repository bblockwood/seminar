// Why a device is not connected to the others (Ben, 2026-12-11, after a room computer that could
// load the slides but not reach the relay). DOM-free: the probing is in src/shared/link-probe.ts.

export type LinkProblem =
  /** The device has no network at all. */
  | "offline"
  /** The site loads but nothing at the relay's address answers: a filter is in the way. */
  | "blocked"
  /** The relay answers over https but the live connection (a WebSocket) can't be made. */
  | "no-live"
  /** The relay does not accept connections from the address this page was opened at. */
  | "refused"
  /** The talk already has as many devices as a talk holds. */
  | "full";

/** The relay's plain https address, for asking it questions: wss://host → https://host. */
export function relayHttpUrl(relayUrl: string): string {
  return relayUrl.replace(/^ws/, "http").replace(/\/+$/, "");
}

/** The relay addresses to try, in order, from the build's setting (one, or several with commas). */
export function relayUrls(setting: string | undefined): string[] {
  return (setting ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/** What the page where a view is chosen says. `site` is where the page was opened; `relays` the relay hosts tried. */
export function linkProblemText(problem: LinkProblem | null, site: string, relays: readonly string[]): string {
  const still = "The slides still work on this device.";
  switch (problem) {
    case "offline":
      return `No network connection here, so other devices can't join. ${still}`;
    case "blocked":
      return `This network is blocking the connection to other devices: it can't reach ${relays.join(" or ")}. ${still}`;
    case "no-live":
      return `This network loads pages but blocks the live connection to other devices (WebSockets). ${still}`;
    case "refused":
      return `Other devices can't join from here: the relay does not accept connections from ${site}. ${still}`;
    case "full":
      return `This talk already has as many devices as a talk can hold. Close it on one of them, or wait a few minutes. ${still}`;
    default:
      return "Not connected: other devices can't join right now.";
  }
}
