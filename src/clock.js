// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 Chethan Dandebala Venkatarama
//
// The frame clock: one animation loop for the page. Sources (a rig, a deck: anything with
// step(seconds)) move first, then every listener is called, then every watched element that is on
// screen draws its frame.

const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
const sources = new Set();
const listeners = new Set();
let request = 0;
let last = 0;

/**
 * `seconds` since the page started playing. `reduced` is true when the person asked for less
 * motion, through the system setting or through the page's Pause motion control (`calm`).
 * `frozen` stops time itself.
 */
export const clock = {
  seconds: 0,
  frozen: false,
  system: reducedQuery.matches,
  calm: false,
  get reduced() {
    return this.system || this.calm;
  },
  set reduced(on) {
    this.calm = !!on; // the page's own switch; the system setting keeps its say
  },
};
reducedQuery.addEventListener("change", (event) => {
  clock.system = event.matches;
});

function frame(now) {
  request = requestAnimationFrame(frame);
  // A frame's time stamp can lie a little before the moment the loop was started: never a negative step.
  const seconds = clock.frozen ? 0 : Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  clock.seconds += seconds;
  for (const source of sources) source.step(seconds);
  for (const listener of listeners) listener(seconds, clock);
}

function run() {
  if (!request && sources.size + listeners.size) {
    last = performance.now();
    request = requestAnimationFrame(frame);
  }
}

/** Has the clock move a source (anything with `step(seconds)`, such as a rig) before every frame. */
export function drive(source) {
  sources.add(source);
  run();
  return source;
}

/** Stops the clock moving a source that `drive` was given. */
export function release(source) {
  sources.delete(source);
}

/** Calls `listener(seconds, clock)` once a frame, after every source has moved. Returns a function that stops the calls. */
export function onFrame(listener) {
  listeners.add(listener);
  run();
  return () => listeners.delete(listener);
}

// --- what is on screen draws once a frame -------------------------------------------------------

const live = new Set();
const watcher = new IntersectionObserver((entries) => {
  for (const entry of entries) entry.isIntersecting ? live.add(entry.target) : live.delete(entry.target);
}, { rootMargin: "120px" });

/** Calls el.frame(seconds) once a frame while el is on screen; always inside an ancestor with data-dj-draw="all". */
export const watch = (element) => (element.closest('[data-dj-draw="all"]') ? live.add(element) : watcher.observe(element));
export const unwatch = (element) => {
  watcher.unobserve(element);
  live.delete(element);
};

/** One frame of one element. One that throws leaves the loop and is marked; the rest of the desk plays on. */
export function frameOf(element, seconds) {
  try {
    element.frame(seconds);
  } catch (error) {
    unwatch(element);
    element.setAttribute("data-dj-broken", "");
    console.error(error);
  }
}

onFrame((seconds) => {
  for (const element of live) frameOf(element, seconds);
});
