import { expect, test } from "@playwright/test";

// W18: two addresses for the relay, and a status line that says why a device is not connected.

test("where the first relay address can't be reached, the second is used", async ({ page }) => {
  // The preview build is given a dead address first (see playwright.config.ts), then the real one.
  await page.goto("http://localhost:4173/");
  await page.locator("#file").setInputFiles("fixtures/overlays.pdf");
  await expect(page.locator("#phone-status")).toContainText("Other devices join with this code", { timeout: 30_000 });
});

test("a network that loads pages but blocks the live connection is named as that", async ({ page }) => {
  await page.routeWebSocket(/localhost:8787/, (ws) => ws.close());
  await page.goto("./");
  await page.locator("#file").setInputFiles("fixtures/overlays.pdf");
  await expect(page.locator("#deck-summary")).toHaveText("9 frames, 23 pages", { timeout: 20_000 });
  await expect(page.locator("#phone-status")).toContainText("blocks the live connection to other devices (WebSockets)", { timeout: 20_000 });
  await expect(page.locator("#phone-status")).toContainText("The slides still work on this device.");
});

test("a network that can't reach the relay at all is named as that", async ({ page }) => {
  await page.routeWebSocket(/localhost:8787/, (ws) => ws.close());
  await page.route("http://localhost:8787/**", (route) => route.abort("connectionrefused"));
  await page.goto("./");
  await page.locator("#file").setInputFiles("fixtures/overlays.pdf");
  await expect(page.locator("#phone-status")).toContainText("This network is blocking the connection to other devices: it can't reach localhost:8787", { timeout: 20_000 });
});

test("the relay says whether a page's address is accepted and whether a room is full", async ({ request }) => {
  const room = "0123456789abcdef0123456789abcdef";
  const ok = await request.get(`http://localhost:8787/check/${room}`, { headers: { Origin: "http://localhost:5173" } });
  expect(ok.headers()["access-control-allow-origin"]).toBe("*");
  expect(await ok.json()).toEqual({ allowed: true, full: false });
  const refused = await request.get(`http://localhost:8787/check/${room}`, { headers: { Origin: "https://elsewhere.example" } });
  expect(await refused.json()).toEqual({ allowed: false, full: false });
});
