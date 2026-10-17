import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
const base = process.env.PREDICT_PREVIEW_URL;
assert.equal(
  base,
  "https://filmee-1-main1-git-preview-filmee-predict-reference-harry-team3.vercel.app",
);
const output = "test-results/predict-reference-live";
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const writes = [],
    communities = [];
  page.on("request", (request) => {
    if (!request.url().includes("/api/predict")) return;
    if (request.method() === "POST") writes.push(request.url());
    if (request.url().includes("action=community"))
      communities.push(request.url());
  });
  const response = await page.request.get(
    base + "/api/predict?action=discovery",
  );
  assert.equal(response.status(), 200);
  const discovery = await response.json();
  assert.ok(discovery.movies.length > 0 && discovery.movies.length <= 5);
  await page.goto(base + "/box-office?tab=predictions", {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("heading", { name: "Call the opening.", exact: true })
    .waitFor();
  const cards = page.locator(".predict-cards > article");
  await cards.first().waitFor();
  assert.equal(await cards.count(), discovery.movies.length);
  assert.ok(!page.url().includes("/login"));
  await page.locator(".predict-progress").waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const captureOptions = {
    animations: "disabled",
    style:
      'nav[aria-label="Primary navigation"] { visibility: hidden !important; }',
  };
  await cards.last().scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    Promise.all(
      [...document.querySelectorAll("[data-film-poster] img")].map((img) =>
        img.decode().catch(() => {}),
      ),
    ),
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    ...captureOptions,
    path: `${output}/reference-2-live-top-and-progress.png`,
    fullPage: true,
  });
  await page.setViewportSize({ width: 430, height: 932 });
  await page.locator(".predict-cards").screenshot({
    ...captureOptions,
    path: `${output}/reference-1-live-compact-cards.png`,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const card = cards.first();
  await card.locator(".predict-row-toggle").click();
  const slider = card.getByRole("slider");
  await slider.waitFor();
  await card
    .getByRole("button", {
      name: "Set opening prediction to 50 crore",
      exact: true,
    })
    .click();
  await card
    .getByRole("button", {
      name: "Decrease opening prediction by 10 crore",
      exact: true,
    })
    .click();
  await slider.focus();
  for (let index = 0; index < 5; index++)
    await page.keyboard.press("ArrowRight");
  assert.equal(await slider.getAttribute("aria-valuetext"), "₹42.5 Cr");
  assert.equal(await card.getByRole("radio").count(), 6);
  await slider.blur();
  await card.screenshot({
    ...captureOptions,
    path: `${output}/reference-3-live-expanded-slider.png`,
  });
  await card.getByRole("radio", { name: "SUPER HIT", exact: true }).check();
  assert.equal(
    await card.locator('[role="radio"][aria-checked="true"]').count(),
    1,
  );
  await page.setViewportSize({ width: 320, height: 760 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    writes.length,
    0,
    "Visual inspection must never submit predictions.",
  );
  assert.equal(
    communities.length,
    0,
    "Anonymous exploration must never request community data.",
  );
  console.log(
    `Deployed reference UI: ${discovery.movies.length} real canonical BMS films, six exclusive verdicts, ₹42.5 Cr controls, public guest access and three visual captures; no account or participant writes.`,
  );
} finally {
  await browser.close();
}
