# Changelog

All notable changes to SlitherMind are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases use [Semantic Versioning](https://semver.org/).

## [2.2.0] - 2026-12-18

### Added

- Per-run analytics: preset and complete tuning snapshot, attack starts, abort reasons, kills by mode, feast episodes (including episodes still open at death), mode time, length gain by mode, boost time, stalls, and network outages.
- Richer `slitherMind.report()` summaries with death causes, abort counts, mode shares, length gain per minute, attack conversion, and per-preset / per-version tables.
- `slitherMind.exportStats()` JSON export, strict schema-checked `slitherMind.importStats(json)` restore with safe handling of unknown keys and legacy storage, and an **Export** button in the panel.
- Dependency-free offline simulation suite (`scripts/sim-test.js`) covering FEED, FEAST, EVADE, ESCAPE, COIL, PANIC, all four attack strategies, telemetry, analytics export/import, panel export, and auto respawn.
- CI workflow now runs the simulation suite after repository validation.

## [2.1.0] - 2026-12-18

### Added

- Independent intent-based decision core with ordered priorities: `ESCAPE`, `PANIC`, `COIL`, `ATTACK`, `FEAST`, `EVADE`, `FEED`.
- Attack planner with `CUT`, `INTERCEPT`, `ENCIRCLE`, and `STALK` options, target locking, skip lists, and clear abort reasons.
- Safe flank hold for Hunter and higher aggression, plus a short cooldown after an aborted attack.
- Hunter memory and hazard survey in the rebuilt threat model.
- HUD and `slitherMind.state` reporting for intent, attack target ID, and last abort reason.
- Tampermonkey updater metadata (`@updateURL` to a lightweight `slither-ai-bot.meta.js`, `@downloadURL` to the full `slither-ai-bot.user.js`) and public project documentation.
- 1200×630 PNG social preview, landing-page install fallback, and repository validation workflow.

### Changed

- Replaced the legacy `decide`, `findAttack`, `tryEncircle`, `killChance`, `gateBoost`, and `predictPath` functions.
- Renamed the `GREED` slider label to **Aggression** while keeping the storage key for compatibility.
- Tuned the Hunter preset for committed attacks and wider engagement range.
- Reworked presets, statistics, panel controls, and the `slitherMind` / `slitherBot` API.

### Fixed

- Abort reasons are shown immediately in state and HUD after an attack lock ends, including when a new lock starts in the same tick.
- Emergency preemption and target loss no longer hide the previous abort reason.
- Removed an unused configuration constant from the safety settings.
