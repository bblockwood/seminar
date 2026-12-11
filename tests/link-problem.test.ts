import { describe, expect, it } from "vitest";
import { checkedRoomFromPath } from "../relay/src/limits";
import { linkProblemText, relayHttpUrl, relayUrls } from "../src/core/link-problem";

describe("why a device is not connected", () => {
  it("reads one relay address or several, in order", () => {
    expect(relayUrls(undefined)).toEqual([]);
    expect(relayUrls("")).toEqual([]);
    expect(relayUrls("wss://relay.seminar.show")).toEqual(["wss://relay.seminar.show"]);
    expect(relayUrls(" wss://relay.seminar.show , wss://x.workers.dev ,")).toEqual(["wss://relay.seminar.show", "wss://x.workers.dev"]);
  });

  it("knows the relay's plain address", () => {
    expect(relayHttpUrl("wss://relay.seminar.show")).toBe("https://relay.seminar.show");
    expect(relayHttpUrl("ws://localhost:8787/")).toBe("http://localhost:8787");
  });

  it("says what is wrong, and that the slides still work", () => {
    const text = (p: Parameters<typeof linkProblemText>[0]): string => linkProblemText(p, "seminar.show", ["relay.seminar.show", "x.workers.dev"]);
    expect(text("offline")).toContain("No network connection");
    expect(text("blocked")).toContain("can't reach relay.seminar.show or x.workers.dev");
    expect(text("no-live")).toContain("WebSockets");
    expect(text("refused")).toContain("does not accept connections from seminar.show");
    expect(text("full")).toContain("as many devices as a talk can hold");
    for (const p of ["offline", "blocked", "no-live", "refused", "full"] as const) expect(text(p)).toContain("The slides still work on this device.");
    expect(text(null)).toBe("Not connected: other devices can't join right now.");
  });

  it("the relay answers /check only for a well-formed room", () => {
    const id = "0123456789abcdef0123456789abcdef";
    expect(checkedRoomFromPath(`/check/${id}`)).toBe(id);
    expect(checkedRoomFromPath(`/room/${id}`)).toBeNull();
    expect(checkedRoomFromPath("/check/short")).toBeNull();
    expect(checkedRoomFromPath(`/check/${id}/more`)).toBeNull();
  });
});
