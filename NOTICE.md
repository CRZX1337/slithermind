# Credits and provenance

SlitherMind started as a fork of the community **slither-bot v3.3** slither.io userscript.

## Shared parts

The following helper areas remain based on the slither-bot v3.3 lineage:

- game-state reading
- collision and path-grid helpers
- food-route helpers

The following parts were rewritten for SlitherMind:

- intent-based decision core
- attack planner with target locks, flank holds, cooldowns, and abort reasons
- hunter memory and threat survey
- preset playstyles and fine-tuning panel
- HUD, statistics, console API, updater metadata, and release tooling

## Slither.io Bot lineage

The original Slither.io Bot ecosystem includes work by:

- **Ermiya Eskandary & Théophile Cailliau** and contributors — [ermiyaeskandary/Slither.io-bot](https://github.com/ermiyaeskandary/Slither.io-bot) (MPL-2.0)
- **Jesse Miller, Alexey Korepanov, Ermiya Eskandary, Théophile Cailliau** and contributors — [j-c-m/Slither.io-bot](https://github.com/j-c-m/Slither.io-bot) (MIT)
- **nkalupahana** — [nkalupahana/slither.io-bot](https://github.com/nkalupahana/slither.io-bot) (GPL-3.0)

These projects and their contributors are credited for the shared helper code and the foundation of the userscript concept. Their code remains under its original license; see the linked repositories for the full license texts and copyright notices.

SlitherMind's own code and documentation are released under the [MIT License](LICENSE).

## Trademarks

slither.io, Tampermonkey, and all other product names are trademarks of their respective owners. This project is independent and is not affiliated with or endorsed by any of them.
