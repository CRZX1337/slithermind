# Credits and provenance

SlitherMind started as a fork of the community **slither-bot v3.3** userscript. This file records the direct upstream source and the license status of the shared code.

## Direct upstream

- **Project:** slither-bot v3.3
- **Author:** abd3lraouf
- **Repository:** https://github.com/abd3lraouf/slither-bot
- **Version file:** https://github.com/abd3lraouf/slither-bot/blob/main/versions/slither_bot_v3.3.js
- **Commit:** `406296785a10398d8783eb74e2c2d598a729d72b` (2026-12-14)

At the time of this notice, the upstream repository had no `LICENSE` file and no explicit license statement in its README. No license is asserted here over the shared helper code: it remains the property of its original author. The MIT license in this repository's [LICENSE](LICENSE) applies only to original SlitherMind code and documentation. If you are the upstream author and would like attribution or licensing adjusted, please open an issue in this repository.

## Shared parts

The following helper areas remain based on slither-bot v3.3:

- game-state reading
- collision and path-grid helpers
- food-route helpers

## Rewritten for SlitherMind

- intent-based decision core
- attack planner with target locks, flank holds, cooldowns, and abort reasons
- hunter memory and threat survey
- preset playstyles and fine-tuning panel
- HUD, statistics, console API, updater metadata, and release tooling

## Wider slither.io bot ecosystem

For context, the broader community includes earlier projects such as:

- **Ermiya Eskandary & Théophile Cailliau** and contributors — [ermiyaeskandary/Slither.io-bot](https://github.com/ermiyaeskandary/Slither.io-bot) (MPL-2.0)
- **Jesse Miller, Alexey Korepanov, Ermiya Eskandary, Théophile Cailliau** and contributors — [j-c-m/Slither.io-bot](https://github.com/j-c-m/Slither.io-bot) (MIT)
- **nkalupahana** — [nkalupahana/slither.io-bot](https://github.com/nkalupahana/slither.io-bot) (GPL-3.0)

These projects are credited as part of the slither.io bot lineage; they are not claimed as direct sources of SlitherMind files. Their code remains under their original licenses; see the linked repositories for the full license texts.

## Trademarks

slither.io, Tampermonkey, and all other product names are trademarks of their respective owners. This project is independent and is not affiliated with or endorsed by any of them.
