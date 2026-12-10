# Design system

**The shared interface kit: tokens, themes, the light formula, controls, the module frame, the stage and cables, as plain web components.**

[![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)

Part of **[Frequencies of Life](https://chethandvg.github.io/frequencies-of-life/)**, open code for the rhythms of life in which every claim says how it is known: proved, verified, tested, referenced or assumed.

The kit behind the project's interfaces, first the modular DJ setup: design tokens and four themes, one light formula (colour is frequency, strength is level), the controls (a continuous control over a native range input, keys, a choice, a grid of toggles, meters, read-outs, waveforms), the frame every module stands in, and a stage that lays three-strand cables between modules. Plain ES modules and custom elements in the light DOM: no framework and no build step, so it works inside any page.

## Claims and evidence

<!-- claims-table:start -->
| Claim | Level | Statement | Evidence |
|---|---|---|---|
| `ds:CABLE-SQUARE` | T | layCable lays a cable that leaves each port straight out, runs only in horizontal and vertical runs, and never passes through the inside of either of its own two modules, on 15,000 random pairs of modules at least 30 px apart with ports on any edge. | [`test/unit.test.js`](test/unit.test.js) |
| `ds:LIGHT-FORMULA-AGREES` | T | The light formula of the style sheet (.dj-lit) and the one canvas drawing uses (light) give the same sRGB colour within 2 of 255 per channel, for four frequency places and three levels, in the four themes and the three ramps, in Chromium, Firefox and WebKit. | [`test/pages.test.js`](test/pages.test.js), [`test/unit.test.js`](test/unit.test.js) |
| `ds:THEME-CONTRAST` | T | In each of the four themes and three ramps, text roles hold at least 4.5 : 1 against the body, the well and a cap, and scale marks, an unlit pipe, the danger light, the focus ring's two tones and a full light at eleven frequency places hold at least 3 : 1 against the well (scale marks also against the body), measured as WCAG contrast of the colours Chromium computes. | [`test/pages.test.js`](test/pages.test.js) |
| `ds:EVERY-HAND` | T | Every kind of control (the knob as a slider and as a knob, the upright and the flat fader, the place slider, the Place wheel, the key, the choice and both grids) answers the mouse, a finger, the wheel and the keys as the brief says, in Chromium with made input (the place slider and the Place wheel also while the music plays; a held Enter or Space plays a pad once and flips a step once); a page that is being scrolled keeps the wheel, and Ctrl with the wheel stays the browser's zoom. A 40 px drag of a mouse or a finger moves a straight run within 0.005 (of a range of 1) of the exact one-to-one travel, and the Place wheel within 0.006 beat of it, counted from where the hand landed. A finger that moves 160 px up across a flat run, the place slider or the Place wheel scrolls the page: the flat run keeps its value, and while the music plays it loses under 0.03 beat to the place slider or the Place wheel. | [`test/controls.test.js`](test/controls.test.js) |
| `ds:GAIN-TOP` | T | A gain control at 0.5 leaves the sound as it is and at 1 adds exactly 3 dB (within 1e-12 dB). | [`test/unit.test.js`](test/unit.test.js) |
<!-- claims-table:end -->

Levels: **P** machine-checked proof (Lean 4) · **V** verified numerics · **T** tested · **R** referenced (DOI or PMID) · **M** model assumption.

## Use

Not on npm yet. From a clone:

```html
<link rel="stylesheet" href="design-system/src/tokens.css">
<link rel="stylesheet" href="design-system/src/kit.css">
<script type="module">
  import { DjModule, useRigs, drive, say } from "./design-system/src/index.js";
  // useRigs((stage) => drive(new MyRig(...)));   the app brings its rig; the kit asks only what src/index.js lists
</script>
<dj-knob label="Gain" scale="gain" detent></dj-knob>
```

The comment at the top of [`src/index.js`](src/index.js) is the whole API. `src/core.js`, `src/units.js` and `src/route.js` need no page and also run in Node.

```bash
npm install          # Playwright, for the tests only
npm test             # Node unit tests, every control in Chromium, then the pages in Chromium, Firefox and WebKit
npm run serve        # http://localhost:8821/gallery/  (every control, in the theme you choose)
npm run shots        # pictures of the gallery in _shots/
```

`DJ_MOCKUP=<folder of the DJ setup mock-up>` also serves that folder at `/mockup/` as it is and at `/on-library/` with this library in place of its kit; `npm test` then checks that the mock-up's deck page runs on the library.

## How it is verified

- **Unit tests (Node):** the helpers, the units and scales, and a property test of the cable's way on 15,000 random desks.
- **Interaction tests (Chromium, made input):** every kind of control, worked by a mouse, a finger (through the DevTools protocol), the wheel and the keys; the place slider and the Place wheel also while the music plays (a finger that moves up across them scrolls the page and the music plays on), and the pads and steps with a held key.
- **Page tests (Chromium, Firefox, WebKit):** no script errors; no sideways scroll at 320, 390 and 1280 px wide and on a long (3440 by 1080) and a tall (1080 by 1920) screen; cables meet their ports; no text under 11 px; no target under 44 px (56 px on a touch desk); a keyboard walk in which every stop shows its focus ring; the two light formulas agree; a stage moved in the page keeps its rig playing, and one taken off the page stops it and makes no new one while it is off.
- **Page tests (Chromium only):** contrast in every theme and ramp; the system's less-motion setting is followed.
- **Not tested:** real phones, touch displays, touchpads, screen readers, forced colours. CI: the shared workflows have no JavaScript job yet, so the tests run locally.

## Cite

If you use this work, please cite it. GitHub's **Cite this repository** button gives APA and BibTeX from [CITATION.cff](CITATION.cff).

## Licence

Code: Apache-2.0 ([LICENSE](LICENSE)). Copyright notices are in [NOTICE](NOTICE).
