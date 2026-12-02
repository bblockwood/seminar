import { expect, test } from "@playwright/test";

// W16: slides loaded from a web address, and a link that loads them for whoever opens it.
// The dev server's own sample deck stands in for "a publicly posted PDF"; the preview server on
// another port is another site that allows its files to be loaded; the relay is one that does not.
const SAME = "http://localhost:5173/samples/tour.pdf";
const OTHER_SITE = "http://localhost:4173/samples/tour.pdf";
const NOT_ALLOWED = "http://localhost:8787/health";

test("a PDF loads from a web address; the copied link loads the same deck as a talk of its own", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  await page.goto("./");
  await page.locator("#pdf-url").fill(SAME);
  await page.locator("#pdf-url").press("Enter");
  await expect(page.locator("#deck-summary")).toHaveText(/^22 frames, \d+ pages$/, { timeout: 20_000 });
  await expect(page.locator("#from-text")).toHaveText("Slides from localhost");
  await expect(page.locator("#phone-status")).toContainText("Other devices join with this code");
  const code = (await page.locator("#join-code").textContent()) ?? "";
  expect(code).toMatch(/^[a-z]{3,}-[a-z]{3,}$/);
  // The address bar is the link too.
  const link = `http://localhost:5173/#pdf=${encodeURIComponent(SAME)}`;
  expect(page.url()).toBe(link);

  await page.locator("#copy-link").click();
  await expect(page.locator("#copy-link")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  // Somebody else opens the link: the same slides, loaded at once, under a code of their own.
  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.locator("#deck-summary")).toHaveText(/^22 frames/, { timeout: 20_000 });
  await expect(other.locator("#from-text")).toHaveText("Slides from localhost");
  const otherCode = (await other.locator("#join-code").textContent()) ?? "";
  expect(otherCode).toMatch(/^[a-z]{3,}-[a-z]{3,}$/);
  expect(otherCode).not.toBe(code);
  await other.context().close();

  // Opening a file afterwards takes the link out of the address bar and the line off the page.
  await page.locator("#another").click();
  await expect(page.locator("#choose")).toBeVisible();
  expect(page.url()).toBe("http://localhost:5173/");
  await page.locator("#file").setInputFiles("fixtures/overlays.pdf");
  await expect(page.locator("#deck-summary")).toHaveText("9 frames, 23 pages", { timeout: 20_000 });
  await expect(page.locator("#from-line")).toBeHidden();
  expect(page.url()).toBe("http://localhost:5173/");
  await context.close();
});

test("another site that allows it loads; one that does not, or a page that is not a PDF, says so", async ({ page }) => {
  await page.goto("./");
  await page.locator("#pdf-url").fill(OTHER_SITE);
  await page.locator("#load-url").click();
  await expect(page.locator("#deck-summary")).toHaveText(/^22 frames/, { timeout: 20_000 });
  await page.locator("#another").click();
  await expect(page.locator("#choose")).toBeVisible();

  await page.locator("#pdf-url").fill(NOT_ALLOWED);
  await page.locator("#load-url").click();
  await expect(page.locator("#status")).toContainText("Could not load from localhost.");
  await expect(page.locator("#status")).toContainText("Download the PDF and open it from this device instead.");
  expect(page.url()).toBe("http://localhost:5173/");

  await page.locator("#pdf-url").fill("http://localhost:5173/notices.html");
  await page.locator("#load-url").click();
  await expect(page.locator("#status")).toContainText("did not give a PDF");

  await page.locator("#pdf-url").fill("http://localhost:5173/no-such-file.pdf");
  await page.locator("#load-url").click();
  await expect(page.locator("#status")).toContainText(/answered "404"|did not give a PDF/);

  await page.locator("#pdf-url").fill("javascript:alert(1)");
  await page.locator("#load-url").click();
  await expect(page.locator("#status")).toContainText("not a web address this can load from");
});

test("a link to slides, with the keep box ticked, comes back after a reload under the same code", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("dialog", (d) => void d.accept());
  const link = `http://localhost:5173/#pdf=${encodeURIComponent(SAME)}`;
  await page.goto(link);
  await expect(page.locator("#deck-summary")).toHaveText(/^22 frames/, { timeout: 20_000 });
  const code = (await page.locator("#join-code").textContent()) ?? "";
  await page.locator("#keep").check();
  await expect.poll(() => page.evaluate(() => (sessionStorage.getItem("seminar.keep") ?? "").includes("key"))).toBe(true);
  await page.reload();
  await expect(page.locator("#deck-summary")).toHaveText(/^22 frames/, { timeout: 20_000 });
  await expect(page.locator("#join-code")).toHaveText(code);
  await expect(page.locator("#from-text")).toHaveText("Slides from localhost");
  expect(page.url()).toBe(link);
  await context.close();
});
