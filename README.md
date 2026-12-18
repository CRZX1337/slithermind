<div align="center">
  <img src="docs/assets/banner.svg" alt="SlitherMind AI — intent-driven slither.io userscript" width="100%">
  <br><br>

  [![Latest release](https://img.shields.io/github/v/release/CRZX1337/slithermind?style=flat-square&color=6d7bff)](https://github.com/CRZX1337/slithermind/releases/latest)
  [![License: MIT](https://img.shields.io/badge/license-MIT-2fbde0?style=flat-square)](LICENSE)
  [![Tampermonkey](https://img.shields.io/badge/Tampermonkey-userscript-00485B?style=flat-square&logo=tampermonkey&logoColor=white)](https://www.tampermonkey.net/)
  [![Auto-update](https://img.shields.io/badge/auto--update-enabled-3fe0c5?style=flat-square)](#automatic-updates)

  **A standalone, intent-driven AI userscript for slither.io.**  
  Clean HUD, committed attacks, hunter tracking, smart food routing, and one-click installation with automatic updates.
</div>

---

## Install in 30 seconds

1. Install **[Tampermonkey](https://www.tampermonkey.net/)** for Chrome, Edge, Firefox, Opera, or Safari.
2. Click the button below. Tampermonkey opens its install screen.
3. Click **Install**.
4. Open **[slither.io](https://slither.io/)** and press Play. The SlitherMind panel appears in the top-left corner.

<div align="center">

### [![Install SlitherMind AI with Tampermonkey](https://img.shields.io/badge/INSTALL%20WITH-TAMPERMONKEY-2fbde0?style=for-the-badge&logo=tampermonkey&logoColor=white)](https://raw.githubusercontent.com/CRZX1337/slithermind/main/slither-ai-bot.user.js)

[Landing page](https://crzx1337.github.io/slithermind/) · [Source code](https://github.com/CRZX1337/slithermind/blob/main/slither-ai-bot.user.js) · [Issues](https://github.com/CRZX1337/slithermind/issues)

</div>

The button links directly to the raw `.user.js` file:

```text
https://raw.githubusercontent.com/CRZX1337/slithermind/main/slither-ai-bot.user.js
```

> If the browser shows the script as plain text instead of opening Tampermonkey: open the Tampermonkey dashboard, go to **Utilities → Install from URL**, paste the URL above, and confirm the install.

## Automatic updates

SlitherMind ships with Tampermonkey update metadata in its userscript header:

```javascript
// @version      2.2.0
// @updateURL    https://raw.githubusercontent.com/CRZX1337/slithermind/main/slither-ai-bot.meta.js
// @downloadURL  https://raw.githubusercontent.com/CRZX1337/slithermind/main/slither-ai-bot.user.js
```

- Tampermonkey fetches the lightweight `slither-ai-bot.meta.js` from `@updateURL` and compares its `@version` with your installed version.
- When a newer version is published on `main`, Tampermonkey downloads the full script from `@downloadURL` and updates the installed copy.
- To check manually, open the Tampermonkey dashboard, open the SlitherMind settings, and choose **Check for updates**.
- To force a fresh install, click the install button again.

## Features

- **New decision core** — explicit intents with priority: escape, panic, coil, attack, feast, evade, feed.
- **Committed attack planner** — plans ring (`ENCIRCLE`), cut (`CUT`), intercept (`INTERCEPT`), and pressure flank (`STALK`) lines with target lock, timeout, cooldown, and clear abort reasons.
- **Aggressive Hunter playstyle** — the Hunter preset and high Aggression values attack from farther away, accept larger targets, boost into cuts, and hold a safe flank briefly before breaking off.
- **Hunter memory** — tracks snakes that turn toward your head so hazard scoring stays alert around aggressive players.
- **Hard safety filter** — every candidate heading is checked for predicted body clearance and head-on collisions before it can be chosen.
- **Smart food routes** — evaluates pellet clusters, remains piles, travel time, and rival reachability.
- **Presets and live tuning** — Safe, Balanced, Hunter, and Farmer presets plus eight fine-tuning sliders.
- **Compact HUD** — length, rank, kills, free space, enclosure, hunter count, food, tick time, current intent, target, and last abort reason. Click the title to fold.
- **Run analytics and export** — every saved run records the preset and tuning snapshot, death cause, attack starts and abort reasons, kills by mode, feast episodes, mode time, length gain by mode, boost use, stalls, and the last 100 ticks. `slitherMind.report()` summarizes the runs. The panel **Export** button or `slitherMind.exportStats()` downloads them as JSON; `slitherMind.importStats(json)` validates and restores a saved file.
- **Auto respawn and match stats** — saves recent runs in localStorage; inspect stats with `slitherMind.report()`.
- **Standalone and quiet** — no mod menu, no skins, no canvas overlay, no global hotkeys, no external requests, and `@grant none`.

## Presets

| Preset | Aggression | Margin | Attack range | Best for |
| --- | ---: | ---: | ---: | --- |
| **Safe** | 0.15 | 22 | 350 | Careful survival and short, low-risk cuts |
| **Balanced** | 0.40 | 14 | 650 | Default mix of growth, defense, and attacks |
| **Hunter** | 0.72 | 10 | 900 | Committed attacks, wide range, more risk |
| **Farmer** | 0.35 | 16 | 0 | Food routes and remains; never starts an attack |

Use the **Aggression** slider to tune behavior between cautious and highly aggressive. The panel marks the active preset as *Custom* when you change a value manually.

## Panel and console API

The panel sits in the top-left corner on slither.io. Before a match starts it shows WAITING/STANDBY; it becomes active when a match begins:

- **Presets** — Safe, Balanced, Hunter, Farmer
- **Fine tuning** — Aggression (`GREED`), Safety margin, Look ahead (s), Head predict (s), Enemy boost fear, Attack range, Food route pull, Remains priority
- **Toggles** — Bot on/off, Auto respawn
- **Actions** — Defaults, Report, Export, Clear stats
- **HUD note** — live intent, attack target ID, and last abort reason

Console helpers:

```javascript
slitherMind.report();                 // summary tables + death causes, mode shares, gain per mode, attack conversion
slitherMind.exportStats();            // JSON string with all saved runs
slitherMind.importStats(json);        // validate and replace saved runs; returns { games, best }
slitherMind.applyPreset('hunter');    // switch preset at runtime
slitherMind.state;                    // last decision: mode, strat, intent, targetId, abort, ...
slitherMind.game;                     // current match tuning data
slitherMind.setEnabled(false);        // pause steering and restore the page mouse handler
slitherMind.clearStats();             // remove saved match history
slitherMind.stop();                   // remove panel, styles, listeners, and globals
```

`window.slitherBot` is an alias for `window.slitherMind`.

Settings are stored in `localStorage` as `slitherMindCfg`. Match history is stored as `slitherMindStats` (legacy `slitherBotCfg` / `slitherBotStats` data is migrated on first load; the newest 40 runs are kept). Exported JSON files use `format: "slithermind-stats"` and can be loaded on another browser with `slitherMind.importStats(json)`. Imports use a strict schema: malformed entries and values are dropped, unknown counter keys and presets are ignored, and at most 40 runs are kept. Kills are attributed to `ATTACK` when they happen within 1.5 s of an attack lock; treat `killsByMode` as a tuning signal, not an exact score.

## How it works

SlitherMind is a single standalone userscript. Each tick it reads game state, forecasts nearby heads, samples safe headings, and chooses an intent:

1. **ESCAPE** — enclosed by bodies; drive through the widest long-range gap.
2. **PANIC** — no heading passes the hard safety filter; take the least risky option.
3. **COIL** — tight, shrinking space; curl while the turn stays open.
4. **ATTACK** — locked target with CUT, INTERCEPT, ENCIRCLE, or STALK; falls back to a safe flank hold at Hunter+ before aborting with a reason.
5. **FEAST** — remains pile with a clear, uncontested approach.
6. **EVADE** — protect the current course from heads, bodies, or closing gaps.
7. **FEED** — score safe headings for food, route value, map room, and turn cost.

Abort reasons exposed in `slitherMind.state.abort`: `target_lost`, `too_big`, `out_of_range`, `expired`, `too_long`, `no_cut`, `no_safe_line`, `disabled`.

## Validation and tests

The repository includes dependency-free validation and simulation scripts. A GitHub Actions workflow runs both on every push and pull request:

```bash
bun scripts/validate.js
bun scripts/sim-test.js
```

`validate.js` checks metadata, version sync, updater URLs, JavaScript syntax, install links, preset values, slider labels, local page links, and the social preview PNG.

`sim-test.js` loads the real userscript in a simulated browser and game world. It checks the core intents (FEED, FEAST, EVADE, ESCAPE, COIL, PANIC), selects CUT, INTERCEPT, ENCIRCLE, and STALK in the attack planner, verifies attack and feast telemetry, tests run reports plus JSON export/import validation, exercises the panel Export button, and checks auto respawn. It is still an offline simulation and not a guarantee of behavior in the live game; test in your browser after installing.

## Project layout

```text
.
├── slither-ai-bot.user.js      # installable userscript (built from main)
├── slither-ai-bot.meta.js      # lightweight Tampermonkey update check header
├── docs/index.html             # landing page with one-click install
├── docs/assets/banner.svg      # repository banner
├── docs/assets/og.png          # 1200×630 social preview
├── scripts/validate.js         # metadata, docs, link, asset and syntax checks
├── scripts/sim-test.js         # offline simulation and unit checks
├── .github/workflows/validate.yml
├── CHANGELOG.md
├── LICENSE
└── NOTICE.md
```

## Credits and provenance

SlitherMind started as a fork of [abd3lraouf/slither-bot](https://github.com/abd3lraouf/slither-bot) **v3.3** (commit `4062967`). The game-state reader, collision/path helpers, and food-route helpers are shared with that upstream; the decision core, attack planner, hunter memory, presets, HUD, panel, updater metadata, and release tooling were rewritten for SlitherMind.

The upstream repository had no `LICENSE` file and no explicit license statement in its README at the time of publication. Its shared helper code therefore remains the property of its original author, while SlitherMind's original code and documentation are MIT licensed. See [NOTICE.md](NOTICE.md) for the exact links, commit, and license notes.

SlitherMind is an independent project. It is not affiliated with slither.io, Tampermonkey, or the original Slither.io Bot authors. Use it responsibly and follow the game's terms of service and your local rules.

## License

SlitherMind's original code and documentation: [MIT](LICENSE) © 2026 CRZX1337. Shared upstream helper code is excluded from that grant and credited in [NOTICE.md](NOTICE.md).
