// Turning the relay's usage data points into numbers per day. Pure: tools/usage.ts fetches the
// rows, the tests feed them in directly.

/** One row of the query in tools/usage.ts: a talk's connections of one kind on one day. */
export interface UsageRow {
  readonly day: string;
  readonly talk: string;
  readonly purpose: string;
  readonly connections: number;
  /** The most devices in the talk's room at once, as seen when one of these connections was made. */
  readonly peak: number;
}

export interface UsageDay {
  readonly day: string;
  /** Talks somebody was in. */
  readonly talks: number;
  /** Of those, talks with at least two devices at once: somebody joined. */
  readonly shared: number;
  /** The most devices in one talk at once. */
  readonly mostDevices: number;
  /** Connections in a talk (a device reconnecting counts again). */
  readonly connections: number;
  /** Times a device was sent a talk's slides. */
  readonly slidesFetched: number;
}

export const USAGE_SQL = (dataset: string, days: number): string =>
  `SELECT formatDateTime(toStartOfInterval(timestamp, INTERVAL '1' DAY), '%Y-%m-%d') AS day, index1 AS talk, blob2 AS purpose, ` +
  `SUM(_sample_interval) AS connections, MAX(double1) AS peak FROM ${dataset} ` +
  `WHERE timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY day, talk, purpose ORDER BY day FORMAT JSON`;

/** Rows as the SQL API returns them (numbers may arrive as strings), made safe. */
export function parseRows(data: unknown): UsageRow[] {
  if (!Array.isArray(data)) return [];
  const rows: UsageRow[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null) continue;
    const r = item as Record<string, unknown>;
    const day = String(r["day"] ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    rows.push({ day, talk: String(r["talk"] ?? ""), purpose: String(r["purpose"] ?? ""), connections: Number(r["connections"]) || 0, peak: Number(r["peak"]) || 0 });
  }
  return rows;
}

export function summarise(rows: readonly UsageRow[]): UsageDay[] {
  const days = new Map<string, { talks: Map<string, number>; connections: number; slidesFetched: number }>();
  for (const row of rows) {
    let day = days.get(row.day);
    if (!day) days.set(row.day, (day = { talks: new Map(), connections: 0, slidesFetched: 0 }));
    if (row.purpose === "fetch") day.slidesFetched += row.connections;
    // Checking that a code is free is not a talk, and neither is anything unlabelled.
    if (row.purpose !== "talk") continue;
    day.connections += row.connections;
    day.talks.set(row.talk, Math.max(day.talks.get(row.talk) ?? 0, row.peak));
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, d]) => {
      const peaks = [...d.talks.values()];
      return {
        day,
        talks: peaks.length,
        shared: peaks.filter((p) => p >= 2).length,
        mostDevices: Math.max(0, ...peaks),
        connections: Math.round(d.connections),
        slidesFetched: Math.round(d.slidesFetched),
      };
    });
}

export function table(days: readonly UsageDay[]): string {
  const head = ["Day", "Talks", "Joined by 2+", "Most devices", "Connections", "Slides sent"];
  const body = days.map((d) => [d.day, d.talks, d.shared, d.mostDevices, d.connections, d.slidesFetched].map(String));
  const total = ["Total", days.reduce((n, d) => n + d.talks, 0), days.reduce((n, d) => n + d.shared, 0), Math.max(0, ...days.map((d) => d.mostDevices)), days.reduce((n, d) => n + d.connections, 0), days.reduce((n, d) => n + d.slidesFetched, 0)].map(String);
  const all = [head, ...body, total];
  const widths = head.map((_, i) => Math.max(...all.map((r) => (r[i] ?? "").length)));
  const line = (r: string[]): string => r.map((cell, i) => (i === 0 ? cell.padEnd(widths[i] ?? 0) : cell.padStart(widths[i] ?? 0))).join("  ");
  return [line(head), ...body.map(line), line(total)].join("\n");
}
