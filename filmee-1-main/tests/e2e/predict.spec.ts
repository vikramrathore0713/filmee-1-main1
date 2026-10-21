import { test, expect } from "@playwright/test";
import {
  mockPredict,
  openPredict,
  predictRows,
} from "./helpers/predict-fixture";
const card = (page: any, index = 0) =>
  page
    .getByRole("article")
    .filter({
      has: page.getByRole("heading", {
        name: predictRows[index].movie.title,
        exact: true,
      }),
    })
    .filter({ visible: true });
async function expand(page: any, index = 0) {
  const toggle = card(page, index).getByRole("button", {
    name: `Predict ${predictRows[index].movie.title}`,
    exact: true,
  });
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click();
}
async function complete(page: any, index: number, verdict = "BLOCKBUSTER") {
  await expand(page, index);
  const current = card(page, index);
  await current.getByRole("slider").focus();
  await page.keyboard.press("ArrowRight");
  const radio = current.getByRole("radio", { name: verdict, exact: true });
  // The radio control fills its pill, including in Safari after a tab change.
  const hitArea = await radio.boundingBox();
  expect(hitArea!.height).toBeGreaterThanOrEqual(44);
  expect(hitArea!.width).toBeGreaterThan(44);
  await radio.check();
}
test("guest explores without login, submits two films, returns from real login, and unlocks each film independently", async ({
  page,
}) => {
  // Parallel WebKit browser/page startup counts against this full auth journey.
  test.setTimeout(60_000);
  const state = await mockPredict(page);
  await openPredict(page);
  await expect(
    page.getByRole("heading", { name: /Call the opening/ }),
  ).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(page.locator(".predict-row-toggle")).toHaveCount(5);
  await complete(page, 0);
  await complete(page, 1, "ATBB");
  await expect(
    page.getByRole("button", { name: "Submit 2 Predictions", exact: true }),
  ).toBeEnabled();
  expect(state.submissions).toHaveLength(0);
  expect(state.communityRequests).toHaveLength(0);
  await page
    .getByRole("button", { name: "Submit 2 Predictions", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Save your predictions" })
    .getByRole("button", { name: "Log in", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email or username").fill("member");
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/tab=predictions/);
  await expect(
    page.getByRole("status").filter({ hasText: "2 predictions saved." }),
  ).toBeVisible();
  expect(state.submissions).toHaveLength(1);
  expect(state.submissions[0].predictions).toHaveLength(2);
  await expand(page, 0);
  await expand(page, 2);
  await expect(
    card(page, 0).getByText("YOUR PREDICTION", { exact: false }),
  ).toBeVisible();
  await expect(
    card(page, 2).getByText(
      "Submit your prediction to unlock this movie’s community forecast.",
    ),
  ).toBeVisible();
  await card(page, 0)
    .getByRole("button", { name: "View others’ predictions", exact: true })
    .click();
  await expect(page).toHaveURL(/tab=predictions/);
  await expect(
    page.getByRole("heading", { name: /Community Predictions/ }),
  ).toBeVisible();
  await expect(page.getByText("@cinefan")).toBeVisible();
  expect(state.communityRequests).toEqual(["101"]);
  await page.goto(
    "/tests/e2e/fixtures/predict.html?start=" +
      encodeURIComponent("/box-office/predict/103"),
  );
  await expect(
    page.getByText(
      "Submit your prediction to unlock this movie’s community forecast.",
    ),
  ).toBeVisible();
  expect(state.communityRequests).toEqual(["101"]);
});
test("untouched defaults and incomplete films never join the batch; selection preserves its draft", async ({
  page,
}) => {
  const state = await mockPredict(page, { signedIn: true });
  await openPredict(page);
  await expand(page, 0);
  await card(page, 0).getByRole("radio", { name: "HIT", exact: true }).check();
  await expect(
    page.getByRole("button", { name: /Submit.*Predictions/ }),
  ).toBeDisabled();
  await card(page, 0)
    .getByRole("button", { name: /Use ₹50 Cr/ })
    .click();
  await expect(
    page.getByRole("button", { name: "Submit 1 Prediction", exact: true }),
  ).toBeEnabled();
  await card(page, 0)
    .getByRole("checkbox", { name: "Include in submission" })
    .uncheck();
  await expect(
    page.getByRole("button", { name: /Submit.*Predictions/ }),
  ).toBeDisabled();
  await card(page, 0).getByRole("checkbox", { name: "Keep as draft" }).check();
  await expect(
    card(page, 0).getByRole("radio", { name: "HIT", exact: true }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await expect.poll(() => state.submissions.length).toBe(1);
  expect(state.submissions[0].predictions).toEqual([
    { movieId: "101", openingLakh: 5000, verdict: "HIT", version: 0 },
  ]);
});
test("all five can be submitted; same-movie edits save once and keep other saved cards untouched", async ({
  page,
}) => {
  // Five complete forms plus an edit can exceed 30s in parallel mobile WebKit.
  test.setTimeout(60_000);
  const state = await mockPredict(page, { signedIn: true });
  await openPredict(page);
  for (let index = 0; index < 5; index++) await complete(page, index, "HIT");
  await page
    .getByRole("button", { name: "Submit 5 Predictions", exact: true })
    .click();
  await expect.poll(() => state.saved.size).toBe(5);
  await card(page, 0).getByRole("button", { name: "Edit prediction" }).click();
  const editedVerdict=card(page, 0).getByRole("radio", { name: "FLOP", exact: true });
  // This is a React ARIA radio, not a native checkbox. Keep the normal tap
  // above fixed navigation and wait for its committed selected state.
  await editedVerdict.evaluate(element=>element.scrollIntoView({block:'center'}));
  await editedVerdict.click();
  await expect(editedVerdict).toBeChecked();
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await expect.poll(() => state.submissions.length).toBe(2);
  expect(state.submissions[1].predictions[0].version).toBe(1);
  await expect(card(page, 0).getByText("FLOP", { exact: true })).toBeVisible();
});
test("drafts survive full reloads, auth cancellation, and ordinary sign-in never auto-submits them", async ({
  page,
}) => {
  const state = await mockPredict(page);
  await openPredict(page);
  await complete(page, 0, "ATBB");
  await page.waitForTimeout(150);
  await openPredict(page);
  await expand(page, 0);
  await expect(
    card(page, 0).getByRole("radio", { name: "ATBB", exact: true }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Save your predictions" })
    .getByRole("button", { name: "Log in", exact: true })
    .click();
  await page.getByRole("button", { name: "Back to landing page" }).click();
  await expect(page).toHaveURL(/tab=predictions/);
  await expand(page, 0);
  await expect(
    card(page, 0).getByRole("radio", { name: "ATBB", exact: true }),
  ).toBeChecked();
  await page.evaluate(() => {
    localStorage.setItem("predict-fixture-user", "member");
    window.dispatchEvent(new Event("predict-fixture-auth"));
  });
  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toBeVisible();
  await expand(page, 0);
  await expect(
    card(page, 0).getByRole("radio", { name: "ATBB", exact: true }),
  ).toBeChecked();
  await page.waitForTimeout(200);
  expect(state.submissions).toHaveLength(0);
});
test("Collections tabs preserve search, selection, draft values, browser history and collection fetch count", async ({
  page,
}) => {
  const state = await mockPredict(page);
  await openPredict(page, "/box-office");
  await expect(page.getByRole("tab", { name: "Collections" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page
    .getByRole("searchbox", { name: "Search 2026 films" })
    .fill("Drishyam");
  const count = state.collectionReads.length;
  await page.getByRole("tab", { name: "Predictions", exact: true }).click();
  await complete(page, 0, "HIT");
  await page.getByRole("tab", { name: "Collections", exact: true }).click();
  await expect(
    page.getByRole("searchbox", { name: "Search 2026 films" }),
  ).toHaveValue("Drishyam");
  await page.goBack();
  await expect(
    page.getByRole("tab", { name: "Predictions", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    card(page, 0).getByRole("radio", { name: "HIT", exact: true }),
  ).toBeChecked();
  expect(state.collectionReads.length).toBe(count);
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Log in", exact: true })
    .click();
  await page.getByLabel("Email or username").fill("member");
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect.poll(() => state.saved.size).toBe(1);
});
for (const width of [320, 360, 375, 390, 430, 1024])
  test(`premium cards and submit action fit at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockPredict(page);
    await openPredict(page);
    await complete(page, 0, "ATBB");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expect(card(page, 0).getByRole("slider")).toHaveAttribute(
      "aria-valuetext",
      "₹50.5 Cr",
    );
    const pills = await card(page, 0)
      .locator(".predict-verdict-row [role=radio]")
      .evaluateAll((elements) =>
        elements.map((element) => ({
          width: element.getBoundingClientRect().width,
          height: element.getBoundingClientRect().height,
          top: element.getBoundingClientRect().top,
        })),
      );
    expect(pills.every((pill) => pill.height >= 44 && pill.width >= 44)).toBe(
      true,
    );
    expect(pills).toHaveLength(6);
    expect(new Set(pills.map((pill) => pill.top)).size).toBe(2);
    await expect(
      page.getByRole("button", { name: "Submit 1 Prediction", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath(`predict-${width}.png`),
      fullPage: false,
    });
  });

test("movie rows expand and collapse locally without navigation or losing selected fields", async ({
  page,
}) => {
  await mockPredict(page);
  await openPredict(page);
  const url = page.url();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await complete(page, 0, "ATBB");
  await card(page, 0)
    .getByRole("button", {
      name: "Predict " + predictRows[0].movie.title,
      exact: true,
    })
    .click();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expand(page, 0);
  await expect(
    card(page, 0).getByRole("radio", { name: "ATBB", exact: true }),
  ).toBeChecked();
  expect(page.url()).toBe(url);
});
test("new signup preserves submission through delayed email verification and repeated returns", async ({
  page,
}) => {
  // This journey includes signup, verification, authentication and a full reload.
  test.setTimeout(60_000);
  const state = await mockPredict(page);
  await openPredict(page);
  await complete(page, 0, "HIT");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Save your predictions" })
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page).toHaveURL(/\/signup$/);
  await page.getByLabel("Full name").fill("Cinema Fan");
  await page.getByLabel("Email address").fill("fixture@example.com");
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByRole("button", { name: "Continue to profile" }).click();
  await page.getByLabel("Username", { exact: true }).fill("cinemafan");
  await expect(page.getByText("Username is available")).toBeVisible();
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page).toHaveURL(/verify-email/);
  expect(state.submissions).toHaveLength(0);
  await page.goto(
    "/tests/e2e/fixtures/predict.html?start=" +
      encodeURIComponent("/verify-email"),
  );
  await page.getByRole("button", { name: "I’ve verified my email" }).click();
  await expect(page).toHaveURL(/tab=predictions/);
  await expect.poll(() => state.saved.size).toBe(1);
  expect(state.submissions).toHaveLength(1);
  await openPredict(page);
  await expect
    .poll(() =>
      card(page, 0).getByLabel("₹50.5 Cr opening", { exact: true }).count(),
    )
    .toBe(1);
  expect(state.submissions).toHaveLength(1);
});
test("a retry preserves its request ID and a partially closed batch keeps the unsaved draft", async ({
  page,
}) => {
  const state = await mockPredict(page, { signedIn: true });
  state.setFailure(true);
  await openPredict(page);
  await complete(page, 0, "HIT");
  await complete(page, 1, "ATBB");
  await page
    .getByRole("button", { name: "Submit 2 Predictions", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: /Tap Submit to retry/ }),
  ).toBeVisible();
  state.setFailure(false);
  state.setClosed(true);
  await page
    .getByRole("button", { name: "Submit 2 Predictions", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: /1 prediction saved/ }),
  ).toBeVisible();
  expect(state.submissions).toHaveLength(2);
  expect(state.submissions[0].requestId).toBe(state.submissions[1].requestId);
  expect(state.saved.has("102")).toBe(false);
  await expect(
    card(page, 1).getByRole("radio", { name: "ATBB", exact: true }),
  ).toBeChecked();
  expect(state.communityRequests).toEqual([]);
});
test("My Predictions and stable URLs retain films that leave the current top five", async ({
  page,
}) => {
  const state = await mockPredict(page, { signedIn: true });
  await openPredict(page);
  await complete(page, 0, "HIT");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await expect.poll(() => state.saved.size).toBe(1);
  state.setDiscovery([]);
  await page.getByRole("link", { name: "My Predictions", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: predictRows[0].movie.title,
      exact: true,
      level: 3,
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "View community →" }).click();
  await page
    .locator(".predict-page")
    .filter({ visible: true })
    .getByRole("button", { name: "View others’ predictions", exact: true })
    .click();
  await expect(page.getByText("@cinefan")).toBeVisible();
  expect(state.communityRequests).toEqual(["101"]);
});
test("unavailable BMS has a retry state; unknown release dates remain explorable but closed", async ({
  page,
}) => {
  const state = await mockPredict(page);
  state.setTrackerFailure(true);
  await openPredict(page);
  await expect(
    page.getByRole("alert").filter({ hasText: "BMS unavailable" }),
  ).toBeVisible();
  state.setTrackerFailure(false);
  state.setDiscovery([
    {
      ...predictRows[0],
      movie: { ...predictRows[0].movie, releaseDate: null },
      challenge: { accepting: false, reason: "Awaiting verified cutoff" },
    },
  ]);
  await page.getByRole("button", { name: "Try again" }).click();
  await expand(page, 0);
  await expect(
    card(page, 0).getByText("Release date to be announced"),
  ).toBeVisible();
  await complete(page, 0, "ATBB");
  await expect(
    page.getByRole("button", { name: /Submit.*Predictions/ }),
  ).toBeDisabled();
  expect(state.submissions).toHaveLength(0);
});
test("signed-in mobile submission stays above the existing navigation and keyboard slider spans the requested range", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockPredict(page, { signedIn: true });
  await openPredict(page);
  await expand(page, 0);
  const slider = card(page, 0).getByRole("slider");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "₹1 Cr");
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", "₹300 Cr");
  await card(page, 0).getByRole("radio", { name: "HIT", exact: true }).check();
  await page
    .getByRole("region", { name: "Submit selected predictions" })
    .scrollIntoViewIfNeeded();
  await expect.poll(async () => {
    const action = await page
      .getByRole("region", { name: "Submit selected predictions" })
      .boundingBox(),
    nav = await page
      .getByRole("navigation", { name: "Primary navigation" })
      .boundingBox();
    return action!.y + action!.height - nav!.y;
  }).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
});

test("reference design uses centered amounts, clean rows and collapse without discarding selection", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPredict(page);
  await openPredict(page);
  await complete(page, 0, "BLOCKBUSTER");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(card(page, 0).locator(".predict-row-end")).toHaveCount(0);
  const amount = await card(page, 0).locator(".predict-amount").boundingBox(),
    body = await card(page, 0).locator(".predict-card-body").boundingBox();
  expect(
    Math.abs(amount!.x + amount!.width / 2 - (body!.x + body!.width / 2)),
  ).toBeLessThan(1);
  await page.screenshot({
    path: info.outputPath("predict-reference-open.png"),
    fullPage: true,
  });
  await card(page, 0)
    .getByRole("button", {
      name: "Predict " + predictRows[0].movie.title,
      exact: true,
    })
    .click();
  await expect(card(page, 0).getByRole("slider")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Submit 1 Prediction", exact: true }),
  ).toBeEnabled();
  await expand(page, 0);
  await expect(
    card(page, 0).getByRole("radio", { name: "BLOCKBUSTER", exact: true }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .scrollIntoViewIfNeeded();
  await expect(
    page.getByRole("button", { name: "Submit 1 Prediction", exact: true }),
  ).toHaveCount(1);
});

test("browser Back cancels sign-in intent while preserving the draft", async ({
  page,
}) => {
  const state = await mockPredict(page);
  await openPredict(page);
  await complete(page, 0, "ATBB");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Save your predictions" })
    .getByRole("button", { name: "Log in", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();
  await expect(page).toHaveURL(/tab=predictions/);
  await expand(page, 0);
  await expect(
    card(page, 0).getByRole("radio", { name: "ATBB", exact: true }),
  ).toBeChecked();
  await page.evaluate(() => {
    localStorage.setItem("predict-fixture-user", "member");
    window.dispatchEvent(new Event("predict-fixture-auth"));
  });
  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toBeVisible();
  await page.waitForTimeout(300);
  expect(state.submissions).toHaveLength(0);
});

test("Submit opens account choices without navigating, and dismissing the popup never arms auto-submit", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 760 });
  const state = await mockPredict(page);
  await openPredict(page);
  await complete(page, 0, "HIT");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Save your predictions" });
  await expect(
    dialog.getByRole("heading", { name: "Save your predictions" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/tab=predictions/);
  await expect(
    dialog.getByText(
      "To submit predictions and see other predictions, create an account or log in.",
    ),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Create account", exact: true }),
  ).toBeEnabled();
  await expect(
    dialog.getByRole("button", { name: "Log in", exact: true }),
  ).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.screenshot({
    path: info.outputPath("predict-account-choice.png"),
  });
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => {
    localStorage.setItem("predict-fixture-user", "member");
    window.dispatchEvent(new Event("predict-fixture-auth"));
  });
  await page.waitForTimeout(250);
  expect(state.submissions).toHaveLength(0);
  await expand(page, 0);
  await expect(
    card(page, 0).getByRole("radio", { name: "HIT", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("button", { name: "Submit 1 Prediction", exact: true }),
  ).toBeEnabled();
});

test("a member can submit another film after saving the first through login", async ({
  page,
}) => {
  const state = await mockPredict(page);
  await openPredict(page);
  await complete(page, 0, "HIT");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Log in", exact: true })
    .click();
  await page.getByLabel("Email or username").fill("member");
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect.poll(() => state.saved.size).toBe(1);
  await complete(page, 1, "ATBB");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await expect.poll(() => state.saved.size).toBe(2);
  expect(state.submissions).toHaveLength(2);
  expect(
    state.submissions[1].predictions.map((item: any) => item.movieId),
  ).toEqual(["102"]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("an expired saved-predictions check offers login recovery instead of disabling Submit", async ({
  page,
}) => {
  const state = await mockPredict(page, { signedIn: true });
  state.setOwnError(401);
  await openPredict(page);
  await expect(
    page.getByRole("alert").filter({ hasText: /session expired/ }),
  ).toBeVisible();
  await complete(page, 0, "ATBB");
  const submit = page.getByRole("button", {
    name: "Submit 1 Prediction",
    exact: true,
  });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(
    page
      .getByRole("dialog")
      .getByText(
        "Your session needs a fresh login. Your selections are saved.",
      ),
  ).toBeVisible();
  state.setOwnError(0);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Log in", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  expect(state.submissions).toHaveLength(0);
  await page.getByLabel("Email or username").fill("member");
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect.poll(() => state.saved.size).toBe(1);
  await expect(
    page.getByRole("status").filter({ hasText: /1 prediction saved/ }),
  ).toBeVisible();
  await complete(page, 1, "HIT");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await expect.poll(() => state.saved.size).toBe(2);
  expect(state.submissions).toHaveLength(2);
});

test("a saved-predictions outage does not block another film or resubmit the already saved film", async ({
  page,
}) => {
  const state = await mockPredict(page, { signedIn: true });
  await openPredict(page);
  await complete(page, 0, "HIT");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await expect.poll(() => state.saved.size).toBe(1);
  state.setOwnError(503);
  await openPredict(page);
  await expect(
    page.getByRole("alert").filter({ hasText: /temporarily unavailable/ }),
  ).toBeVisible();
  await complete(page, 1, "ATBB");
  await page
    .getByRole("button", { name: "Submit 1 Prediction", exact: true })
    .click();
  await expect.poll(() => state.saved.size).toBe(2);
  expect(state.submissions).toHaveLength(2);
  expect(
    state.submissions[1].predictions.map((item: any) => item.movieId),
  ).toEqual(["102"]);
});

test("reference fine tuning and presets update immediately, keep half-crore precision and clamp both bounds", async ({
  page,
}) => {
  await mockPredict(page);
  await openPredict(page);
  await expand(page, 0);
  const current = card(page, 0),
    slider = current.getByRole("slider");
  for (const [name, expected] of [
    ["Decrease opening prediction by 1 crore", "₹49 Cr"],
    ["Decrease opening prediction by 10 crore", "₹39 Cr"],
    ["Increase opening prediction by 1 crore", "₹40 Cr"],
    ["Increase opening prediction by 10 crore", "₹50 Cr"],
  ]) {
    await current.getByRole("button", { name, exact: true }).click();
    await expect(slider).toHaveAttribute("aria-valuetext", expected);
    await expect(
      current.getByRole("button", { name, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  }
  for (const value of [25, 50, 100, 150]) {
    const preset = current.getByRole("button", {
      name: `Set opening prediction to ${value} crore`,
      exact: true,
    });
    await preset.click();
    await expect(slider).toHaveAttribute("aria-valuetext", `₹${value} Cr`);
    await expect(preset).toHaveAttribute("aria-pressed", "true");
  }
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "₹150.5 Cr");
  await current
    .getByRole("button", {
      name: "Increase opening prediction by 10 crore",
      exact: true,
    })
    .click();
  await expect(slider).toHaveAttribute("aria-valuetext", "₹160.5 Cr");
  await slider.focus();
  await page.keyboard.press("End");
  await expect(
    current.getByRole("button", {
      name: "Increase opening prediction by 1 crore",
      exact: true,
    }),
  ).toBeDisabled();
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", "₹1 Cr");
  await expect(
    current.getByRole("button", {
      name: "Decrease opening prediction by 10 crore",
      exact: true,
    }),
  ).toBeDisabled();
});

test("six verdicts are exclusive and a card save updates real saved progress without saving another ready film", async ({
  page,
}) => {
  const state = await mockPredict(page, { signedIn: true });
  await openPredict(page);
  await complete(page, 0, "HIT");
  await complete(page, 1, "SUPER HIT");
  await card(page, 1)
    .getByRole("radio", { name: "AVERAGE", exact: true })
    .check();
  await expect(
    card(page, 1).getByRole("radio", { name: "SUPER HIT", exact: true }),
  ).not.toBeChecked();
  await card(page, 1)
    .getByRole("radio", { name: "SUPER HIT", exact: true })
    .check();
  state.setOwnError(503);
  await card(page, 1)
    .getByRole("button", {
      name: `Save ${predictRows[1].movie.title} prediction`,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("progressbar", { name: "Saved predictions" }),
  ).toHaveAttribute("aria-valuenow", "1");
  expect(state.saved.size).toBe(1);
  expect(state.submissions[0].predictions).toEqual([
    { movieId: "102", openingLakh: 5050, verdict: "SUPER HIT", version: 0 },
  ]);
  await card(page, 0)
    .getByRole("button", {
      name: `Predict ${predictRows[0].movie.title}`,
      exact: true,
    })
    .click();
  await expect(
    card(page, 0).getByText("HIT · Unsaved", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Submit 1 Prediction", exact: true }),
  ).toBeEnabled();
});

test("guest card save preserves its selected movie through the account popup and login", async ({
  page,
}) => {
  const state = await mockPredict(page);
  await openPredict(page);
  await complete(page, 0, "HIT");
  await complete(page, 1, "SUPER HIT");
  await card(page, 1)
    .getByRole("button", {
      name: `Save ${predictRows[1].movie.title} prediction`,
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Log in", exact: true })
    .click();
  await page.getByLabel("Email or username").fill("member");
  await page.getByLabel("Password", { exact: true }).fill("password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect.poll(() => state.saved.size).toBe(1);
  expect(
    state.submissions[0].predictions.map((item: any) => item.movieId),
  ).toEqual(["102"]);
  await expect(
    page.getByRole("progressbar", { name: "Saved predictions" }),
  ).toHaveAttribute("aria-valuenow", "1");
  await expect(
    page.getByRole("button", { name: "Submit 1 Prediction", exact: true }),
  ).toBeEnabled();
});

test("reference captures show saved and unsaved compact rows, progress and the expanded gradient slider", async ({
  page,
}, info) => {
  const state = await mockPredict(page, { signedIn: true });
  await page.setViewportSize({ width: 390, height: 920 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPredict(page);
  await complete(page, 2, "HIT");
  await card(page, 2)
    .getByRole("button", {
      name: `Save ${predictRows[2].movie.title} prediction`,
      exact: true,
    })
    .click();
  await expect.poll(() => state.saved.size).toBe(1);
  await complete(page, 0, "AVERAGE");
  await card(page, 0)
    .getByRole("button", {
      name: "Set opening prediction to 100 crore",
      exact: true,
    })
    .click();
  await card(page, 0)
    .getByRole("button", {
      name: `Predict ${predictRows[0].movie.title}`,
      exact: true,
    })
    .click();
  await card(page, 2)
    .getByRole("button", {
      name: `Predict ${predictRows[2].movie.title}`,
      exact: true,
    })
    .click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: info.outputPath("reference-1-compact-list.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 430, height: 932 });
  await page.screenshot({
    path: info.outputPath("reference-2-top-and-progress.png"),
    fullPage: true,
  });
  await expand(page, 1);
  await card(page, 1)
    .getByRole("button", {
      name: "Set opening prediction to 50 crore",
      exact: true,
    })
    .click();
  await card(page, 1)
    .getByRole("button", {
      name: "Decrease opening prediction by 10 crore",
      exact: true,
    })
    .click();
  const slider = card(page, 1).getByRole("slider");
  await slider.focus();
  for (let step = 0; step < 5; step++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "₹42.5 Cr");
  await slider.blur();
  await card(page, 1).screenshot({
    path: info.outputPath("reference-3-expanded-slider.png"),
  });
});

test("native slider drag updates continuously and releases cleanly before half-crore keyboard tuning", async ({
  page,
}) => {
  await mockPredict(page);
  await openPredict(page);
  await expand(page, 0);
  const current = card(page, 0),
    slider = current.getByRole("slider");
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  const thumbPosition =
    (Number(await slider.inputValue()) - 100) / (30000 - 100);
  await page.mouse.move(box.x + 17 + thumbPosition * (box.width - 34), y);
  await page.mouse.down();
  await expect(current.locator(".predict-slider")).toHaveAttribute(
    "data-active",
    "true",
  );
  const start = Number(await slider.inputValue());
  await page.mouse.move(box.x + box.width * 0.7, y, { steps: 8 });
  const dragged = Number(await slider.inputValue());
  expect(dragged).toBeGreaterThan(start);
  expect(dragged % 50).toBe(0);
  await page.mouse.up();
  await expect(current.locator(".predict-slider")).toHaveAttribute(
    "data-active",
    "false",
  );
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue(String(dragged + 50));
});

test("verdict pills keep taps and keyboard selection through animated expansion and focus scrolling", async ({
  page,
}) => {
  await mockPredict(page);
  await openPredict(page);
  for (const index of [0, 1, 0]) {
    await complete(page, index, "HIT");
    const current = card(page, index);
    await current
      .getByRole("radio", { name: "HIT", exact: true })
      .press("ArrowRight");
    await expect(
      current.getByRole("radio", { name: "SUPER HIT", exact: true }),
    ).toBeChecked();
    await expect(
      current.getByRole("radio", { name: "SUPER HIT", exact: true }),
    ).toBeFocused();
    await current
      .getByRole("radio", { name: "SUPER HIT", exact: true })
      .press("End");
    await expect(
      current.getByRole("radio", { name: "ATBB", exact: true }),
    ).toBeChecked();
    await current
      .getByRole("radio", { name: "ATBB", exact: true })
      .press("ArrowRight");
    await expect(
      current.getByRole("radio", { name: "FLOP", exact: true }),
    ).toBeChecked();
    await expect(
      current.locator('[role="radio"][aria-checked="true"]'),
    ).toHaveCount(1);
    expect(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).scrollBehavior,
      ),
    ).toBe("auto");
  }
  await page.getByRole("tab", { name: "Collections", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => getComputedStyle(document.documentElement).scrollBehavior,
      ),
    )
    .toBe("smooth");
});

test("saved collapsed cards visibly open only their own community list", async ({
  page,
}, info) => {
  const state = await mockPredict(page, { signedIn: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await openPredict(page);
  await complete(page, 0, "ATBB");
  await complete(page, 2, "SUPER HIT");
  await page
    .getByRole("button", { name: "Submit 2 Predictions", exact: true })
    .click();
  await expect(
    page.getByRole("progressbar", { name: "Saved predictions" }),
  ).toHaveAttribute("aria-valuenow", "2");
  for (const index of [0, 2]) {
    await card(page, index)
      .getByRole("button", {
        name: `Predict ${predictRows[index].movie.title}`,
        exact: true,
      })
      .click();
    await expect(
      card(page, index).getByRole("button", {
        name: "View others’ predictions",
        exact: true,
      }),
    ).toBeVisible();
  }
  await expect(
    page.getByRole("button", { name: "View others’ predictions", exact: true }),
  ).toHaveCount(2);
  await expect(
    card(page, 1).getByRole("button", { name: /others’ predictions/ }),
  ).toHaveCount(0);
  expect(state.communityRequests).toEqual([]);
  await card(page, 0)
    .getByRole("button", { name: "View others’ predictions", exact: true })
    .click();
  await expect(card(page, 0).locator(".predict-expansion")).toHaveCSS(
    "opacity",
    "1",
  );
  await expect(
    card(page, 0).getByRole("heading", {
      name: `Community Predictions — ${predictRows[0].movie.title}`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    card(page, 0).getByText("@cinefan", { exact: true }),
  ).toBeVisible();
  await expect(
    card(page, 0).getByText("₹55 Cr", { exact: true }),
  ).toBeVisible();
  await expect(card(page, 0).getByText("HIT", { exact: true })).toBeVisible();
  await expect(
    card(page, 0).getByText("YOUR PREDICTION", { exact: true }),
  ).toHaveCount(0);
  expect(state.communityRequests).toEqual(["101"]);
  await card(page, 0).screenshot({
    path: info.outputPath("saved-card-community-action.png"),
  });
  await card(page, 0)
    .getByRole("button", { name: "Hide predictions", exact: true })
    .click();
  await expect(
    card(page, 0).getByRole("button", {
      name: "View others’ predictions",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    card(page, 0).getByRole("heading", { name: /Community Predictions/ }),
  ).toHaveCount(0);
  await card(page, 2)
    .getByRole("button", { name: "View others’ predictions", exact: true })
    .click();
  await expect(
    card(page, 2).getByRole("heading", {
      name: `Community Predictions — ${predictRows[2].movie.title}`,
      exact: true,
    }),
  ).toBeVisible();
  expect(state.communityRequests).toEqual(["101", "103"]);
  await page.setViewportSize({ width: 320, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("community averages are public, omit empty movies and fit beside a pick on small phones", async ({ page }, info) => {
  const state = await mockPredict(page);
  state.setAverages([
    { movieId: "101", predictionCount: 37, averageOpeningLakh: 8816.6666667 },
    { movieId: "102", predictionCount: 12345, averageOpeningLakh: 30000 },
  ]);
  state.setTotalPredictions(12400);
  await openPredict(page);
  const average = card(page).getByLabel(`Community average for ${predictRows[0].movie.title}`);
  await expect(average).toContainText("₹88.17 Cr");
  await expect(average).not.toContainText("predictions");
  await expect(card(page, 2).locator(".predict-average")).toHaveCount(0);
  await expect(card(page).getByLabel(`Total predictions for ${predictRows[0].movie.title}`)).toHaveText('Total 37');
  await expect(card(page, 1).getByLabel(`Total predictions for ${predictRows[1].movie.title}`)).toHaveText('Total 12,345');
  await expect(card(page, 2).getByLabel(`Total predictions for ${predictRows[2].movie.title}`)).toHaveText('Total 0');
  await expect(page.getByLabel('Total predictions across all films')).toContainText('Total 12,400');
  expect(state.communityRequests).toHaveLength(0);
  for (const width of [320, 390, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(average).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const selector of [".predict-average", ".predict-average strong"]) {
      expect(await card(page, 1).locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    await page.screenshot({ path: info.outputPath(`community-average-${width}.png`), fullPage: true });
  }
});

test('prediction count controls movie order and rank while live updates preserve an expanded draft', async ({ page }) => {
  const state = await mockPredict(page);
  state.setAverages([{ movieId: '101', predictionCount: 3, averageOpeningLakh: 6500 }, { movieId: '102', predictionCount: 12, averageOpeningLakh: 7500 }]);
  await openPredict(page);
  const cards = page.locator('[data-predict-movie]');
  await expect(cards.first()).toHaveAttribute('data-predict-movie', '102');
  await expect(card(page, 1).locator('.predict-rank')).toContainText('#01');
  await expect(card(page).locator('.predict-rank')).toContainText('#02');
  await expect(page.getByText('FILMEE PREDICT · MOST PREDICTED', { exact: true })).toBeVisible();
  await complete(page, 0, 'HIT');
  state.setAverages([{ movieId: '101', predictionCount: 13, averageOpeningLakh: 6500 }, { movieId: '102', predictionCount: 12, averageOpeningLakh: 7500 }]);
  await expect(cards.first()).toHaveAttribute('data-predict-movie', '101', { timeout: 12000 });
  await expect(card(page).locator('.predict-rank')).toContainText('#01');
  await expect(card(page).getByRole('slider')).toHaveValue('5050');
  await expect(card(page).getByRole('radio', { name: 'HIT', exact: true })).toBeChecked();
  expect(state.submissions).toHaveLength(0);
});

test("a signed-in saved deep link keeps its community average and updates as others predict", async ({ page }) => {
  const state = await mockPredict(page, { signedIn: true });
  state.saved.set("101", {
    movieId: "101", movie: predictRows[0].movie, openingLakh: 8800,
    verdict: "BLOCKBUSTER", version: 1, editCount: 0,
    submittedAt: "2026-10-16T15:00:00.000Z", updatedAt: "2026-10-16T15:00:00.000Z",
  });
  state.setAverages([{ movieId: "101", predictionCount: 12, averageOpeningLakh: 9200 }]);
  await openPredict(page, "/box-office/predict/101");
  const average = card(page).getByLabel(`Community average for ${predictRows[0].movie.title}`);
  await expect(card(page).getByText("YOUR PREDICTION", { exact: true })).toBeVisible();
  await expect(average).toContainText("₹92 Cr");
  await expect(card(page).getByLabel(`Total predictions for ${predictRows[0].movie.title}`)).toHaveText('Total 12');
  state.setAverages([{ movieId: "101", predictionCount: 13, averageOpeningLakh: 9250 }]);
  await expect(average).toContainText("₹92.5 Cr", { timeout: 12000 });
  await expect(card(page).getByLabel(`Total predictions for ${predictRows[0].movie.title}`)).toHaveText('Total 13');
  await expect(average).not.toContainText("predictions");
  expect(state.communityRequests).toHaveLength(0);
});

test("saving a prediction refreshes the average immediately without reopening the card", async ({ page }) => {
  const state = await mockPredict(page, { signedIn: true });
  await openPredict(page);
  await expect(card(page).locator(".predict-average")).toHaveCount(0);
  await complete(page, 0);
  state.setAverages([{ movieId: "101", predictionCount: 1, averageOpeningLakh: 5050 }]);
  await page.getByRole("button", { name: "Submit 1 Prediction", exact: true }).click();
  await expect(card(page).locator(".predict-average")).toContainText("₹50.5 Cr");
  await expect(card(page).getByLabel(`Total predictions for ${predictRows[0].movie.title}`)).toHaveText('Total 1');
  await expect(page.getByLabel('Total predictions across all films')).toContainText('Total 1');
  await expect(card(page).locator(".predict-average")).not.toContainText("prediction");
  expect(state.submissions).toHaveLength(1);
});

test("a verified TBA film accepts a prediction from its direct link and keeps sharing available", async ({ page }) => {
  const state = await mockPredict(page, { signedIn: true });
  const row = { ...predictRows[2], movie: { ...predictRows[2].movie, releaseDate: null },
    challenge: { ...predictRows[2].challenge, accepting: true, deadlineAt: null,
      reason: "Open for predictions · Release date TBA" } };
  state.setDiscovery([predictRows[0], predictRows[1], row, ...predictRows.slice(3)]);
  await openPredict(page, "/box-office/predict/103");
  await expect(card(page, 2).getByRole("slider")).toBeEnabled();
  await expect(card(page, 2)).not.toContainText("Awaiting verified cutoff");
  await complete(page, 2, "HIT");
  await page.getByRole("button", { name: "Submit 1 Prediction", exact: true }).click();
  await expect(card(page, 2).getByText("YOUR PREDICTION", { exact: true })).toBeVisible();
  expect(state.saved.get("103").movie.releaseDate).toBeNull();
  await expect(card(page, 2).getByRole("button", { name: /^Share my prediction for / })).toBeEnabled();
  await expect(card(page, 2).getByRole("button", { name: "View others’ predictions", exact: true })).toBeVisible();
});
