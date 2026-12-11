// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// Keys: the key (momentary or a toggle), one of a few (a radio group of keys), and the one grid of
// toggles (pads and steps).

import { capture, esc, keyHTML } from "./dom.js";
import { lit } from "./light.js";

/** A key: momentary, or a toggle that stays down. Its lamp is a light pipe in the cap. */
export class DjButton extends HTMLElement {
  connectedCallback() {
    if (this.button) return;
    const a = (name) => this.getAttribute(name);
    const toggle = this.hasAttribute("toggle");
    this.innerHTML = keyHTML(a("arrow") ? '<i class="dj-arrow"></i>' : esc(a("label") ?? ""), {
      lamp: this.hasAttribute("lamp"), f: a("f"), attrs: `${toggle ? ' aria-pressed="false"' : ""}${a("aria") ? ` aria-label="${esc(a("aria"))}"` : ""}`,
    });
    this.button = this.firstElementChild;
    this.pipe = this.querySelector(".dj-pipe");
    this.text = a("aria") ?? a("label") ?? "";
    if (toggle) this.button.addEventListener("click", () => (this.pressed = !this.pressed));
  }

  get pressed() {
    return this.button.getAttribute("aria-pressed") === "true";
  }

  set pressed(on) {
    this.button.setAttribute("aria-pressed", !!on);
    this.lamp(on ? 1 : 0);
  }

  lamp(level) {
    if (this.pipe) lit(this.pipe, level);
  }
}

/** One of a few: a radio group of keys behind one tab stop. The key of the choice stays down, its lamp lit. */
export class DjChoice extends HTMLElement {
  #options = [];
  #at = -1;

  connectedCallback() {
    if (this.group) return;
    this.text = this.getAttribute("label") ?? "";
    this.innerHTML = `<span class="dj-label" aria-hidden="true">${esc(this.text)}</span><div class="dj-options" role="radiogroup" aria-label="${esc(this.text)}"></div>`;
    this.group = this.lastElementChild;
    const index = (e) => [...this.group.children].indexOf(e.target.closest(".dj-key"));
    this.group.addEventListener("click", (e) => this.#pick(index(e)));
    this.group.addEventListener("keydown", (e) => {
      const [i, n] = [index(e), this.#options.length];
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
      if (i < 0 || to === undefined) return;
      e.preventDefault();
      this.group.children[(to + n) % n].focus();
      this.#pick((to + n) % n);
    });
    const [given, value] = [this.getAttribute("options"), this.getAttribute("value")];
    if (given && !this.#options.length) this.#options = given.split("|").map((option) => option.split(":")).map(([v, label = v]) => ({ value: v, label }));
    if (value != null && this.#at < 0) this.#at = this.#options.findIndex((option) => String(option.value) === value);
    this.#render();
  }

  #render() {
    this.group.innerHTML = this.#options.map(({ label }) => keyHTML(esc(label), { lamp: true, attrs: ' role="radio" aria-checked="false"' })).join("");
    this.#show();
  }

  #show() {
    [...this.group.children].forEach((key, i) => {
      key.setAttribute("aria-checked", i === this.#at);
      key.tabIndex = i === Math.max(0, this.#at) ? 0 : -1;
      lit(key.querySelector(".dj-pipe"), i === this.#at ? 1 : 0);
    });
  }

  #pick(i) {
    if (i < 0 || i === this.#at) return;
    this.#at = i;
    this.#show();
    this.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /** [[value, label], ...]; a value keeps its type (a number stays a number). */
  set options(list) {
    this.#options = list.map(([value, label = value]) => ({ value, label }));
    if (this.group) this.#render();
  }

  get value() {
    return this.#options[this.#at]?.value;
  }

  /** Shows a choice; tells nobody. */
  set value(v) {
    this.#at = this.#options.findIndex((option) => String(option.value) === String(v));
    if (this.group) this.#show();
  }

  /** The words of the choice, for speech. */
  get chosen() {
    return this.#options[this.#at]?.label ?? "";
  }
}

/**
 * The one grid of toggles. Its cells are real buttons behind one tab stop; arrows move, Space or
 * Enter plays. A pad travels with the finger and rises as soon as it lifts: its light alone follows
 * the sound (light(i, level), from the module). Any number of fingers may each hold a pad. A step
 * stays down until it is pressed again.
 */
export class DjGrid extends HTMLElement {
  #held = new Map(); // who holds a cell down: a pointer's id, or "key" -> the cell
  #mine = new WeakSet(); // cells with a press of ours that a click will follow
  #cols = 0;
  list = [];

  connectedCallback() {
    if (this.ready) return;
    this.ready = true;
    this.steps = this.getAttribute("mode") === "steps";
    this.setAttribute("role", "group");
    this.setAttribute("aria-label", this.getAttribute("label") ?? "Pads");
    if (this.hasAttribute("columns")) this.style.setProperty("--cols", this.getAttribute("columns"));
    const cell = (e) => e.target.closest?.(".dj-cell");
    const drop = (by) => {
      this.#mine.delete(this.#held.get(by));
      this.#hold(by, null);
    };
    this.addEventListener("keydown", (e) => this.key(e, cell(e)));
    this.addEventListener("keyup", (e) => (e.key === " " || e.key === "Enter") && this.#hold("key", null));
    this.addEventListener("focusin", (e) => {
      for (const { button } of this.list) button.tabIndex = button === e.target ? 0 : -1; // one tab stop: the cell last used
    });
    this.addEventListener("focusout", () => drop("key"));
    this.addEventListener("pointerdown", (e) => {
      const button = cell(e);
      if (!button || e.button) return;
      capture(button, e);
      this.#hold(e.pointerId, button);
    });
    this.addEventListener("pointerup", (e) => this.#hold(e.pointerId, null)); // a lift lets go of its own cell only
    this.addEventListener("pointercancel", (e) => drop(e.pointerId));
    this.addEventListener("click", (e) => {
      const button = cell(e);
      if (!button) return;
      if (this.steps) return this.set(this.at(button), button.getAttribute("aria-pressed") !== "true", true);
      // A pad pressed by a screen reader, a switch or the voice arrives as a bare click: a press and a lift,
      // both marked bare, so that a module whose pad works while held can latch it instead.
      if (this.#mine.delete(button)) return;
      this.#let(button, true, true);
      requestAnimationFrame(() => this.#let(button, false, true));
    });
    // the number of columns is read when the grid changes its size, never in a frame
    new ResizeObserver(() => {
      this.#cols = 0;
      const column = this.col;
      this.col = undefined;
      if (column !== undefined) this.column = column;
    }).observe(this);
  }

  /** The cells: [{ name, note (small text under it), f (the hue of its light, 0 to 1; none for a state lamp), label (its spoken name, if not the name) }]. */
  set cells(cells) {
    this.innerHTML = cells.map(({ name, note = "", f }, i) => keyHTML(`<span>${esc(name)}</span><small>${esc(note)}</small>`, { cls: " dj-cell", lamp: true, f, attrs: ` tabindex="${i ? -1 : 0}" aria-pressed="false"` })).join("");
    this.list = [...this.children].map((button, i) => ({ button, pipe: button.querySelector(".dj-pipe"), small: button.querySelector("small"), name: cells[i].label ?? cells[i].name, on: false }));
    this.list.forEach((item, i) => this.#name(item, cells[i].note ?? ""));
  }

  #name(item, note) {
    item.button.setAttribute("aria-label", note ? `${item.name}, ${note}` : item.name);
  }

  at(node) {
    return this.list.findIndex((item) => item.button === node?.closest?.(".dj-cell"));
  }

  light(i, level) {
    if (this.list[i]) lit(this.list[i].pipe, level);
  }

  /** A step's state. */
  set(i, on, tell = false) {
    const item = this.list[i];
    if (!item) return;
    if (item.on !== !!on) item.button.setAttribute("aria-pressed", (item.on = !!on));
    if (tell) this.send(i, !!on);
  }

  /** Steps: shows the states the rig holds (true and false, one a cell). Once a frame; it writes only what changed. */
  show(states) {
    for (let i = 0; i < this.list.length; i += 1) if (this.list[i].on !== !!states[i]) this.set(i, states[i]);
  }

  /** The small text of a cell; it is spoken with the cell's name. */
  note(i, text) {
    const item = this.list[i];
    if (!item || item.small.textContent === text) return;
    item.small.textContent = text;
    this.#name(item, text);
  }

  /** Steps: the column the music is in; its cells are underlined. */
  set column(column) {
    if (column === this.col) return;
    this.col = column;
    const cols = this.columns;
    this.list.forEach(({ button }, i) => button.toggleAttribute("data-now", i % cols === column));
  }

  get columns() {
    return (this.#cols ||= getComputedStyle(this).gridTemplateColumns.split(" ").length);
  }

  send(index, on, held = 0, bare = false) {
    this.dispatchEvent(new CustomEvent("dj-cell", { bubbles: true, detail: { index, on, held, bare } }));
  }

  /** `by` (a pointer, or the keyboard) holds `button` down, or lets go of what it held. */
  #hold(by, button) {
    const was = this.#held.get(by);
    if (was === button) return;
    if (button) this.#held.set(by, button);
    else this.#held.delete(by);
    const held = [...this.#held.values()];
    if (was && !held.includes(was)) this.#let(was, false);
    if (!button || held.indexOf(button) !== held.lastIndexOf(button)) return; // another finger has it already
    if (!this.steps) this.#mine.add(button);
    this.#let(button, true);
  }

  #let(button, on, bare = false) {
    button.toggleAttribute("data-down", on);
    if (this.steps) return;
    button.setAttribute("aria-pressed", on);
    const now = performance.now();
    this.send(this.at(button), on, on ? 0 : Math.round(now - (button.since ?? now)), bare);
    button.since = now;
  }

  key(e, button) {
    if (e.key === " " || e.key === "Enter") {
      // A held Enter repeats, and a button clicks on every repeat: the first press holds the cell until the key lifts.
      if (!e.repeat) return button && this.#hold("key", button);
      if (e.key === "Enter") e.preventDefault();
      return;
    }
    const i = this.at(button);
    const cols = this.columns;
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: this.list.length - 1 }[e.key];
    if (i < 0 || to === undefined || !this.list[to]) return;
    e.preventDefault();
    this.list[to].button.focus();
  }
}
