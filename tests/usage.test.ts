import { describe, expect, it } from "vitest";
import { connectionPurpose, talkTag } from "../relay/src/limits";
import { USAGE_SQL, parseRows, summarise, table } from "../tools/lib/usage";

describe("usage counts", () => {
  it("reads what a connection is for, and trusts nothing else", () => {
    expect(connectionPurpose("?as=talk")).toBe("talk");
    expect(connectionPurpose("?as=fetch")).toBe("fetch");
    expect(connectionPurpose("?as=check")).toBe("check");
    expect(connectionPurpose("")).toBe("other");
    expect(connectionPurpose("?as=<script>")).toBe("other");
  });

  it("tags a talk without giving its room away", async () => {
    const room = "0123456789abcdef0123456789abcdef";
    const tag = await talkTag(room);
    expect(tag).toMatch(/^[0-9a-f]{16}$/);
    expect(room).not.toContain(tag);
    expect(await talkTag(room)).toBe(tag);
    expect(await talkTag("f".repeat(32))).not.toBe(tag);
  });

  it("counts talks, joined talks and devices per day", () => {
    const rows = parseRows([
      { day: "2026-12-01", talk: "a", purpose: "talk", connections: "3", peak: "3" },
      { day: "2026-12-01", talk: "a", purpose: "fetch", connections: 2, peak: 2 },
      { day: "2026-12-01", talk: "b", purpose: "talk", connections: 1, peak: 1 },
      { day: "2026-12-01", talk: "c", purpose: "check", connections: 1, peak: 1 }, // a code being checked is not a talk
      { day: "2026-12-02", talk: "a", purpose: "talk", connections: 4, peak: 2 },
      { day: "nonsense", talk: "x", purpose: "talk", connections: 9, peak: 9 },
    ]);
    expect(summarise(rows)).toEqual([
      { day: "2026-12-01", talks: 2, shared: 1, mostDevices: 3, connections: 4, slidesFetched: 2 },
      { day: "2026-12-02", talks: 1, shared: 1, mostDevices: 2, connections: 4, slidesFetched: 0 },
    ]);
    expect(table(summarise(rows))).toContain("Total");
    expect(parseRows("not rows")).toEqual([]);
  });

  it("asks for a bounded number of days from the one dataset", () => {
    expect(USAGE_SQL("seminar_usage", 30)).toContain("FROM seminar_usage WHERE timestamp > NOW() - INTERVAL '30' DAY");
  });
});
