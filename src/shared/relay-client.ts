// Relay connection (SPEC §8): encrypts and orders messages, reconnects by itself with backoff
// and jitter from 0.5 s up to 10 s. Nothing here ever blocks the caller: with the relay down,
// `send` simply drops the message, and the room PC keeps presenting.
import { relayUrls } from "../core/link-problem";
import { Channel } from "../core/protocol";
import type { Envelope, Message } from "../core/protocol";

/**
 * The relay's addresses, the preferred one first (Ben, 2026-12-11): one under the site's own
 * domain, then the workers.dev one, since a room's network may block either. Both reach the same
 * relay and the same rooms, so devices on different addresses are still in one talk.
 */
export const RELAY_URLS: readonly string[] = relayUrls(import.meta.env.VITE_RELAY_URL);
export const RELAY_URL: string = RELAY_URLS[0] ?? "";
const CONNECT_TIMEOUT_MS = 7000;
/** The address that last connected, on this page: new connections start there. */
let preferred = 0;

export type LinkStatus = "unavailable" | "connecting" | "connected" | "reconnecting";

export interface RelayOptions {
  readonly roomId: string;
  readonly channelKey: CryptoKey;
  /** This device's sender id. */
  readonly sid: string;
  /**
   * What the connection is for, told to the relay for its usage counts and nothing else: in a
   * talk, fetching a talk's slides, or checking that a code is free.
   */
  readonly purpose: "talk" | "fetch" | "check";
  onMessage(envelope: Envelope): void;
  onStatus(status: LinkStatus): void;
}

export function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows PC";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Linux/.test(ua)) return "Linux PC";
  return "Browser";
}

export class RelayClient {
  readonly channel: Channel;

  /** This device's sender id. */
  get sid(): string {
    return this.channel.sid;
  }

  private socket: WebSocket | null = null;
  private attempt = 0;
  /** Which of `RELAY_URLS` is tried next. */
  private urlIndex = preferred;
  private retryTimer: number | undefined;
  private closed = false;
  private status: LinkStatus = "connecting";
  /** Seal and open are asynchronous; chaining them keeps messages in order. */
  private outgoing: Promise<void> = Promise.resolve();
  private incoming: Promise<void> = Promise.resolve();

  constructor(private readonly options: RelayOptions) {
    this.channel = new Channel(options.channelKey, options.sid);
    if (!RELAY_URL) {
      this.closed = true;
      this.setStatus("unavailable");
      return;
    }
    window.addEventListener("online", this.onOnline);
    this.connect();
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  /**
   * Sends if connected; otherwise the message is dropped. `to` is the talk session it is meant
   * for. Returns the message's seq, or 0 if not sent.
   */
  send(message: Message, to?: string): number {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return 0;
    const seq = this.channel.nextSeq;
    const sealed = this.channel.seal(message, to);
    this.outgoing = this.outgoing
      .then(() => sealed)
      .then((frame) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(frame);
      })
      .catch(() => {});
    return seq;
  }

  /** Skips the backoff wait, e.g. when the page returns from the background. */
  readonly reconnectNow = (): void => {
    if (this.closed || this.connected) return;
    window.clearTimeout(this.retryTimer);
    this.attempt = 0;
    this.connect();
  };

  /**
   * Replaces a connection that claims to be open but may carry nothing (a phone back from the
   * background, a change of Wi-Fi: the browser can take minutes to notice). Says nothing about
   * it unless the new connection fails too.
   */
  recycle(loud = false): void {
    if (this.closed) return;
    if (!this.connected) {
      this.reconnectNow();
      return;
    }
    window.clearTimeout(this.retryTimer);
    this.attempt = 0;
    this.connect(!loud);
  }

  /**
   * The browser says the network is back. A connection made on the network before it may look
   * open and carry nothing (a laptop carried to another room), so it is replaced either way.
   */
  private readonly onOnline = (): void => this.recycle();

  /** Development and tests only: drops the socket as a network failure would, so the client must recover. */
  dropForTest(): void {
    this.socket?.close(4000);
  }

  /** Closes once anything already handed to `send` has gone out. */
  close(): Promise<void> {
    this.closed = true;
    window.clearTimeout(this.retryTimer);
    window.removeEventListener("online", this.onOnline);
    const socket = this.socket;
    this.socket = null;
    return this.outgoing.then(() => socket?.close(1000));
  }

  private setStatus(status: LinkStatus): void {
    if (status === this.status) return;
    this.status = status;
    this.options.onStatus(status);
  }

  private connect(quiet = false): void {
    if (this.closed) return;
    const old = this.socket;
    this.socket = null;
    old?.close();
    if (!quiet) this.setStatus(this.attempt === 0 && this.status !== "reconnecting" ? "connecting" : "reconnecting");

    let socket: WebSocket;
    try {
      socket = new WebSocket(`${RELAY_URLS[this.urlIndex] ?? RELAY_URL}/room/${this.options.roomId}?as=${this.options.purpose}`);
    } catch {
      this.scheduleRetry();
      return;
    }
    socket.binaryType = "arraybuffer";
    this.socket = socket;

    let opened = false;
    const tried = this.urlIndex;
    // A filter that swallows the connection without refusing it would leave it hanging for
    // minutes: give up, so the other address gets its turn.
    const giveUp = window.setTimeout(() => {
      if (!opened) socket.close();
    }, CONNECT_TIMEOUT_MS);
    socket.onopen = () => {
      window.clearTimeout(giveUp);
      if (this.socket !== socket) return;
      opened = true;
      preferred = tried;
      this.attempt = 0;
      this.setStatus("connected");
    };
    socket.onmessage = (ev: MessageEvent) => {
      if (this.socket !== socket || !(ev.data instanceof ArrayBuffer)) return;
      const frame = new Uint8Array(ev.data);
      this.incoming = this.incoming
        .then(() => this.channel.open(frame))
        .then((envelope) => {
          if (envelope && !this.closed) this.options.onMessage(envelope);
        })
        .catch(() => {});
    };
    socket.onclose = () => {
      window.clearTimeout(giveUp);
      if (this.socket !== socket) return;
      this.socket = null;
      // Never got through at this address: the next try is at the other one.
      if (!opened && RELAY_URLS.length > 1) this.urlIndex = (tried + 1) % RELAY_URLS.length;
      this.scheduleRetry();
    };
  }

  private scheduleRetry(): void {
    if (this.closed) return;
    this.setStatus("reconnecting");
    const ceiling = Math.min(10_000, 500 * 2 ** this.attempt);
    this.attempt += 1;
    // Full jitter on the upper half, so a room of devices doesn't reconnect in step.
    const delay = ceiling * (0.5 + Math.random() / 2);
    this.retryTimer = window.setTimeout(() => this.connect(), delay);
  }
}
