// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The one continuous control, a skin over a native <input type="range">, and its kinds: the knob
// (a short slider, or a knob where the person chose knobs), the fader, the slider for the place in
// the track, and the round Place wheel (the ring).

import { BANDS, BAND_NAMES, BEATS_PER_BAR, clamp, peakOf } from "./core.js";
import { clock } from "./clock.js";
import { CAP, capture, esc, keyHTML, uid } from "./dom.js";
import { epoch, lit, slot, surface, time, tone } from "./light.js";
import { sliders } from "./theme.js";
import { SCALES, placeOf } from "./units.js";

export const HOLD = 600; // a long press, in milliseconds
const DOUBLE = 350; // two taps of a finger this close together, in milliseconds, are a double tap
const REST = 350; // milliseconds the pointer rests on a control, with the page still, before the wheel is the control's
const NOTCH = 60; // pixels of wheel travel for one step (one notch of a mouse wheel is more, and counts as one step)
const KNOB_TRAVEL = 170; // pixels of a mouse's drag over a knob's whole range: up or to the right is more
const WHEEL_DAMP = 0.58; // how soon the weighted ring settles (1 would not swing at all)
const TAU = Math.PI * 2;

// A wheel that scrolls the page keeps scrolling it, also when a control comes under the pointer.
let roamed = -Infinity; // when the wheel last went to the page and not to a control
document.addEventListener("wheel", (e) => e.defaultPrevented || (roamed = e.timeStamp), { passive: true });

// On a flat run the numbers stand side by side: a named number closer than this (a part of the run)
// to the one before it is shown there only in fine mode, as a quiet one, so that no two run together.
const FLAT_GAP = 0.2;

/** The scale of a control as ticks at real values; `home` (0 to 1, or -1) is the default's place, marked. */
function ticks(scale, home) {
  const signed = scale.marks.some((value) => value < 0);
  let shown = -Infinity; // the place of the last named number a flat run shows
  const tick = (value, between) => {
    const p = placeOf(scale.of, value);
    const named = scale.named.includes(value);
    const tight = named && p - shown < FLAT_GAP;
    if (named && !tight) shown = p;
    const number = between || !Number.isFinite(value) ? "" : ` data-n="${value < 0 ? "−" : value > 0 && signed ? "+" : ""}${Math.abs(value)}"${named ? (tight ? " data-tight" : "") : " data-quiet"}`;
    return `<i style="--p:${p.toFixed(4)}"${between ? " data-between" : ""}${Math.abs(p - home) < 0.002 ? " data-d" : ""}${number}></i>`;
  };
  return `<span class="dj-ticks" aria-hidden="true">${scale.marks.map((v) => tick(v, false)).join("")}${scale.between.map((v) => tick(v, true)).join("")}</span>`;
}

/** A straight run: a slot (with lights in it, if any), a scale and a cap that slides. */
const runHTML = (scale, lights = "", more = "") => `<span class="dj-slot">${lights}</span>${scale}<span class="dj-slide">${CAP}${more}</span>`;
// The shape of a fader's run says how it lies: wider than high, it is flat.
const shape = new ResizeObserver((entries) => {
  for (const { target, contentRect: box } of entries) target.parentElement?.toggleAttribute("data-flat", box.width > box.height * 1.2);
});
/** Whether a press landed on the sliding cap itself: a tap there leaves the value where it is. */
const onCap = (target) => !!target.closest?.(".dj-slide");

/** A skin over a native range input. The input gives the role, the keys and the screen-reader gestures. */
export class DjRange extends HTMLElement {
  slow = true; // a slow drag is a fine drag
  heft = true; // the number gets heavier as the value rises
  homing = true; // a double click, a double tap, a long press or Delete goes back to the default
  hover = true; // the wheel works it once the pointer has rested on it (else only while it has the focus)

  connectedCallback() {
    if (this.input) return;
    const a = (name, fallback) => this.getAttribute(name) ?? fallback;
    const id = uid();
    this.scale = SCALES[a("scale")] ?? SCALES.plain;
    this.min = +a("min", 0);
    this.max = +a("max", 1);
    this.step = +a("step", (this.max - this.min) / 40);
    this.fine = +a("fine", this.step / 10);
    this.big = +a("big", this.step * 5);
    this.def = +a("default", (this.min + this.max) / 2);
    this.detent = this.hasAttribute("detent");
    this.format ??= this.scale.text;
    this.innerHTML = `<label class="dj-c-label" for="${id}">${esc(a("label", ""))}</label><div class="dj-c-body"><input class="dj-native" id="${id}" type="range" min="${this.min}" max="${this.max}" step="${this.fine}" value="${a("value", this.def)}"></div><span class="dj-c-value" aria-hidden="true"></span>`;
    [this.body, this.input, this.out] = [".dj-c-body", "input", ".dj-c-value"].map((s) => this.querySelector(s));
    this.dress();
    const { input } = this;
    // the whole element is the target: its cap, its scale, its name and its number
    this.addEventListener("pointerdown", (e) => this.down(e));
    this.addEventListener("pointermove", (e) => this.move(e));
    for (const type of ["pointerup", "pointercancel"]) this.addEventListener(type, (e) => this.up(e));
    this.addEventListener("dblclick", (e) => {
      if (!this.homing || !this.reach(e)) return;
      this.set(this.def, { snap: true });
      this.shut?.();
    });
    // The wheel nudges the control that has the focus, and the one the pointer has rested on while the page stood still.
    this.addEventListener("pointerenter", (e) => (this.over = e.timeStamp));
    this.addEventListener("pointerleave", () => (this.over = this.wheeled = undefined));
    this.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.metaKey) return; // the page's zoom (and a touchpad's pinch) stays the browser's
      if (e.timeStamp - roamed <= REST) return; // the page is being scrolled: it keeps the wheel, focus or not
      const rested = this.hover && e.timeStamp - (this.over ?? -Infinity) > REST;
      if (document.activeElement !== input && !rested) return;
      e.preventDefault();
      // Up is more. Shift turns some wheels sideways. A touchpad sends many small moves: they add up to steps.
      const way = -(e.deltaY || e.deltaX) * (e.deltaMode ? 33 : 1);
      this.wheeled = (this.wheeled ?? 0) + clamp(way / NOTCH, -1, 1); // not "turn": the ring has a method of that name
      const steps = Math.trunc(this.wheeled);
      this.wheeled -= steps;
      if (!steps) return;
      this.fresh(); // a step goes on from where the control is now
      this.set(this.value + steps * (e.shiftKey ? this.fine : this.step));
    }, { passive: false });
    input.addEventListener("input", (e) => {
      if (e.isTrusted) this.removeAttribute("data-snap");
      this.sync();
    });
    input.addEventListener("keydown", (e) => this.key(e));
    input.addEventListener("keyup", (e) => e.key === "Shift" && this.fineMode(false));
    // data-focus carries the focus ring: set while the input shows focus (a key press shows it too)
    input.addEventListener("focus", () => this.toggleAttribute("data-focus", input.matches(":focus-visible")));
    input.addEventListener("blur", () => {
      this.removeAttribute("data-focus");
      this.fineMode(false);
    });
    this.sync();
  }

  /** Puts the skin on: everything in the body but the native input. */
  dress() {
    for (const node of [...this.body.children]) if (node !== this.input) node.remove();
    this.input.insertAdjacentHTML("beforebegin", this.skin());
  }

  ticks() {
    return ticks(this.scale, this.detent ? this.norm(this.def) : -1);
  }

  norm(v) {
    return (v - this.min) / (this.max - this.min);
  }

  /** Brings the value up to date before a hand moves it. A control whose value moves by itself (the place in the track) reads it here. */
  fresh() {}

  get value() {
    return +this.input.value;
  }

  set value(v) {
    this.set(v);
  }

  /** Moves the control. `snap` lets the cap spring there; `quiet` tells nobody. */
  set(v, { quiet = false, snap = false } = {}) {
    const was = this.input.value;
    this.input.value = clamp(v, this.min, this.max);
    if (this.input.value === was) return;
    this.toggleAttribute("data-snap", snap);
    if (quiet) return this.sync();
    clearTimeout(this.telling); // a tap's value waiting to be told is told now, with this one
    this.input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /**
   * A tap on the scale: the control goes there. One that goes back to its default on a double click
   * shows the place at once but tells it (its "input") only once a second click or tap can no longer
   * come (DOUBLE), so a double click never lets the sound pass through the tapped value on its way to
   * the default.
   */
  tapTo(v) {
    if (!this.homing) return this.set(v, { snap: true });
    this.set(v, { snap: true, quiet: true });
    clearTimeout(this.telling);
    this.telling = setTimeout(() => this.input.dispatchEvent(new Event("input", { bubbles: true })), DOUBLE);
  }

  sync() {
    const v = this.value;
    const n = this.norm(v);
    const text = this.format(v, this.hasAttribute("data-fine"));
    this.style.setProperty("--v", n.toFixed(4));
    this.input.setAttribute("aria-valuetext", text);
    if (this.heft) this.out.style.fontWeight = 300 + Math.round(n * 25) * 20;
    if (text === this.text) return;
    this.out.textContent = this.text = text;
    if (this.bubble) this.bubble.textContent = text;
  }

  /** Fine mode is seen: the scale spreads and shows every number, the value gains a digit and is underlined. */
  fineMode(on) {
    if (on === this.hasAttribute("data-fine")) return;
    this.toggleAttribute("data-fine", on);
    this.sync();
  }

  key(e) {
    this.toggleAttribute("data-focus", true);
    if (e.key === "Shift") return this.fineMode(true);
    const way = { ArrowUp: 1, ArrowRight: 1, PageUp: 1, ArrowDown: -1, ArrowLeft: -1, PageDown: -1 }[e.key];
    if (way) {
      e.preventDefault();
      this.set(this.value + way * (e.key.startsWith("Page") ? this.big : e.shiftKey ? this.fine : this.step));
    } else if (this.homing && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault();
      this.set(this.def, { snap: !e.repeat });
    } else if (e.key === "Escape") this.shut?.();
  }

  /** The straight run a hand works: its box, how it lies, the length of its cap and of its travel. */
  geometry(run = this.body) {
    const box = run.getBoundingClientRect();
    const cap = run.querySelector(".dj-seat").getBoundingClientRect();
    const flat = box.width > box.height * 1.2;
    return { box, flat, cap: flat ? cap.width : cap.height, len: flat ? box.width - cap.width : box.height - cap.height };
  }

  /** Whether a press here is a hand on the control: anywhere on it, but not on a key that stands in it. */
  reach(e) {
    return !e.target.closest("button");
  }

  down(e) {
    if (e.button || this.grab || !this.reach(e)) return;
    e.preventDefault();
    capture(this.body, e);
    this.input.focus({ preventScroll: true });
    this.toggleAttribute("data-held", true);
    const touch = e.pointerType !== "mouse";
    const [x, y, t] = [e.clientX, e.clientY, e.timeStamp];
    // where the page may pan up and down under a finger (a run that lies flat, the place in the track), as the style sheet says
    const pans = touch && /pan-y|manipulation|auto/.test(getComputedStyle(this.body).touchAction);
    // a tap is told from a drag by how far the finger is from where it landed: a finger may shake more than a mouse
    this.grab = { id: e.pointerId, target: e.target, x, y, t, x0: x, y0: y, slop: touch ? 10 : 4, touch, pans, far: false, speed: 0.5, raw: this.value, geo: this.geometry() };
    clearTimeout(this.hold);
    // A long press goes back to the default, but only when it lets go, and never once it has moved: a hand may rest on a control.
    if (this.homing && touch) this.hold = setTimeout(() => this.grab && !this.grab.far && this.toggleAttribute("data-home", true), HOLD);
  }

  move(e) {
    const g = this.grab;
    if (!g || e.pointerId !== g.id) return;
    if (!g.far) {
      const [dx, dy] = [e.clientX - g.x0, e.clientY - g.y0];
      if (Math.hypot(dx, dy) < g.slop) return;
      // A finger that first moves more up or down than sideways where the page may pan is scrolling the page: let it go.
      if (g.pans && Math.abs(dy) >= Math.abs(dx)) return this.drop();
      g.far = true;
      this.removeAttribute("data-home");
      this.fresh(); // a value that moves by itself (the place in the track) goes on from where it is now
      g.raw = this.value;
      this.begin(e, g);
      // no return: the hand's travel counts from where it landed (begin may move that point), so the slop is not lost
    }
    const far = Math.hypot(e.clientX - g.x, e.clientY - g.y);
    const dt = clamp(e.timeStamp - g.t, 1, 100);
    g.speed += (far / dt - g.speed) * Math.min(1, dt / 140);
    const fine = e.shiftKey || (this.slow && g.speed < (this.hasAttribute("data-fine") ? 0.1 : 0.03));
    this.fineMode(fine);
    g.raw = clamp(g.raw + this.delta(e, g) * (fine ? 0.25 : 1), this.min, this.max);
    const held = this.detent && !fine && Math.abs(g.raw - this.def) < this.step * 0.7;
    const snap = held !== !!g.held;
    g.held = held;
    this.set(held ? this.def : g.raw, { snap });
    Object.assign(g, { x: e.clientX, y: e.clientY, t: e.timeStamp });
  }

  /** Nothing follows the hand any more: it lifted, the browser took it, or it is scrolling the page. */
  drop() {
    clearTimeout(this.hold);
    this.grab = null;
    this.removeAttribute("data-held");
    this.removeAttribute("data-home");
  }

  up(e) {
    const g = this.grab;
    if (!g || e.pointerId !== g.id) return;
    const home = this.hasAttribute("data-home");
    this.drop();
    if (e.type === "pointerup" && !g.far) {
      // a finger's second tap on the same spot goes back to the default, as a mouse's double click does
      const twice = this.homing && g.touch && e.timeStamp - this.tapped?.t < DOUBLE && Math.hypot(e.clientX - this.tapped.x, e.clientY - this.tapped.y) < 24;
      this.tapped = twice ? null : { t: e.timeStamp, x: e.clientX, y: e.clientY };
      if (home || twice) {
        this.set(this.def, { snap: true });
        if (twice) this.shut?.();
      } else this.tap(e, g);
    }
    this.end(g);
    this.fineMode(e.shiftKey && document.activeElement === this.input);
  }

  /** The hand has begun to move. */
  begin() {}

  /** The hand has let go. */
  end() {}

  /** A press that never moved: on the run, the control goes there (a tap on the cap itself leaves it where it is). */
  tap(e, g) {
    if (this.body.contains(g.target) && !onCap(g.target)) this.tapTo(this.place(e));
  }

  // Along the run, one to one with the hand, from where the hand is. Where there is no run to follow
  // (a mouse on a knob), up and to the right are both more.
  delta(e, g) {
    const [right, up] = [e.clientX - g.x, g.y - e.clientY];
    return ((g.geo.any ? right + up : g.geo.flat ? right : up) / g.geo.len) * (this.max - this.min);
  }

  place(e) {
    const { box, flat, cap, len } = this.geometry();
    const n = flat ? (e.clientX - box.left - cap / 2) / len : 1 - (e.clientY - box.top - cap / 2) / len;
    return this.min + clamp(n) * (this.max - this.min);
  }
}

/** A fader: upright, or flat where its run is wider than high. */
export class DjFader extends DjRange {
  dress() {
    this.body.classList.add("dj-run");
    super.dress();
    shape.observe(this.body);
  }

  skin() {
    return runHTML(this.ticks());
  }
}

const polar = (r, deg) => `${(50 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(50 - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;
const arc = (r, from, to) => `M${polar(r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${polar(r, to)}`;
const opened = new Set(); // the knobs whose track is open: a press anywhere else closes it
document.addEventListener("pointerdown", (e) => {
  for (const knob of opened) if (!knob.contains(e.target)) knob.shut();
}, true);

/**
 * A short slider, or a knob where the person chose knobs. As a knob it is never turned round: a
 * mouse drags it up or to the right for more; a finger that moves on it opens a straight track under
 * the finger, and a tap opens the same track and keeps it open, with a plus and a minus key and a
 * scale to tap.
 */
export class DjKnob extends DjRange {
  connectedCallback() {
    if (this.input) return;
    super.connectedCallback();
    this.addEventListener("focusout", (e) => this.contains(e.relatedTarget) || this.shut());
  }

  disconnectedCallback() {
    this.shut();
  }

  /** Chooses the skin (again, when the desk's choice changed) and puts it on. */
  dress() {
    const slider = sliders(this);
    if (slider === this.slider) return;
    this.slider = slider;
    this.shut();
    this.lights = null;
    this.body.classList.toggle("dj-run", slider);
    this.body.classList.toggle("dj-dial", !slider);
    this.toggleAttribute("data-flat", slider);
    super.dress();
  }

  // One light for one band, three for the whole sound: arcs of a collar round the knob, or parts of the slider's slot.
  skin() {
    const bands = this.getAttribute("bands");
    const set = bands === "all" ? BAND_NAMES : bands ? [bands] : [];
    const light1 = (band) => `class="dj-lit" data-band="${band}" style="--f:${BANDS[band].f.toFixed(3)}"`;
    if (this.slider) return runHTML(this.ticks(), set.map((band) => `<i ${light1(band)}></i>`).join(""));
    const arcs = set.length === 3 ? [[-135, -53], [-37, 37], [53, 135]] : [[-135, 135]];
    const halo = set.map((band, i) => `<path d="${arc(36.5, ...arcs[i])}"/><path ${light1(band)} d="${arc(36.5, ...arcs[i])}"/>`).join("");
    return `<svg class="dj-halo" viewBox="0 0 100 100" stroke-width="6.5" aria-hidden="true">${halo}</svg>${this.ticks()}${CAP}`;
  }

  /** Lights it from a `lit` reading ({ low, mid, high }), times how much light the stage holds. */
  glow(bands, gate = 1) {
    this.lights ??= [...this.body.querySelectorAll(".dj-lit")];
    for (const node of this.lights) lit(node, bands[node.dataset.band] * gate);
  }

  get open() {
    return !!this.track && !this.track.hidden;
  }

  // The straight run in use: the slider itself, the open track, or (a mouse on the knob) a drag with no track, up or to the right.
  geometry() {
    const run = this.slider ? this.body : this.open ? this.run : null;
    return run ? super.geometry(run) : { any: true, len: KNOB_TRAVEL };
  }

  place(e) {
    return this.slider || this.open ? super.place(e) : null;
  }

  begin(e, g) {
    if (!this.slider && g.touch && !this.open) {
      this.show(e.clientX, e.clientY, false);
      Object.assign(g, { x: e.clientX, y: e.clientY }); // the track opens with the value under the finger: it follows from here
    }
    g.geo = this.geometry();
  }

  end() {
    if (this.open && !this.track.hasAttribute("data-kept")) this.shut();
  }

  tap(e, g) {
    if (this.slider) return super.tap(e, g);
    if (!this.open) return this.show(e.clientX, e.clientY, true);
    if (this.run.contains(g.target)) {
      if (!onCap(g.target)) this.tapTo(this.place(e)); // on the track's scale: go there
    } else if (!this.track.contains(g.target)) this.shut(); // on the knob again: close it
  }

  /** Opens the track with the value under the point (x, y): upright if it fits above and below, else flat. */
  show(x, y, kept) {
    if (!this.track) {
      const label = esc(this.getAttribute("label") ?? "");
      const key = (step, sign) => keyHTML(sign, { attrs: ` data-step="${step}" tabindex="-1" aria-label="${label} ${step > 0 ? "up" : "down"}"` });
      this.insertAdjacentHTML("beforeend", `<span class="dj-track" hidden>${key(1, "+")}<span class="dj-run" aria-hidden="true">${runHTML(this.ticks(), "", '<b class="dj-bubble"></b>')}</span>${key(-1, "−")}</span>`);
      this.track = this.lastElementChild;
      [this.run, this.bubble] = [".dj-run", ".dj-bubble"].map((s) => this.track.querySelector(s));
      this.track.addEventListener("click", (e) => {
        const step = e.target.closest("[data-step]")?.dataset.step;
        if (!step) return;
        this.set(this.value + step * this.step);
        this.input.focus({ preventScroll: true });
      });
    }
    const { track } = this;
    track.hidden = false;
    track.toggleAttribute("data-kept", kept);
    this.toggleAttribute("data-open", true);
    opened.add(this);
    this.bubble.textContent = this.text;
    const host = this.getBoundingClientRect();
    const k = host.width / this.offsetWidth || 1; // a desk may be shown scaled down in a frame
    const frame = this.closest("[data-dj-bounds]")?.getBoundingClientRect();
    const edge = { left: Math.max(0, frame?.left ?? 0) + 6, top: Math.max(0, frame?.top ?? 0) + 6, right: Math.min(innerWidth, frame?.right ?? Infinity) - 6, bottom: Math.min(innerHeight, frame?.bottom ?? Infinity) - 6 };
    const n = this.norm(this.value);
    track.style.setProperty("--room", `${Math.round((edge.right - edge.left) / k)}px`); // a flat track is no longer than its bounds
    const lay = (flat) => {
      track.toggleAttribute("data-flat", flat);
      track.style.left = track.style.top = "0px";
      const box = track.getBoundingClientRect();
      const { box: run, cap, len } = super.geometry(this.run);
      const at = flat ? [run.left + cap / 2 + n * len, run.top + run.height / 2] : [run.left + run.width / 2, run.top + cap / 2 + (1 - n) * len];
      return { box, left: x - (at[0] - box.left), top: y - (at[1] - box.top) };
    };
    let to = lay(false);
    if (to.top < edge.top || to.top + to.box.height > edge.bottom) to = lay(true);
    const left = clamp(to.left, edge.left, Math.max(edge.left, edge.right - to.box.width));
    const top = clamp(to.top, edge.top, Math.max(edge.top, edge.bottom - to.box.height));
    track.style.left = `${((left - host.left) / k).toFixed(1)}px`;
    track.style.top = `${((top - host.top) / k).toFixed(1)}px`;
  }

  shut() {
    if (!this.open) return;
    this.track.hidden = true;
    this.removeAttribute("data-open");
    opened.delete(this);
  }
}

/**
 * The slider for the place in the track: arrows move a beat, Shift a quarter of one, Page four bars,
 * Home and End go to the ends. A dj-wave lays it over the whole track; dj-ring is the same slider as
 * a wheel. It seeks its deck itself.
 */
export class DjPlace extends DjRange {
  slow = false;
  heft = false;
  homing = false; // the start of the track is a long way to go by accident: only Home goes there
  hover = false; // a seek is heard: the wheel moves the place only while this slider has the focus

  connectedCallback() {
    if (this.input) return;
    super.connectedCallback();
    this.format = (v, fine) => {
      if (!this.deck) return "";
      const beat = v % BEATS_PER_BAR;
      return `Bar ${Math.floor(v / BEATS_PER_BAR) + 1}, beat ${(fine ? Math.floor(beat * 4) / 4 : Math.floor(beat)) + 1} of ${this.deck.track.bars} bars`;
    };
    // The slider is brought up to date when it is used (and before a step of the wheel), never while the music runs.
    for (const type of ["focusin", "keydown", "pointerdown"]) this.addEventListener(type, () => this.fresh(), true);
    this.input.addEventListener("input", () => this.seek());
  }

  fresh() {
    if (this.deck) this.set(this.deck.beat, { quiet: true });
  }

  skin() {
    return "";
  }

  set deck(deck) {
    this.music = deck;
    Object.assign(this, { max: deck.track.beats, step: 1, fine: 0.25, big: BEATS_PER_BAR * 4, def: 0 });
    Object.assign(this.input, { max: this.max, step: 0.01 });
    this.set(deck.beat, { quiet: true });
    this.sync();
  }

  get deck() {
    return this.music;
  }

  seek() {
    this.deck?.seek(clamp(this.value, 0, this.max - 0.01));
  }

  reach(e) {
    return this.body.contains(e.target);
  }

  geometry() {
    const box = this.body.getBoundingClientRect();
    return { box, flat: true, cap: 0, len: box.width };
  }
}

/**
 * The bar clock: a wheel that turns once a bar. Its slotted rim carries the bar's waveform (what has
 * passed the top is lit, what is to come is not); its finger dimple is beat one. It is the slider for
 * the place in the track. A hand works it with a straight drag sideways, to the right for later: the
 * top of the rim follows the hand, so the rim's length is one bar. Nobody turns it round. The wheel
 * has weight: it spins up, coasts past a stop and settles back.
 */
export class DjRing extends DjPlace {
  connectedCallback() {
    if (this.input) return;
    super.connectedCallback();
    const nudge = +(this.getAttribute("nudge") ?? 0.125);
    this.insertAdjacentHTML("beforeend", '<dj-button data-way="back" arrow="back" aria="Nudge back"></dj-button><dj-button data-way="forth" arrow="forth" aria="Nudge forward"></dj-button>');
    this.sf = surface(this.querySelector("canvas"));
    this.marks = [...this.querySelectorAll(".dj-beatmark")];
    [this.wheel, this.count] = [".dj-wheel", ".dj-hub"].map((s) => this.querySelector(s));
    this.addEventListener("click", (e) => {
      const way = e.target.closest("dj-button")?.dataset.way;
      if (!way) return;
      e.stopPropagation(); // the ring's own keys: the module around it does not hear of them
      this.deck?.seek(this.deck.beat + (way === "forth" ? nudge : -nudge));
    });
  }

  skin() {
    const four = (cls) => [0, 1, 2, 3].map((b) => `<i${cls} style="--b:${b}"></i>`).join("");
    return `${four(' class="dj-beatmark"')}<span class="dj-seat"><span class="dj-cap"><span class="dj-wheel"><canvas></canvas>${four("")}</span><b class="dj-hub">1</b></span></span>`;
  }

  // A straight drag, sideways: to the right is later. The rim's top follows the hand: one bar is the rim's length.
  delta(e, g) {
    return ((e.clientX - g.x) / (Math.PI * g.geo.box.width)) * BEATS_PER_BAR;
  }

  tap() {}

  turn(dt, gate, energy) {
    const { deck, grab } = this;
    if (!deck) return;
    // A hand on the wheel holds the music: a mouse from its press, a finger once it moves sideways (until then it may be
    // scrolling the page, and the music plays on; move() lets go of one that goes up or down).
    const held = !!grab && (grab.far || !grab.touch);
    if (held) this.seek();
    const still = clock.reduced;
    const goal = (deck.beat / BEATS_PER_BAR) * TAU;
    this.th ??= goal;
    this.om ??= 0;
    this.th += Math.round((goal - this.th) / TAU) * TAU; // after a jump in the track, the short way round
    if (held || still) {
      this.om = held && dt ? clamp((goal - this.th) / dt, -40, 40) : 0; // the hand has no lag; its last speed is kept
      this.th = goal;
    } else {
      // a weighted wheel on a spring to the truth: it lags a start, coasts past a stop and swings to a new place
      const speed = deck.playing ? (deck.bpm / 60 / BEATS_PER_BAR) * TAU : 0;
      const pull = 2.66 / time("--dj-slow"); // the spring, from the theme's own slow time
      for (let left = dt; left > 1e-5; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        this.om += (pull * pull * (goal - this.th) + 2 * WHEEL_DAMP * pull * (speed - this.om)) * h;
        this.th += this.om * h;
      }
    }
    const beat = Math.floor(deck.beat % BEATS_PER_BAR);
    if (beat !== this.beat) {
      this.beat = beat;
      this.marks.forEach((mark, i) => mark.toggleAttribute("data-on", i === beat));
      this.count.textContent = beat + 1;
    }
    // with less motion the dimple steps from beat mark to beat mark
    const rot = (still ? (beat / BEATS_PER_BAR) * TAU : ((this.th % TAU) + TAU) % TAU).toFixed(4);
    if (rot !== this.rot) this.wheel.style.transform = `rotate(${(this.rot = rot)}rad)`;

    // The rim is drawn on the wheel and turns with it; it is drawn again only when a slot passes the top.
    const { ctx, w } = this.sf;
    const n = 32;
    const bar = Math.floor(deck.beat / BEATS_PER_BAR);
    const phase = still ? beat / BEATS_PER_BAR : deck.beat / BEATS_PER_BAR - bar;
    const lightK = energy * gate;
    const key = `${bar}|${Math.ceil(phase * n)}|${lightK.toFixed(2)}|${epoch}`;
    if (!w || key === this.sf.key) return;
    this.sf.key = key;
    const t = deck.track;
    const R = w / 2;
    const r0 = R * 0.66;
    const reach = R * 0.28;
    const per = ((t.columns / t.beats) * BEATS_PER_BAR) / n; // columns of the track in one slot
    const pw = ((TAU * r0) / n) * 0.6;
    ctx.clearRect(0, 0, w, w);
    for (let j = 0; j < n; j += 1) {
      const p = j / n;
      const col = (bar * BEATS_PER_BAR * (t.columns / t.beats) + j * per) % t.columns;
      const [lo, mi, hi] = BAND_NAMES.map((band) => peakOf(t, band, col, col + per));
      ctx.save();
      ctx.translate(R, R);
      ctx.rotate(-p * TAU);
      ctx.globalAlpha = 1;
      ctx.fillStyle = tone("--dj-unlit"); // the slot the pipes lie in
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -r0 - reach, pw, reach, pw / 2);
      ctx.fill();
      slot(ctx, -pw / 2, -r0, pw, reach * 2, lo, mi, hi, false, p < phase ? 1 - 0.5 * (phase - p) : 0, lightK); // older light is fainter
      ctx.restore();
    }
  }
}
