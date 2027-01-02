# Historical engine documents

Older decisions, and audit reports whose findings are recent. Current work lives in
[port status](../port-status.md); the living decision log is [decisions.md](../decisions.md).

## Recent audits

- [The zones of IWD:EE, the game-specific code in the core, and the UI](audits/audit-iwdee-zones-generic-ui-2026-12-30.md)
- [IWD2 window resources and content](audits/audit-iwd2-window-content-2026-12-27.md)
- [IWD2 display and CHU review](audits/audit-iwd2-display-2026-12-27.md)

- [Baldur's Gate: Enhanced Edition, from Candlekeep through the Nashkel mines](audits/audit-bgee-campaign-2026-12-27.md)
- [How Baldur's Gate: Enhanced Edition plays](audits/audit-bgee-gameplay-2026-12-27.md)
- [The windows of Baldur's Gate: Enhanced Edition](audits/audit-bgee-windows-2026-12-27.md)
- [GemRB commits since 0.9.5](audits/audit-upstream-commits-2026-12-25.md)
- [Outline performance at 4K](audits/audit-outlines-2026-12-25.md)

## Cleared on 2026-12-23

The audit reports, the notes on the retired simulation and web host, and the first research draft were removed:
their findings are fixed or recorded in the [mechanics pages](../../../packages/engine-docs/mechanics/index.md) and in
[open findings](../found-issues.md). Git keeps them all. Browse the [last full version](https://github.com/lipstick-turtleback/gemrb-js/tree/eb7337ec3/docs/engine/archive),
or read one with `git show eb7337ec3:docs/engine/archive/audits/<name>.md`. A comment that names a file under
`audits/` means that version.

A new audit still starts as a file, `audits/audit-<topic>-<date>.md` (rule 20). Remove it once its findings are
fixed or have a row in [open findings](../found-issues.md).

## Cleared on 2026-12-25

The plans for booting the game and its opening, the roadmap and the procedure for finishing the port, the gap review and the format audit were
removed: their work is done or listed in [what is left](../remaining-parts-plan.md), which was cut from 3,000 lines to one page. The same
version in git has them all, under `docs/engine/plans/` and `docs/engine/archive/`.

## Decision logs

The living [decision log](../decisions.md) is append-only but is archived here
once it grows past ~500–700 lines: older entries are relocated verbatim into a
dated or round-ranged file, never edited (owner directive, round 864). Oldest
first:

- [Through round 373](decisions/through-round-373.md)
- [Rounds 374–573](decisions/rounds-374-573.md)
- [Rounds 574–823](decisions/rounds-574-823.md)
- [Rounds 824–893](decisions/rounds-824-893.md)
- [Rounds 894–937 and early core absorption](decisions/rounds-894-937-and-core-absorption.md)
- [2026-12-14, waves eighteen to thirty](decisions/2026-12-14-waves-eighteen-to-thirty.md)
- [Early boot](decisions/early-boot.md)
- [2026-11-17 to 2026-11-18](decisions/2026-11-17-to-18.md)
- [2026-11-19](decisions/2026-11-19.md)
- [2026-11-20, drawing and early parity sweeps](decisions/2026-11-20-drawing-and-parity.md)
- [2026-11-20, action and level parity](decisions/2026-11-20-action-and-level-parity.md)
- [2026-11-21, early parity](decisions/2026-11-21-early-parity.md)
- [2026-11-21, party, actors and GUI](decisions/2026-11-21-party-and-gui.md)
- [2026-11-21, inventory and actor rules](decisions/2026-11-21-inventory-and-actor-rules.md)
- [2026-11-21, action and effect rules](decisions/2026-11-21-action-and-effect-rules.md)
- [2026-11-21, save writing, authored GUI and boot](decisions/2026-11-21-save-gui-and-boot.md)
- [Rounds 1038–1100](decisions/rounds-1038-1100.md)
- [Rounds 1101–1124: export window, dialogue law, hotkeys, spellbook and options](decisions/rounds-1101-1124.md)
- [2026-11-22, authored GUIW panel, options windows and proficiency flow](decisions/2026-11-22-authored-guiw-and-windows.md)
- [2026-11-25 to 2026-11-27](decisions/2026-11-25-to-27.md)
- [2026-11-28 to 2026-11-29](decisions/2026-11-28-to-29.md)
- [2026-11-30 to 2026-12-03](decisions/2026-11-30-to-12-03.md)
- [2026-12-03 to 2026-12-06 (through r1748)](decisions/2026-12-03-to-2026-12-06.md)
- [2026-12-06, wave 14 and wave 15 (r1749–r1763)](decisions/2026-12-06-wave-14-to-15.md)
- [2026-12-06, rounds 1766–1809: depth census, Phase 1 slices, Phase 2 pin batches](decisions/2026-12-06-rounds-1766-1809.md)
- [Rounds 1810–1974: Phase 2 close, Actor/Interface audits, chargen windows](decisions/rounds-1810-1974.md)
- [Rounds 1975–2086: chargen frame through the engine-owned campaign exit](decisions/rounds-1975-2086.md)
- [Rounds 2087–2216: wave 19, the quality review, the doc-link gate, Setup\* HP laws](decisions/rounds-2087-2216.md)
- [Rounds 2217–2243: level-up facade, Setup\* refusals, CHU logic review passes](decisions/rounds-2217-2243.md) — restored from git after the r2237–r2244 overwrites
- [Rounds 2244–2273: core-> service seams, movement, world map, spell and combat arithmetic](decisions/rounds-2244-2273.md)
- [Rounds 2274–2299: IWD:EE and BG:EE profiles, boot order, area soaks](decisions/rounds-2274-2299.md)
- [Rounds 2300–2334: IWD:EE/IWD2 UI, dual-class and level-up, the SDL proxy, the specs merge](decisions/rounds-2300-2334.md)
- [2026-12-13: documentation navigation, resource lookup and the mechanics handover](decisions/2026-12-13.md) — the entries the living log opened with before the 2026-12-14 waves
- [2026-12-14, waves two to seventeen](decisions/2026-12-14-waves-two-to-seventeen.md) — the entries those sixteen doc-truthfulness waves wrote, moved out verbatim to keep the living log under its length budget
- [2026-12-15, waves thirty-one to thirty-eight](decisions/2026-12-15-waves-thirty-one-to-thirty-eight.md) — documentation and gate truthfulness waves, moved out on 2026-12-22
- [2026-12-14 to 2026-12-16](decisions/2026-12-14-to-2026-12-16.md) — PST:EE, the integer law, saves and shops, moved out on 2026-12-23
- [2026-12-16 to 2026-12-18](decisions/2026-12-16-to-2026-12-18.md) — combat, saves, the interface scripts and the first window checks, moved out on 2026-12-23
- [2026-12-18 to 2026-12-19](decisions/2026-12-18-to-2026-12-19.md) — rounds 72 to 99: scripts, the options window, the SDL renderer and allocation, moved out on 2026-12-26
- [2026-12-22 to 2026-12-23](decisions/2026-12-22-to-2026-12-23.md) — rounds 100 to 134: saves, cutscenes, touch, sharp text and shops, moved out on 2026-12-26
- [2026-12-27 to 2026-12-29](decisions/2026-12-27-to-2026-12-29.md) — IWD2's display and windows, the independent profiles, the first sessions in all three EE games, the 0.9.6 rebase and the shops, moved out on 2026-12-30
- [2026-12-24 to 2026-12-27](decisions/2026-12-24-to-2026-12-27.md) — the edge scroll, the demo's last fixes, the films, the area gate and the first CHU measure, moved out on 2026-12-31
- [2026-12-30](decisions/2026-12-30.md) — the slot-mask filter, mouse-wheel zoom, the release tags, game identity apart from shared window files, the zone gate, the clock, the chapter tables and the zone-script check, moved out on 2026-12-31
- [2026-12-30, the second half](decisions/2026-12-30-second-half.md) — the saves and load screens of IWD:EE, the load bar of BG2:EE and dimmed replies, moved out on 2027-01-01
- [2026-12-31](decisions/2026-12-31.md) — the window measure, the end of an IWD:EE game, the look pass, moved out on 2027-01-02
