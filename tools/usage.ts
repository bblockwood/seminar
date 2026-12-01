// npm run usage [-- days]: how much the site is used, from the counts the relay keeps in
// Cloudflare's Workers Analytics Engine (relay/src/index.ts, `count`). Needs CLOUDFLARE_ACCOUNT_ID
// and CLOUDFLARE_API_TOKEN in the environment; the token needs the "Account Analytics: Read"
// permission (see docs/SETUP.md).
import { USAGE_SQL, parseRows, summarise, table } from "./lib/usage.ts";

const DATASET = "seminar_usage";
const days = Math.min(90, Math.max(1, Math.floor(Number(process.argv[2] ?? 30)) || 30));
const account = process.env["CLOUDFLARE_ACCOUNT_ID"];
const token = process.env["CLOUDFLARE_API_TOKEN"];
if (!account || !token) {
  console.error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN first (docs/SETUP.md).");
  process.exit(1);
}

const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}` },
  body: USAGE_SQL(DATASET, days),
});
const text = await response.text();
if (!response.ok) {
  // Cloudflare's own words: a token without the permission, or a dataset nothing was written to yet.
  console.error(`Cloudflare answered ${response.status}:\n${text.slice(0, 2000)}`);
  process.exit(1);
}
let data: unknown;
try {
  data = (JSON.parse(text) as { data?: unknown }).data;
} catch {
  console.error(`Cloudflare's answer was not JSON:\n${text.slice(0, 2000)}`);
  process.exit(1);
}
const summary = summarise(parseRows(data));
if (summary.length === 0) {
  console.log(`No talks counted in the last ${days} days. (Counting starts when the relay is redeployed.)`);
} else {
  console.log(`Seminar usage, last ${days} days (UTC):\n`);
  console.log(table(summary));
  console.log("\nTalks: talks somebody was in. Joined by 2+: of those, with two or more devices at once.");
  console.log("Connections: devices connecting to a talk; a reconnect counts again.");
}
