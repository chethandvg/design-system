// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The person's choices, each one attribute (tokens.css reads them): the theme, the colour ramp,
// motion, knobs or sliders, and a screen worked with whole hands.

import { clock } from "./clock.js";

const root = document.documentElement;

/** "olive" | "putty" | "graphite" | "clay" | "" (follow the system: olive in the dark, putty in the light). */
export function setTheme(name) {
  if (name) root.dataset.djTheme = name;
  else delete root.dataset.djTheme;
}

/** "spectrum" | "blue-yellow" | "one-hue". */
export function setRamp(name) {
  root.dataset.djRamp = name || "spectrum";
}

// Whoever changes the theme, the ramp or the style of the root, by these helpers or not, the kit
// sends "dj-themechange" on the document, and everything drawn on a canvas follows.
const repaint = () => document.dispatchEvent(new Event("dj-themechange"));
new MutationObserver(repaint).observe(root, { attributes: true, attributeFilter: ["data-dj-theme", "data-dj-ramp", "style"] });
matchMedia("(prefers-color-scheme: light)").addEventListener("change", repaint); // with no theme chosen, the system chooses

const motion = (reduced) => (root.dataset.djMotion = reduced ? "reduced" : "full");
/** The Pause motion control: sets clock.reduced and data-dj-motion on the root. The system setting keeps its say. */
export function setMotion(reduced) {
  clock.reduced = reduced;
  motion(clock.reduced);
}
motion(clock.reduced);
matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => motion(e.matches || clock.calm));

/** Whether a dj-knob wears the slider skin: on every screen, unless the person chose knobs. */
export const sliders = (node) => node.closest("[data-dj-controls]")?.dataset.djControls !== "knobs";

/** "sliders" | "knobs" | "" (sliders): the skin of every dj-knob inside `scope` (the root by default; a desk passes itself). */
export function setControls(name, scope = root) {
  if (name) scope.dataset.djControls = name;
  else delete scope.dataset.djControls;
  for (const knob of scope.querySelectorAll("dj-knob")) knob.dress?.();
}

/** Marks a screen worked with whole hands (the long and the tall form of a desk): targets of 56 px, large read-outs. */
export function setTouch(on, scope = root) {
  scope.toggleAttribute("data-dj-touch", !!on);
}
