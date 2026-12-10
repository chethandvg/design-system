// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Opens a page of this folder in a real browser engine, with no server: every request to ORIGIN is
// answered from disk (scripts/files.mjs), fonts from the web only when asked, everything else is
// refused. Collects script errors. Also the hand: a mouse, a finger (Chromium only) and the wheel.

import { chromium, firefox, webkit } from "playwright";
import { fileFor, typeOf } from "../scripts/files.mjs";

export const ORIGIN = "http://ds.test";
export const ENGINES = { chromium, firefox, webkit };

/**
 * One browser with one page. `engine`: chromium | firefox | webkit. `touch`: the page is on a touch
 * screen (fingers through the DevTools protocol, Chromium only). `fonts`: load the two web fonts.
 */
export async function open(engine = "chromium", { width = 1280, height = 800, touch = false, fonts = false, scheme = "dark", reduced = false } = {}) {
  const browser = await ENGINES[engine].launch();
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: touch,
    colorScheme: scheme,
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const errors = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === ORIGIN) {
      const file = fileFor(url.pathname);
      if (!file) errors.push(`missing ${url.pathname}`);
      return file ? route.fulfill({ path: file, contentType: typeOf(file) }) : route.fulfill({ status: 404, body: "" });
    }
    return fonts && /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`${error.message}\n${error.stack ?? ""}`));
  page.on("console", (message) => message.type() === "error" && !/net::ERR_FAILED|Failed to load resource/.test(message.text()) && errors.push(message.text()));
  const cdp = engine === "chromium" ? await context.newCDPSession(page) : null;
  return { browser, context, page, errors, cdp, close: () => browser.close() };
}

/** Goes to a page of this folder and waits until its elements are defined and two frames have passed. */
export async function visit(page, path) {
  await page.goto(ORIGIN + path);
  await page.waitForFunction(() => customElements.get("dj-stage") && document.readyState === "complete");
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/** The middle of an element (or a point in it, as fractions of its box), in page pixels. */
export async function at(page, selector, fx = 0.5, fy = 0.5) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

/** A mouse drag from one point by (dx, dy) in small steps. */
export async function drag(page, from, dx, dy, steps = 12) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps });
  await page.mouse.up();
}

/** Fingers, through the DevTools protocol (Chromium): real touch input, so pointer events, touch-action and capture are the browser's own. */
export function finger(cdp) {
  const send = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(({ x, y, id = 1 }) => ({ x, y, id })) });
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  return {
    async tap({ x, y }) {
      await send("touchStart", [{ x, y }]);
      await send("touchEnd", []);
    },
    async doubleTap(point, gap = 120) {
      await this.tap(point);
      await pause(gap);
      await this.tap(point);
    },
    /** A finger's drag by (dx, dy) in `steps` moves, `gap` milliseconds apart (0: as fast as they go). */
    async drag({ x, y }, dx, dy, steps = 12, gap = 0) {
      await send("touchStart", [{ x, y }]);
      for (let i = 1; i <= steps; i += 1) {
        await send("touchMove", [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }]);
        if (gap) await pause(gap);
      }
      await send("touchEnd", []);
    },
    async press({ x, y }, ms) {
      await send("touchStart", [{ x, y }]);
      await pause(ms);
      await send("touchEnd", []);
    },
    send,
  };
}

export const pause = (ms) => new Promise((done) => setTimeout(done, ms));
