// FakeDeafen: the button and its options, with the mouse and the keyboard.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFileSync } from "node:fs";
import { chromium } from "../tools/node_modules/playwright/index.mjs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
let browser;
after(() => browser?.close());

/** The plugin beside an invented user panel, in a call: `i` in the page is the running plugin. */
async function fakeDeafen({ locale = "en-US", classes = "theme-dark" } = {}) {
  browser ??= await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1320, height: 900 } })).newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.setContent(`<!doctype html><html class="${classes}"><body></body></html>`);
  await page.evaluate((l) => {
    window.__locale = l;
    window.one = (q) => document.querySelector(q);
    window.all = (q) => [...document.querySelectorAll(q)];
  }, locale);
  await page.addScriptTag({ content: read("tools/stage.js") });
  await page.addScriptTag({ content: `{const module={exports:{}};${read("FakeDeafen.plugin.js")}\nwindow.i=new module.exports();i.start();}` });
  return page;
}
const done = async (page) => { assert.deepEqual(page.errors, []); await page.context().close(); };

for (const locale of ["en-US", "fr"]) for (const classes of ["theme-dark", "theme-light"]) test(`the options fit and line up, ${locale}, ${classes}`, async () => {
  const page = await fakeDeafen({ locale, classes });
  await page.locator(".fd-btn").click({ button: "right" });
  assert.deepEqual(await page.evaluate(() => {
    const out = [], pop = one(".fd-pop").getBoundingClientRect(), panel = one(".panels_x").getBoundingClientRect();
    if (all(".fd-row").length !== 3) out.push("rows");
    if (pop.left < 8 || pop.top < 0 || pop.right > innerWidth || Math.abs(panel.top - pop.bottom - 8) > 1) out.push("placed wrong");
    if (new Set(all(".fd-row > :last-child").map((e) => Math.round(e.getBoundingClientRect().right))).size !== 1) out.push("controls not on one edge");
    for (const e of all(".fd-title, .fd-desc")) if (e.offsetHeight > 20 || e.scrollWidth > e.clientWidth) out.push(`does not fit on one line: ${e.textContent}`);
    if (one(".fd-key").scrollWidth > one(".fd-key").clientWidth) out.push("shortcut cut");
    return out;
  }), []);
  await done(page);
});

test("the switch, the button and the microphone say the same thing", async () => {
  const page = await fakeDeafen();
  const state = () => page.evaluate(() => [i.on, one(".fd-btn").getAttribute("aria-checked"), one(".fd-pop .fd-on").checked, __env.muted, __env.sent.at(-1)?.selfDeaf]);
  await page.locator(".fd-btn").click({ button: "right" });
  await page.locator(".fd-pop .fd-on").click();
  assert.deepEqual(await state(), [true, "true", true, true, true]);
  await page.locator(".fd-btn").click(); // the options stay open and follow
  assert.deepEqual(await state(), [false, "false", false, false, false]);
  await done(page);
});

test("the microphone option acts at once and is saved", async () => {
  const page = await fakeDeafen();
  await page.locator(".fd-btn").click();
  await page.locator(".fd-btn").click({ button: "right" });
  await page.locator(".fd-row input").nth(1).click();
  assert.deepEqual(await page.evaluate(() => [__env.muted, __env.saved.mute, __env.sent.at(-1).selfDeaf, __env.sent.at(-1).selfMute]), [false, false, true, false]);
  await done(page);
});

test("the shortcut: set, refused when too simple, cleared, and never fired while it is typed", async () => {
  const page = await fakeDeafen();
  const keys = () => page.evaluate(() => [i.cfg.keys.join("+"), one(".fd-key").value, i.on]);
  await page.locator(".fd-btn").click({ button: "right" });
  await page.locator(".fd-key").click();
  await page.keyboard.press("k");
  await page.keyboard.press("Control+Alt+f");
  assert.deepEqual(await keys(), ["Control+Alt+f", "Ctrl+Alt+F", false]);
  await page.locator(".fd-key").click();
  await page.keyboard.press("Control+Shift+K");
  assert.deepEqual(await keys(), ["Control+Shift+K", "Ctrl+Shift+K", false]);
  await page.keyboard.press("Control+Shift+K");
  assert.equal(await page.evaluate(() => i.on), true);
  await page.locator(".fd-key").click();
  await page.keyboard.press("Backspace");
  assert.deepEqual(await keys(), ["", "", true]);
  await done(page);
});

test("Escape, a click elsewhere, a second right-click and stopping all close the options", async () => {
  const page = await fakeDeafen();
  const button = page.locator(".fd-btn"), open = () => page.evaluate(() => !!one(".fd-pop"));
  for (const close of [() => page.keyboard.press("Escape"), () => page.mouse.click(900, 100), () => button.click({ button: "right" }), () => page.evaluate(() => i.stop())]) {
    await button.click({ button: "right" });
    assert.equal(await open(), true);
    await close();
    assert.equal(await open(), false);
  }
  assert.equal(await page.evaluate(() => !!one(".fd-btn")), false);
  await done(page);
});

test("BetterDiscord's settings hold the same options", async () => {
  const page = await fakeDeafen();
  await page.evaluate(() => document.body.append(i.getSettingsPanel()));
  assert.equal(await page.locator(".fd-panel .fd-row").count(), 3);
  await page.locator(".fd-panel .fd-on").click();
  assert.equal(await page.evaluate(() => i.on), true);
  await done(page);
});
