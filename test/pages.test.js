// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Whole pages in three browser engines: the gallery, and (when DJ_MOCKUP names the mock-up folder)
// the mock-up's deck page running on this library. No script errors; no sideways scroll at 320, 390
// and 1280 px and on the long (3440 by 1080) and tall (1080 by 1920) forms; cables meet their ports;
// no text under 11 px; no target under 44 px (56 px on a touch desk); a keyboard walk where every stop
// shows its focus ring; the light formula of the style sheet equal to the one canvases use; a stage's
// rig across moves. In Chromium only: the contrast the brief promises in every theme and ramp, and
// the system's less-motion setting.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { MOCKUP } from "../scripts/files.mjs";
import { ENGINES, open, pause, visit } from "./harness.js";

const SIZES = [[320, 700], [390, 844], [1280, 800], [3440, 1080], [1080, 1920]];
const checks = (page, name, ...args) => page.evaluate(async ([n, a]) => (await import("/test/pages/checks.js"))[n](...a), [name, args]);

for (const engine of Object.keys(ENGINES)) {
  describe(`gallery in ${engine}`, () => {
    let b;
    before(async () => {
      b = await open(engine, { width: 1280, height: 800 });
      await visit(b.page, "/gallery/?all");
      await pause(400);
    });
    after(() => b?.close());

    for (const [w, h] of SIZES) {
      test(`${w} by ${h}: no sideways scroll, cables meet their ports, no text under 11 px, no target under 44 px`, async () => {
        await b.page.setViewportSize({ width: w, height: h });
        await pause(350);
        assert.equal(await checks(b.page, "overflowX"), false, "the page scrolls sideways");
        const { worst, seen } = await checks(b.page, "cableEnds");
        assert.ok(seen.length >= 1, "no cable was laid");
        assert.ok(worst <= 1.5, `a cable misses its port by ${worst} px: ${seen}`);
        assert.deepEqual(await checks(b.page, "smallText"), []);
        assert.deepEqual(await checks(b.page, "smallTargets", 44), []);
      });
    }

    test("a screen worked with whole hands: no target under 56 px", async () => {
      await b.page.setViewportSize({ width: 1080, height: 1920 });
      await b.page.evaluate(() => document.documentElement.toggleAttribute("data-dj-touch", true));
      await pause(300);
      assert.deepEqual(await checks(b.page, "smallTargets", 56), []);
      assert.equal(await checks(b.page, "overflowX"), false);
      await b.page.evaluate(() => document.documentElement.toggleAttribute("data-dj-touch", false));
    });

    test("a keyboard walk: every stop is a control on screen and shows its focus ring", async () => {
      await b.page.setViewportSize({ width: 1280, height: 800 });
      await b.page.evaluate(() => document.activeElement?.blur());
      const stops = [];
      for (let i = 0; i < 60; i += 1) {
        await b.page.keyboard.press("Tab");
        stops.push(await b.page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return { name: "body", kind: "body", ring: true, shown: true };
          const range = el.classList.contains("dj-native") ? el.closest("dj-knob, dj-fader, dj-place, dj-ring") : null;
          const ring = range ? range.hasAttribute("data-focus") : el.matches(":focus-visible") && (getComputedStyle(el.querySelector(":scope > .dj-cap") ?? el, el.classList.contains("dj-power") ? null : "::after").outlineStyle !== "none");
          const r = (range ?? el).getBoundingClientRect();
          const kind = el.classList.contains("dj-power") ? "power switch" : (range ?? el.closest("dj-choice, dj-grid, dj-button") ?? el).localName;
          return { name: `${kind} ${el.className}`, kind, ring, shown: r.width > 0 && r.height > 0 && !el.closest("[inert]") };
        }));
      }
      const bad = stops.filter((s) => !s.ring || !s.shown).map((s) => s.name);
      assert.deepEqual(bad, []);
      const kinds = new Set(stops.map((s) => s.kind));
      for (const kind of ["dj-knob", "dj-fader", "dj-place", "dj-ring", "dj-button", "dj-choice", "dj-grid", "power switch"]) assert.ok(kinds.has(kind), `the walk never reached a ${kind}`);
    });

    test("the light formula of the style sheet is the one canvases use, in every theme and ramp", async () => {
      const worst = await b.page.evaluate(async () => {
        const { rgb } = await import("/test/pages/checks.js");
        const { light } = await import("/src/index.js");
        let most = 0;
        for (const theme of ["olive", "putty", "graphite", "clay"]) {
          for (const ramp of ["spectrum", "blue-yellow", "one-hue"]) {
            Object.assign(document.documentElement.dataset, { djTheme: theme, djRamp: ramp });
            await new Promise((done) => setTimeout(done)); // the kit hears of a theme change a moment later (a MutationObserver)
            for (const f of [0, 0.3, 0.7, 1]) {
              for (const lv of [0.25, 0.6, 1]) {
                const probe = document.createElement("i");
                probe.className = "dj-lit";
                probe.style.cssText = `position:absolute;--f:${f};--lv:${lv};background:var(--light)`;
                document.body.append(probe);
                const css = rgb(getComputedStyle(probe).backgroundColor);
                probe.remove();
                const canvas = rgb(light(f, lv, 1)); // the canvas colour is drawn opaque: compare it at full alpha
                const alpha = Math.min(1, lv * 20);
                if (alpha >= 1) most = Math.max(most, ...css.map((c, i) => Math.abs(c - canvas[i])));
              }
            }
          }
        }
        delete document.documentElement.dataset.djTheme;
        document.documentElement.dataset.djRamp = "spectrum";
        return most;
      });
      assert.ok(worst <= 2, `the two formulas differ by ${worst} of 255`);
    });

    if (engine === "chromium") {
      test("contrast: text 4.5 : 1 and marks and lights 3 : 1, in every theme and ramp", async () => {
        const failing = [];
        for (const theme of ["olive", "putty", "graphite", "clay"]) {
          for (const ramp of ["spectrum", "blue-yellow", "one-hue"]) {
            await b.page.evaluate(([t, r]) => Object.assign(document.documentElement.dataset, { djTheme: t, djRamp: r }), [theme, ramp]);
            for (const row of await checks(b.page, "themeContrast")) if (row.ratio < row.need) failing.push(`${theme}/${ramp}: ${row.pair} ${row.ratio}`);
          }
        }
        assert.deepEqual(failing, []);
      });

      test("less motion: the system's setting is followed and nothing breaks", async () => {
        const r = await open(engine, { width: 390, height: 844, reduced: true });
        await visit(r.page, "/gallery/?all");
        await pause(300);
        const state = await r.page.evaluate(async () => [document.documentElement.dataset.djMotion, (await import("/src/index.js")).clock.reduced]);
        const errors = [...r.errors];
        await r.close();
        assert.deepEqual(state, ["reduced", true]);
        assert.deepEqual(errors, []);
      });
    }

    test("a stage moved in the page plays on with its rig; one taken off the page stops it and makes none while off, and back on the page gets a new one", async () => {
      await b.page.setViewportSize({ width: 1280, height: 800 });
      const seen = await b.page.evaluate(async () => {
        const wait = (ms) => new Promise((done) => setTimeout(done, ms));
        const stage = document.getElementById("desk");
        const home = stage.parentElement;
        const moves = async (rig) => {
          const { deck } = rig.get("deck:A");
          const from = deck.beat;
          await wait(400);
          return deck.beat !== from;
        };
        const cables = () => stage.querySelectorAll("dj-cable").length;
        const rig = stage.rig;
        const before = { plays: await moves(rig), cables: cables() };
        home.append(stage); // a move in one step: off the page and on again
        const moved = { same: stage.rig === rig, plays: await moves(rig) };
        stage.remove();
        await wait(0);
        // off the page, reading its setup or its rig makes no rig (one made here would play on, never stopped)
        const off = { stopped: !(await moves(rig)), setup: stage.setup === undefined, rig: stage.rig === null };
        try {
          stage.setup = rig.setup;
          off.load = "loaded";
        } catch {
          off.load = "refused";
        }
        off.still = stage.rig === null;
        home.append(stage);
        await wait(100);
        const now = stage.rig;
        const back = {
          fresh: now !== rig,
          plays: await moves(now),
          bound: [...stage.querySelectorAll("[module]")].every((m) => m.rig === now && !!m.state && !m.hasAttribute("data-empty")),
          cables: cables(),
        };
        return { before, moved, off, back };
      });
      assert.deepEqual(seen, {
        before: { plays: true, cables: seen.before.cables },
        moved: { same: true, plays: true },
        off: { stopped: true, setup: true, rig: true, load: "refused", still: true },
        back: { fresh: true, plays: true, bound: true, cables: seen.before.cables },
      });
      assert.ok(seen.before.cables >= 1, "no cable on the stage");
      await pause(300);
      const { worst } = await checks(b.page, "cableEnds");
      assert.ok(worst <= 1.5, `after the moves a cable misses its port by ${worst} px`);
    });

    test("no script errors", () => {
      assert.deepEqual(b.errors, []);
    });
  });
}

describe("the mock-up's deck page, running on the library", { skip: !MOCKUP && "DJ_MOCKUP names no mock-up folder" }, () => {
  for (const engine of Object.keys(ENGINES)) {
    test(`${engine}: no script errors and no sideways scroll at every size; every module stands; the Place wheel takes a straight drag`, async () => {
      const b = await open(engine, { width: 1280, height: 800 });
      try {
        await visit(b.page, "/on-library/dev/deck.html?all");
        await pause(500);
        const state = await b.page.evaluate(() => ({
          modules: document.querySelectorAll(".dj-module").length,
          empty: document.querySelectorAll(".dj-module[data-empty]").length,
          broken: document.querySelectorAll("[data-dj-broken]").length,
          rings: document.querySelectorAll("dj-ring").length,
        }));
        assert.deepEqual(state, { modules: 12, empty: 0, broken: 0, rings: 7 });
        for (const [w, h] of SIZES) {
          await b.page.setViewportSize({ width: w, height: h });
          await pause(300);
          assert.equal(await checks(b.page, "overflowX"), false, `sideways scroll at ${w} by ${h}`);
          const { worst } = await checks(b.page, "cableEnds");
          assert.ok(worst <= 1.5, `a cable misses its port by ${worst} px at ${w} by ${h}`);
        }
        await b.page.setViewportSize({ width: 1280, height: 800 });
        await pause(300);
        const ring = "#s-full dj-ring";
        await b.page.locator(ring).scrollIntoViewIfNeeded();
        await b.page.evaluate((s) => Object.assign(document.querySelector(s).deck, { playing: false, beat: 10 }), ring);
        const r = await b.page.locator(`${ring} .dj-c-body`).boundingBox();
        await b.page.mouse.move(r.x + r.width / 2, r.y + r.height * 0.8);
        await b.page.mouse.down();
        await b.page.mouse.move(r.x + r.width / 2 + 60, r.y + r.height * 0.8, { steps: 10 });
        await b.page.mouse.up();
        const moved = (await b.page.evaluate((s) => document.querySelector(s).deck.beat, ring)) - 10;
        assert.ok(moved > 0.2, `a drag to the right at the bottom of the wheel moved ${moved} beats`);
        assert.deepEqual(b.errors, []);
      } finally {
        await b.close();
      }
    });
  }
});
