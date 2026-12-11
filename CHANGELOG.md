# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `dj-grid`'s `dj-cell` event says `bare: true` for the press and the lift of a bare click (a screen reader, a switch or the voice press a pad and lift it a frame later), so a module whose pad works while held can latch it instead.
- `dj-meter sides`: a meter of two columns, the left and the right channel (a master's meters), each with its peak mark, lit as a band is in the colour of where the sound's bands sit on the ramp; `show(bands, seconds, hot, level, sides)` takes the two levels. Without them both columns show the bands' level.
- `SCALES.filter`: a filter's one control from -1 (low-pass) through the middle to 1 (high-pass), its marks on the control and its value said as the cutoff (`say.filter`). Patchdeck wrote it into `SCALES` itself until now.

### Changed

- `say.filter` says "Open" only in the very middle (0.5): a hair off it already filters (0.5025 is a high-pass at 21 Hz) and is said so. It said "Open" within 0.005 of the middle.

### Fixed

- A double click or a finger's double tap to the default first told the value under the first click, so a sound that follows the control jumped there, for as long as the gap between the two clicks, on its way to the default. A tap on the scale of a control that goes home on a double click now shows its place at once and tells it (its "input" event) only once a second click or tap can no longer come (350 ms); a double click tells only the default.
- On a short flat slider the numbers of its scale could run together (the gain scale's "−12" and "−6" overlapped by 0.3 px under Patchdeck's master level on a page 320 px wide). On a flat run, a named number closer than a fifth of the run to the one before it now shows only in fine mode, like the quiet ones: the gain scale shows −12, 0 and +3 there. Upright runs and knobs keep every named number.

## [0.1.0] - 2026-12-10

### Added

- The kit of the DJ setup mock-ups as a library with one entry point (`src/index.js`): tokens and four themes, the light formula, the controls, the module frame, the stage and cables.
- The round Place wheel is worked by a straight drag, sideways; a finger that moves up or down on it scrolls the page, and the music plays on. A mouse holds the music from its press; a finger holds it only once it moves sideways, from where the music is then.
- `useRigs` and a rig the app brings, instead of the mock-up's own rig inside the kit. A stage moved in the page keeps its rig playing; one taken off the page stops it, makes no new one while it is off (reading `stage.rig` or `stage.setup` there gives `null` or `undefined`, and setting `stage.setup` throws), and asks for a new one when it comes back.
- A gallery of every control, and tests in Node, Chromium, Firefox and WebKit.

### Fixed (against the mock-up's kit)

- A cable between a sideways port and an upright one could run through one of its own modules.
- A press on a slider's own cap moved the value.
- Ctrl (or Cmd) with the wheel, and a touchpad's pinch, moved a rested control and blocked the page's zoom.
- A control with the focus took the wheel while the page was being scrolled.
- While the music played, the wheel on a focused place slider or Place wheel moved the music back to where it was when the slider took the focus, plus one step.
- A held Enter on a pad played it again on every key repeat and showed it released while still held; on a step it flipped the step on every repeat.
- A drag lost the hand's first 10 px (a finger) or 4 px (a mouse): a control now follows the hand one to one from where it landed.
- A finger that scrolled the page across a flat slider or the place slider could move it a little before the browser took the scroll; on the place slider that moved the music back.
