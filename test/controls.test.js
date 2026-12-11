// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Every kind of control, worked by every hand, in Chromium (the gallery's controls alone): a mouse
// (drag, tap on the scale, double click, wheel after the pointer rests), a finger through the
// DevTools protocol (drag, tap, double tap, long press, the knob's track, two fingers on pads, and a
// finger that scrolls the page across a control while the music plays) and the keys.
// The interaction test runs on every subclass of the continuous control, not on one.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { drag, finger, open, pause, visit } from "./harness.js";

let b;
let hand;
const page = () => b.page;
const value = (sel) => page().evaluate((s) => document.querySelector(s).value, sel);
const quietly = (sel, v) => page().evaluate(([s, x]) => document.querySelector(s).set(x, { quiet: true }), [sel, v]);
const near = (a, want, eps, what = "") => assert.ok(Math.abs(a - want) <= eps, `${what} ${a} is not within ${eps} of ${want}`);
const keys = async (sel, ...presses) => {
  await page().focus(`${sel} input`);
  for (const k of presses) await page().keyboard.press(k);
};
const blur = () => page().evaluate(() => document.activeElement?.blur());
/** From now on, every value the control tells (its "input" events, what a module hears and sends to the sound). */
const listen = (sel) => page().evaluate((s) => {
  const el = document.querySelector(s);
  if (!el.testTold) el.addEventListener("input", () => el.testTold.push(+el.value));
  el.testTold = [];
}, sel);
const told = (sel) => page().evaluate((s) => document.querySelector(s).testTold, sel);
const deckBeat = () => page().evaluate(() => document.getElementById("ring").deck.beat);
const deckAt = (beat) => page().evaluate((x) => Object.assign(document.getElementById("ring").deck, { beat: x, playing: false }), beat);

/** Where the run of a continuous control lies (the open track of a knob, else its body), with its cap. */
async function geo(sel) {
  await page().locator(sel).scrollIntoViewIfNeeded();
  return page().evaluate((s) => {
    const el = document.querySelector(s);
    const run = el.open ? el.run : el.body;
    const r = run.getBoundingClientRect();
    const c = run.querySelector(".dj-slide .dj-seat")?.getBoundingClientRect();
    const flat = r.width > r.height * 1.2;
    const cap = c ? (flat ? c.width : c.height) : 0;
    return { l: r.left, t: r.top, w: r.width, h: r.height, flat, cap, len: flat ? r.width - cap : r.height - cap, capAt: c && { x: c.left + c.width / 2, y: c.top + c.height / 2, x1: c.right - 2 } };
  }, sel);
}
/** The point of a run at place f (0 to 1). */
const along = (g, f) => (g.flat ? { x: g.l + g.cap / 2 + f * g.len, y: g.t + g.h / 2 } : { x: g.l + g.w / 2, y: g.t + g.cap / 2 + (1 - f) * g.len });

const mouseDrag = (from, dx, dy, steps) => drag(page(), from, dx, dy, steps);
/** The middle of the i-th element that `sel` finds, scrolled into view. */
async function centre(sel, i = 0) {
  await page().locator(sel).nth(i).scrollIntoViewIfNeeded();
  const r = await page().locator(sel).nth(i).boundingBox();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

/**
 * At a phone's width, while the deck plays, a finger moves 160 px up across the middle of `sel` (and 8 px sideways, as a
 * finger does), in 16 moves 20 ms apart. Returns how many beats the music lost against its own clock (0: it played on)
 * and how far the page scrolled.
 */
async function scrollAcross(sel) {
  await page().setViewportSize({ width: 390, height: 844 });
  try {
    await page().evaluate((s) => scrollBy(0, document.querySelector(s).getBoundingClientRect().top - 300), sel);
    await page().evaluate(() => Object.assign(document.getElementById("ring").deck, { beat: 10, playing: true }));
    await pause(200);
    const read = () => page().evaluate(async () => {
      const { clock } = await import("/src/index.js");
      const { deck } = document.getElementById("ring");
      return { beat: deck.beat, s: clock.seconds, bpm: deck.bpm, y: scrollY };
    });
    const r = await page().locator(sel).boundingBox();
    const a = await read();
    await hand.drag({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, 8, -160, 16, 20);
    await pause(100);
    const z = await read();
    return { lost: ((z.s - a.s) * a.bpm) / 60 - (z.beat - a.beat), scrolled: z.y - a.y };
  } finally {
    await deckAt(10);
    await page().setViewportSize({ width: 1280, height: 900 });
  }
}

/** Did the page see the last wheel event as taken by a control? */
const wheelTaken = () => page().evaluate(() => window.lastWheelTaken);
async function wheelAt(point, { rest = true, dy = -100, ctrl = false } = {}) {
  await page().mouse.move(point.x, point.y);
  if (rest) await pause(450);
  if (ctrl) await page().keyboard.down("Control");
  await page().mouse.wheel(0, dy);
  if (ctrl) await page().keyboard.up("Control");
  await pause(80);
}

/**
 * The deck plays, `sel` has had the focus for 1.5 s and the pointer rests on `point`: one notch of the
 * wheel up. Returns how far that notch moved the music (read just before and just after any control
 * heard the wheel) and whether a control took the wheel.
 */
async function notchWhilePlaying(sel, point) {
  await page().evaluate(() => Object.assign(document.getElementById("ring").deck, { beat: 10, playing: true }));
  await page().focus(`${sel} input`);
  await pause(1500);
  await page().evaluate(() => {
    const { deck } = document.getElementById("ring");
    window.notch = [];
    addEventListener("wheel", () => window.notch.push(deck.beat), { capture: true, once: true });
    document.addEventListener("wheel", () => window.notch.push(deck.beat), { once: true, passive: true });
  });
  await wheelAt(point);
  const [from, to] = await page().evaluate(() => window.notch);
  const taken = await wheelTaken();
  await deckAt(10);
  await blur();
  await page().mouse.move(5, 5);
  return { moved: to - from, taken };
}

before(async () => {
  b = await open("chromium", { width: 1280, height: 900, touch: true });
  await visit(page(), "/gallery/?all");
  await page().evaluate(() => document.addEventListener("wheel", (e) => (window.lastWheelTaken = e.defaultPrevented), { passive: true }));
  hand = finger(b.cdp);
});
after(() => b?.close());

// --- the one continuous control: the same hands on every straight kind --------------------------------

const STRAIGHT = [
  ["knob, slider skin", "#k-slider", { def: 0.5, step: 0.025 }],
  ["fader, upright", "#f-up", { def: 0.8, step: 0.025 }],
  ["fader, flat", "#f-flat", { def: 0.5, step: 0.025 }],
];
const STRAIGHT_EPS = 0.005; // a drag moves a straight run one to one with the hand, from where it landed (the input keeps a fine step, 0.0025)

for (const [kind, sel, { def, step }] of STRAIGHT) {
  describe(kind, () => {
    test("a press on the cap that does not move leaves the value; a drag moves it with the hand, never to the hand", async (t) => {
      await quietly(sel, 0.2);
      let g = await geo(sel);
      await page().mouse.click(g.capAt.x1, g.capAt.y);
      assert.equal(await value(sel), 0.2, "a click on the cap's edge moved it");
      g = await geo(sel);
      const from = along(g, 0.7); // far from the cap: a drag from here must not jump to here
      const dx = g.flat ? 40 : 0;
      const dy = g.flat ? 0 : -40;
      await mouseDrag(from, dx, dy);
      const moved = (await value(sel)) - 0.2;
      t.diagnostic(`a mouse's 40 px moved it ${moved}; exact ${40 / g.len}`);
      near(moved, 40 / g.len, STRAIGHT_EPS, `a mouse's 40 px on a run of ${g.len} px moved it`);
    });

    test("a finger's drag moves it with the finger; on a flat one, a finger that moves up scrolls the page and leaves it", async (t) => {
      await quietly(sel, 0.2);
      const g = await geo(sel);
      await hand.drag(along(g, 0.7), g.flat ? 40 : 0, g.flat ? 0 : -40);
      const moved = (await value(sel)) - 0.2;
      t.diagnostic(`a finger's 40 px moved it ${moved}; exact ${40 / g.len}`);
      near(moved, 40 / g.len, STRAIGHT_EPS, `a finger's 40 px on a run of ${g.len} px moved it`);
      if (!g.flat) return;
      await quietly(sel, 0.2);
      const { scrolled } = await scrollAcross(`${sel} .dj-c-body`);
      t.diagnostic(`a finger 160 px up: the page scrolled ${scrolled} px, value ${await value(sel)}`);
      assert.ok(scrolled > 100, `the page scrolled ${scrolled} px`);
      assert.equal(await value(sel), 0.2, "a finger that scrolled the page moved it");
    });

    test("a tap on the scale goes there", async () => {
      await quietly(sel, 0.2);
      const g = await geo(sel);
      const p = along(g, 0.75);
      await page().mouse.click(p.x, p.y);
      near(await value(sel), 0.75, 0.02, "tap at 75 %:");
    });

    test("a double click and a finger's double tap go back to the default; so does a long press that never moves", async () => {
      for (const act of ["dblclick", "doubletap", "longpress"]) {
        await quietly(sel, 0.2);
        const p = along(await geo(sel), 0.6);
        if (act === "dblclick") await page().mouse.dblclick(p.x, p.y);
        else if (act === "doubletap") await hand.doubleTap(p);
        else await hand.press(p, 750);
        await pause(60);
        assert.equal(await value(sel), def, act);
      }
    });

    test("a double click or a double tap tells only the default, never the tapped value; a tap tells its place once no second tap can come", async () => {
      for (const act of ["dblclick", "doubletap", "tap", "fingertap"]) {
        await quietly(sel, 0.2);
        await listen(sel);
        const p = along(await geo(sel), 0.85);
        if (act === "dblclick") await page().mouse.dblclick(p.x, p.y, { delay: 0 });
        else if (act === "doubletap") await hand.doubleTap(p, 180);
        else if (act === "tap") await page().mouse.click(p.x, p.y);
        else await hand.tap(p);
        const early = await told(sel);
        await pause(450);
        const heard = await told(sel);
        if (act.endsWith("tap") && !act.startsWith("double")) {
          assert.deepEqual(early, [], `${act}: told before a second tap could come`);
          assert.equal(heard.length, 1, `${act}: told ${heard}`);
          near(heard[0], 0.85, 0.02, `${act} at 85 %:`);
        } else assert.deepEqual(heard, [def], `${act}: told ${heard}`);
      }
    });

    test("the wheel steps it once the pointer has rested on it; not when the pointer has just come; never with Ctrl (the page's zoom)", async () => {
      await quietly(sel, 0.2);
      await blur();
      const p = along(await geo(sel), 0.5);
      await page().mouse.move(5, 5);
      await wheelAt(p, { rest: false });
      assert.equal(await value(sel), 0.2, "a pointer that just arrived took the wheel");
      assert.equal(await wheelTaken(), false);
      // the control has the focus, and the page is being scrolled when it comes under the pointer: the page keeps the wheel
      await page().focus(`${sel} input`);
      const g = await geo(sel);
      await page().mouse.move(g.l + g.w / 2, Math.max(5, g.t - 120));
      await page().mouse.wheel(0, -40);
      await pause(40);
      const r = along(await geo(sel), 0.5);
      await page().mouse.move(r.x, r.y);
      await page().mouse.wheel(0, -40);
      await pause(80);
      assert.equal(await value(sel), 0.2, "a page scroll passing over a focused control moved it");
      await blur();
      await pause(400);
      const q = along(await geo(sel), 0.5); // the page may have scrolled
      await wheelAt(q);
      near(await value(sel), 0.2 + step, 1e-9, "after a rest, one notch:");
      assert.equal(await wheelTaken(), true);
      await wheelAt(q, { ctrl: true });
      near(await value(sel), 0.2 + step, 1e-9, "Ctrl and the wheel:");
      assert.equal(await wheelTaken(), false, "the page's zoom was blocked");
      await page().mouse.move(5, 5);
    });

    test("keys: arrows a step, Shift a fine step, Page a big step, Home and End, Delete the default", async () => {
      await quietly(sel, 0.2);
      await keys(sel, "ArrowUp");
      near(await value(sel), 0.2 + step, 1e-9, "ArrowUp");
      await keys(sel, "Shift+ArrowDown");
      near(await value(sel), 0.2 + step - step / 10, 1e-9, "Shift+ArrowDown");
      await keys(sel, "PageDown");
      near(await value(sel), 0.2 + step - step / 10 - step * 5, 1e-9, "PageDown");
      await keys(sel, "End");
      assert.equal(await value(sel), 1);
      await keys(sel, "Home");
      assert.equal(await value(sel), 0);
      await keys(sel, "Delete");
      assert.equal(await value(sel), def);
      await blur();
    });
  });
}

test("a named number too close to the one before it is marked to show only in fine mode on a flat run (the gain scale: −6)", async () => {
  const named = await page().evaluate(() => [...document.querySelectorAll("#k-slider .dj-ticks i[data-n]")].filter((i) => !i.hasAttribute("data-quiet")).map((i) => [i.dataset.n, i.hasAttribute("data-tight")]));
  assert.deepEqual(named, [["−12", false], ["−6", true], ["0", false], ["+3", false]]);
});

// --- the knob skin: nobody turns it ---------------------------------------------------------------

describe("knob, knob skin", () => {
  const sel = "#k-knob";
  const middle = async () => {
    await page().locator(sel).scrollIntoViewIfNeeded();
    const r = await page().locator(`${sel} .dj-c-body`).boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const isOpen = () => page().evaluate((s) => document.querySelector(s).open, sel);
  const closeAll = async () => {
    await page().keyboard.press("Escape");
    await page().mouse.click(5, 5);
  };

  test("a mouse drags it to the right or up for more", async () => {
    for (const [dx, dy] of [[85, 0], [0, -85]]) {
      await quietly(sel, 0.1);
      await mouseDrag(await middle(), dx, dy);
      const moved = (await value(sel)) - 0.1;
      assert.ok(moved > 0.35 && moved <= 0.5 + 1e-9, `moved ${moved} for 85 px (${dx}, ${dy})`);
      assert.equal(await isOpen(), false, "a mouse opened a track");
    }
  });

  test("a finger that moves on it opens a straight track under it while it moves, and moves the value along it", async () => {
    await quietly(sel, 0.3);
    const p = await middle();
    await hand.send("touchStart", [p]);
    for (let i = 1; i <= 10; i += 1) await hand.send("touchMove", [{ x: p.x, y: p.y - 6 * i }]);
    const openWhileMoving = await isOpen();
    await hand.send("touchEnd", []);
    assert.equal(openWhileMoving, true);
    assert.equal(await isOpen(), false, "the track stayed after the finger let go");
    const moved = (await value(sel)) - 0.3;
    assert.ok(moved > 0.15 && moved < 0.35, `moved ${moved} for 60 px up a 200 px track`);
  });

  test("a tap opens the track and keeps it, with a plus key and a scale to tap; Escape closes it", async () => {
    await quietly(sel, 0.3);
    await hand.tap(await middle());
    assert.equal(await isOpen(), true);
    await page().locator(`${sel} .dj-track [data-step="1"]`).click();
    near(await value(sel), 0.325, 1e-9, "the plus key:");
    const g = await geo(sel); // the open track's run
    const p = along(g, 0.9);
    await hand.tap(p);
    near(await value(sel), 0.9, 0.03, "a tap on the track's scale:");
    await page().focus(`${sel} input`);
    await page().keyboard.press("Escape");
    assert.equal(await isOpen(), false);
  });

  test("a double click and a double tap go back to the default and close the track", async () => {
    for (const act of ["dblclick", "doubletap"]) {
      await quietly(sel, 0.2);
      const p = await middle();
      if (act === "dblclick") await page().mouse.dblclick(p.x, p.y);
      else await hand.doubleTap(p);
      await pause(60);
      assert.equal(await value(sel), 0.5, act);
      assert.equal(await isOpen(), false, `${act} left the track open`);
      await closeAll();
    }
  });

  test("a double tap on the open track's scale tells only the default, never the tapped value", async () => {
    await quietly(sel, 0.2);
    await pause(400); // the last test's taps were on the same spot: this one must not be their second
    await hand.tap(await middle());
    assert.equal(await isOpen(), true);
    await listen(sel);
    await hand.doubleTap(along(await geo(sel), 0.9), 180);
    await pause(450);
    assert.deepEqual(await told(sel), [0.5]);
    assert.equal(await isOpen(), false, "the double tap left the track open");
    await closeAll();
  });

  test("the wheel after a rest, and the keys", async () => {
    await quietly(sel, 0.2);
    await wheelAt(await middle());
    near(await value(sel), 0.225, 1e-9, "wheel:");
    await page().mouse.move(5, 5);
    await keys(sel, "ArrowRight", "ArrowRight", "Shift+ArrowLeft");
    near(await value(sel), 0.2725, 1e-9, "keys:");
    await keys(sel, "Backspace");
    assert.equal(await value(sel), 0.5);
    await blur();
  });
});

// --- the place in the track: the whole-track slider and the round wheel ---------------------------

describe("place slider (the whole track)", () => {
  const sel = "#w-whole dj-place";
  const box = async () => {
    await page().locator("#w-whole").scrollIntoViewIfNeeded();
    return page().locator("#w-whole").boundingBox();
  };
  const at = (r, f) => ({ x: r.x + r.width * f, y: r.y + r.height / 2 });

  test("a tap goes there and a drag scrubs; a double click does not jump to the start", async () => {
    await deckAt(10);
    let r = await box();
    await page().mouse.click(...Object.values(at(r, 0.25)));
    near(await deckBeat(), 16, 0.7, "tap at a quarter of 64 beats:");
    r = await box();
    await mouseDrag(at(r, 0.25), r.width * 0.25, 0);
    near(await deckBeat(), 32, 2, "drag a quarter further:");
    await page().mouse.dblclick(...Object.values(at(r, 0.5)));
    near(await deckBeat(), 32, 1, "double click at the middle:");
    await hand.doubleTap(at(await box(), 0.75));
    near(await deckBeat(), 48, 1, "double tap at three quarters:");
  });

  test("a finger's tap goes there and a finger's drag scrubs", async () => {
    await deckAt(10);
    await hand.tap(at(await box(), 0.25));
    near(await deckBeat(), 16, 0.7, "a finger's tap at a quarter of 64 beats:");
    const r = await box();
    await hand.drag(at(r, 0.25), r.width * 0.25, 0);
    near(await deckBeat(), 32, 0.7, "a finger's drag a quarter further:");
  });

  test("while the music plays, a finger that moves up across it scrolls the page, and the music plays on", async (t) => {
    const { lost, scrolled } = await scrollAcross("#w-whole");
    t.diagnostic(`lost ${lost} beats; the page scrolled ${scrolled} px`);
    assert.ok(scrolled > 100, `the page scrolled ${scrolled} px`);
    assert.ok(Math.abs(lost) < 0.03, `the music lost ${lost} beats`);
  });

  test("the wheel moves it only while it has the focus (a seek is heard)", async () => {
    await blur();
    await deckAt(10);
    await wheelAt(at(await box(), 0.5));
    near(await deckBeat(), 10, 1e-9, "wheel without focus:");
    await page().focus(`${sel} input`);
    await wheelAt(at(await box(), 0.5));
    near(await deckBeat(), 11, 1e-6, "wheel with focus:");
    await page().mouse.move(5, 5);
  });

  test("while the music plays, a notch of the wheel moves it a beat on from where the music is now", async () => {
    const { moved, taken } = await notchWhilePlaying(sel, at(await box(), 0.5));
    assert.equal(taken, true);
    near(moved, 1, 0.006, "one notch up while playing (the input keeps the place to 0.01 beat):");
  });

  test("keys: arrows a beat, Shift a quarter, Page four bars, Home and End", async () => {
    await deckAt(10);
    await keys(sel, "ArrowRight");
    near(await deckBeat(), 11, 1e-6);
    await keys(sel, "Shift+ArrowRight");
    near(await deckBeat(), 11.25, 1e-6);
    await keys(sel, "PageUp");
    near(await deckBeat(), 27.25, 1e-6);
    await keys(sel, "Home");
    near(await deckBeat(), 0, 1e-6);
    await keys(sel, "End");
    near(await deckBeat(), 63.99, 1e-6);
    await blur();
  });
});

describe("place wheel (the ring): a straight drag", () => {
  const body = "#ring .dj-c-body";
  const point = async (fx, fy) => {
    await page().locator("#ring").scrollIntoViewIfNeeded();
    const r = await page().locator(body).boundingBox();
    return { x: r.x + r.width * fx, y: r.y + r.height * fy, w: r.width };
  };

  // the rim's top follows the hand from where it landed: one bar is the rim's length (the input keeps the place to 0.01 beat)
  const exact = (w, px) => (px / (Math.PI * w)) * 4;
  const RIM_EPS = 0.006;

  test("a drag to the right is later, to the left earlier, the same at its top and at its bottom; up and down move nothing", async (t) => {
    const moved = [];
    for (const [fy, dx, dy] of [[0.2, 40, 0], [0.8, 40, 0], [0.5, -40, 0], [0.5, 0, 60]]) {
      await deckAt(10);
      await mouseDrag(await point(0.5, fy), dx, dy);
      moved.push((await deckBeat()) - 10);
    }
    const most = exact((await point(0.5, 0.5)).w, 40);
    t.diagnostic(`a mouse's 40 px to the right moved ${moved[0]} beats; exact ${most}`);
    near(moved[0], most, RIM_EPS, "right at the top:");
    near(moved[1], moved[0], 1e-6, "right at the bottom:");
    near(moved[2], -moved[0], 1e-6, "left:");
    near(moved[3], 0, 1e-6, "down:");
  });

  test("a finger's drag sideways moves the place, the rim's top with the finger", async (t) => {
    await deckAt(10);
    const p = await point(0.5, 0.5);
    await hand.drag(p, 40, 0);
    const moved = (await deckBeat()) - 10;
    t.diagnostic(`a finger's 40 px to the right moved ${moved} beats; exact ${exact(p.w, 40)}`);
    near(moved, exact(p.w, 40), RIM_EPS, "a finger's 40 px to the right:");
  });

  test("while the music plays, a finger that moves up across it scrolls the page, and the music plays on", async (t) => {
    const { lost, scrolled } = await scrollAcross(body);
    t.diagnostic(`lost ${lost} beats; the page scrolled ${scrolled} px`);
    assert.ok(scrolled > 100, `the page scrolled ${scrolled} px`);
    assert.ok(Math.abs(lost) < 0.03, `the music lost ${lost} beats`);
  });

  test("its Nudge keys move the music an eighth of a beat; a tap and a double click leave the place", async () => {
    await deckAt(10);
    await page().locator('#ring [data-way="forth"] button').click();
    near(await deckBeat(), 10.125, 1e-6, "forth");
    await page().locator('#ring [data-way="back"] button').click();
    await page().locator('#ring [data-way="back"] button').click();
    near(await deckBeat(), 9.875, 1e-6, "back twice");
    const p = await point(0.5, 0.3);
    await page().mouse.click(p.x, p.y);
    await page().mouse.dblclick(p.x, p.y);
    near(await deckBeat(), 9.875, 1e-6, "tap and double click");
  });

  test("the wheel only with the focus; arrows move a beat", async () => {
    await blur();
    await deckAt(10);
    await wheelAt(await point(0.5, 0.5));
    near(await deckBeat(), 10, 1e-9, "wheel without focus:");
    await keys("#ring", "ArrowRight", "ArrowRight");
    near(await deckBeat(), 12, 1e-6, "two arrows:");
    await wheelAt(await point(0.5, 0.5));
    near(await deckBeat(), 13, 1e-6, "wheel with focus:");
    await blur();
    await page().mouse.move(5, 5);
  });

  test("while the music plays, a notch of the wheel moves it a beat on from where the music is now", async () => {
    const { moved, taken } = await notchWhilePlaying("#ring", await point(0.5, 0.5));
    assert.equal(taken, true);
    near(moved, 1, 0.006, "one notch up while playing (the input keeps the place to 0.01 beat):");
  });
});

// --- keys, the choice and the grid ----------------------------------------------------------------

describe("key", () => {
  const pressed = () => page().evaluate(() => document.getElementById("b-toggle").pressed);

  test("a toggle stays down after a click, Space or Enter; a momentary key sends its click and stays up", async () => {
    const before0 = await pressed();
    await page().locator("#b-toggle button").click();
    assert.equal(await pressed(), !before0);
    await page().keyboard.press("Space");
    assert.equal(await pressed(), before0);
    await page().keyboard.press("Enter");
    assert.equal(await pressed(), !before0);
    const clicks = await page().evaluate(() => {
      let n = 0;
      const key = document.getElementById("b-moment");
      key.addEventListener("click", () => (n += 1));
      key.button.click();
      key.button.click();
      return [n, key.button.getAttribute("aria-pressed")];
    });
    assert.deepEqual(clicks, [2, null]);
  });

  test("a finger's tap presses a toggle, and the next tap lets it up", async () => {
    const was = await pressed();
    const p = await centre("#b-toggle button");
    await hand.tap(p);
    assert.equal(await pressed(), !was, "the first tap");
    await pause(400);
    await hand.tap(p);
    assert.equal(await pressed(), was, "the second tap");
    await blur();
  });

  test("the wheel over keys, the choice and the grid stays the page's", async () => {
    for (const sel of ["#b-toggle", "#choice", "#pads", "#steps"]) {
      await page().locator(sel).scrollIntoViewIfNeeded();
      const r = await page().locator(sel).boundingBox();
      await wheelAt({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
      assert.equal(await wheelTaken(), false, sel);
    }
    await page().mouse.move(5, 5);
  });
});

describe("one of a few", () => {
  test("a click chooses; arrows move and choose, round the ends; Home and End; one tab stop", async () => {
    const state = () => page().evaluate(() => {
      const c = document.getElementById("choice");
      return [c.value, [...c.querySelectorAll(".dj-key")].filter((k) => k.tabIndex === 0).length];
    });
    await page().evaluate(() => {
      window.picks = 0;
      document.getElementById("choice").addEventListener("input", () => (window.picks += 1));
    });
    await page().locator("#choice .dj-key").nth(1).click();
    assert.deepEqual(await state(), ["sharp", 1]);
    await page().keyboard.press("ArrowRight");
    assert.deepEqual(await state(), ["cut", 1]);
    await page().keyboard.press("ArrowRight");
    assert.deepEqual(await state(), ["smooth", 1]);
    await page().keyboard.press("End");
    assert.deepEqual(await state(), ["cut", 1]);
    await page().keyboard.press("Home");
    assert.deepEqual(await state(), ["smooth", 1]);
    assert.equal(await page().evaluate(() => window.picks), 5);
    await hand.tap(await centre("#choice .dj-key", 2));
    assert.deepEqual(await state(), ["cut", 1], "a finger's tap");
    assert.equal(await page().evaluate(() => window.picks), 6);
    await blur();
  });
});

describe("grid", () => {
  const listen = (id) => page().evaluate((i) => {
    window.cells = [];
    const grid = document.getElementById(i);
    if (!grid.heard) grid.addEventListener("dj-cell", (e) => window.cells.push([e.detail.index, e.detail.on]));
    grid.heard = true;
  }, id);
  const pressed = (sel, i) => page().evaluate(([s, n]) => document.querySelectorAll(s)[n].getAttribute("aria-pressed"), [sel, i]);
  /** Enter held on the focused cell: the first press and two repeats, a frame or more apart. Returns aria-pressed while it was held. */
  const holdEnter = async (sel, i) => {
    for (let n = 0; n < 3; n += 1) {
      await page().keyboard.down("Enter");
      await pause(50);
    }
    const held = await pressed(sel, i);
    await page().keyboard.up("Enter");
    await pause(50);
    return held;
  };
  const cells = () => page().evaluate(() => window.cells);

  test("pads: a press is on until the lift; two fingers hold two pads; Space plays the focused pad; arrows move", async () => {
    await listen("pads");
    const p0 = await centre("#pads .dj-cell", 0);
    const p1 = await centre("#pads .dj-cell", 1);
    await page().mouse.move(p0.x, p0.y);
    await page().mouse.down();
    await page().mouse.up();
    await hand.send("touchStart", [{ ...p0, id: 1 }]);
    await hand.send("touchStart", [{ ...p0, id: 1 }, { ...p1, id: 2 }]);
    const both = await page().evaluate(() => [...document.querySelectorAll("#pads .dj-cell")].slice(0, 2).map((c) => c.getAttribute("aria-pressed")));
    await hand.send("touchEnd", [{ ...p1, id: 2 }]);
    await hand.send("touchEnd", []);
    assert.deepEqual(both, ["true", "true"]);
    await page().focus("#pads .dj-cell");
    await page().keyboard.down("Space");
    await page().keyboard.up("Space");
    await page().keyboard.press("ArrowRight");
    const focused = await page().evaluate(() => document.getElementById("pads").at(document.activeElement));
    assert.deepEqual(await cells(), [[0, true], [0, false], [0, true], [1, true], [1, false], [0, false], [0, true], [0, false]]);
    assert.equal(focused, 1);
    await blur();
  });

  test("pads: a held Enter plays the pad once, and it stays down until the key lifts", async () => {
    await listen("pads");
    await page().focus("#pads .dj-cell");
    assert.equal(await holdEnter("#pads .dj-cell", 0), "true", "the pad showed itself released while Enter was held");
    assert.equal(await pressed("#pads .dj-cell", 0), "false", "the pad stayed down after the key lifted");
    assert.deepEqual(await cells(), [[0, true], [0, false]]);
    await blur();
  });

  test("pads: a bare click (a screen reader, a switch) is a press and a lift a frame later, both marked bare; a pointer's are not", async () => {
    await page().evaluate(() => {
      window.bare = [];
      document.getElementById("pads").addEventListener("dj-cell", (e) => window.bare.push([e.detail.index, e.detail.on, e.detail.bare]));
    });
    await page().evaluate(() => document.querySelectorAll("#pads .dj-cell")[2].click());
    await pause(80);
    const p3 = await centre("#pads .dj-cell", 3);
    await page().mouse.move(p3.x, p3.y);
    await page().mouse.down();
    await page().mouse.up();
    await pause(30);
    assert.deepEqual(await page().evaluate(() => window.bare), [[2, true, true], [2, false, true], [3, true, false], [3, false, false]]);
    await blur();
  });

  test("steps: a click or Space toggles a step and it stays; arrows move by row and column", async () => {
    await listen("steps");
    const p2 = await centre("#steps .dj-cell", 2);
    await page().mouse.click(p2.x, p2.y);
    assert.equal(await pressed("#steps .dj-cell", 2), "true");
    await page().keyboard.press("Space");
    assert.equal(await pressed("#steps .dj-cell", 2), "false");
    await page().keyboard.press("ArrowDown");
    const focused = await page().evaluate(() => document.getElementById("steps").at(document.activeElement));
    assert.equal(focused, 6);
    assert.deepEqual(await cells(), [[2, true], [2, false]]);
    await blur();
  });

  test("steps: a finger's tap toggles a step and it stays; the next tap clears it", async () => {
    await listen("steps");
    const p = await centre("#steps .dj-cell", 3);
    await hand.tap(p);
    assert.equal(await pressed("#steps .dj-cell", 3), "true", "the first tap");
    await pause(400);
    await hand.tap(p);
    assert.equal(await pressed("#steps .dj-cell", 3), "false", "the second tap");
    assert.deepEqual(await cells(), [[3, true], [3, false]]);
    await blur();
  });

  test("steps: a held Enter flips the step once", async () => {
    await listen("steps");
    await page().focus("#steps .dj-cell");
    const was = await pressed("#steps .dj-cell", 0);
    const on = was !== "true";
    await holdEnter("#steps .dj-cell", 0);
    assert.equal(await pressed("#steps .dj-cell", 0), String(on));
    assert.deepEqual(await cells(), [[0, on]]);
    await page().keyboard.press("Space"); // back as it was
    await blur();
  });
});

test("a meter with sides has two columns, left and right, each as high as its own level", async () => {
  const m = await page().evaluate(async () => {
    const el = document.createElement("dj-meter");
    el.setAttribute("sides", "");
    el.style.cssText = "inline-size: 104px; block-size: 172px";
    document.body.append(el);
    const bands = { low: 0.6, mid: 0.3, high: 0.1 };
    for (let i = 0; i < 10; i += 1) {
      el.show(bands, 1 / 60, false, 0.5, [0.9, 0.25]);
      await new Promise((r) => requestAnimationFrame(r));
    }
    const c = el.querySelector("canvas");
    const ctx = c.getContext("2d");
    // between a third and two thirds up, the left column (at 0.9) is lit and the right one (at 0.25) is not
    const at = (fx, y) => [...ctx.getImageData(Math.round(c.width * fx), y, 1, 1).data].join();
    let differ = 0;
    for (let y = Math.round(c.height * 0.35); y < c.height * 0.6; y += 1) if (at(0.3, y) !== at(0.7, y)) differ += 1;
    const out = { names: [...el.querySelectorAll(".dj-meter-bands b")].map((n) => n.textContent).join(""), label: el.getAttribute("aria-label"), peaks: el.peak.map((p) => +p.toFixed(3)), differ };
    el.remove();
    return out;
  });
  assert.equal(m.names, "LR");
  assert.equal(m.label, "Level meter: left and right");
  assert.deepEqual(m.peaks, [0.9, 0.25], "each column's peak mark is its own level");
  assert.ok(m.differ > 0, "between a third and two thirds up, the left column is lit and the right is not");
});

test("no script errors while every control was worked", () => {
  assert.deepEqual(b.errors, []);
});
