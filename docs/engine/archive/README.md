# Historical engine documents

These snapshots preserve the context and evidence behind earlier porting
rounds. Current work lives in [port status](../port-status.md); the living
decision log is [decisions.md](../decisions.md).

## Specification history

- [BG2:EE research draft and assessment](bg2ee/README.md) including the original candidate vectors
- [Verification history](../found-issues-archive.md) and [open findings](../found-issues.md)

### Review bundles

Each summary sits beside its folder of supporting reports.

- [audit-universal-engine-2026-12-14](audits/audit-universal-engine-2026-12-14.md) · [supporting reports](audits/audit-universal-engine-2026-12-14/)
- [audit-code-review-wave15-2026-12-06](audits/audit-code-review-wave15-2026-12-06.md) · [supporting reports](audits/audit-code-review-wave15-2026-12-06/)
- [audit-parity-2026-12-05](audits/audit-parity-2026-12-05.md) · [supporting reports](audits/audit-parity-2026-12-05/)
- [audit-parity-wave14-2026-12-05](audits/audit-parity-wave14-2026-12-05.md) · [supporting reports](audits/audit-parity-wave14-2026-12-05/)
- [audit-parity-wave16-2026-12-06](audits/audit-parity-wave16-2026-12-06.md) · [supporting reports](audits/audit-parity-wave16-2026-12-06/)
- [audit-parity-wave17-2026-12-08](audits/audit-parity-wave17-2026-12-08.md) · [supporting reports](audits/audit-parity-wave17-2026-12-08/)
- [audit-parity-wave18-2026-12-08](audits/audit-parity-wave18-2026-12-08.md) · [supporting reports](audits/audit-parity-wave18-2026-12-08/)
- [audit-parity-wave19-2026-12-08](audits/audit-parity-wave19-2026-12-08.md) · [supporting reports](audits/audit-parity-wave19-2026-12-08/)
- [audit-review-2026-12-08](audits/audit-review-2026-12-08.md) · [supporting reports](audits/audit-review-2026-12-08/)

## Plans and audits

- [Early implementation plan](implementation-plan.md)
- [Full-port roadmap: waves and the per-file loop](full-port-roadmap.md) — superseded as the active priority by the [boot plan](../plans/boot-plan.md) (owner pivot, 2026-11-16); kept for the completeness contract
- [Finish the port one dependency slice at a time](remaining-port-plan.md) — the per-round slice procedure the [remaining-parts plan](../remaining-parts-plan.md) still cites
- [Early web UI logic and hints](archive-web-ui-hints.md) (round 936; the Preact host was retired in round 913)
- [Core → engine absorption audit](core-absorption-audit.md) (2026-11-17 status snapshot)
- [Constant-table correctness audit](correctness-audit.md) (2026-11-12, round 230)
- [Test memory report](test-memory-report.md) — superseded by r1623; these peak-RSS figures predate the GUIDict/inflate/BIFC fixes
- [Desktop gameplay gap review](gameplay-gap-review.md)
- [Format and fixture coverage audit](format-coverage.md)
- [BG2 renderer migration to PixiJS v8](pixi-renderer-plan.md) (2026-11-28; the separate drivers were retired in r2324)
- [Earlier gameplay coverage table](mechanics-coverage.md)
- [Original demo-route and subsystem audit](audits/feature-audit.md)
- [Pending CHU and performance parity review](audits/audit-pending-gemrb-parity-2026-12-02.md) (2026-12-02; the gameplay differences left open beside the CHU census and the memory follow-up)
- [Ability-roll audit](audits/audit-ability-rolls-2026-12-12.md) (2026-12-12; the two synchronous freezes `GUICG4.js` inherited)
- [Thieving host seam in the retired sim](thieving-sim-host-seam.md)
- [Modal states in the retired sim](modal-states-sim-port.md) (rounds 279–290)
- [Avatar resolution in the retired web host](avatar-web-host-integration.md) (2026-11-08)
- [Door art in the retired web host](doors-web-host-art.md) (round 73)
- [Click interaction in the retired sim](interaction-sim-menus.md) (to round 74)
- [Item handling in the retired sim and web host](item-sim-and-host-views.md) (to round 77)
- [Stat modifiers: sim-era deviation list and RefreshEffects port notes](stat-modifiers-sim-notes.md) (rounds 16–303, retired `@grb/sim`)
- [BCS script execution: retired-sim port remarks](bcs-interpreter-sim-remarks.md) (BCS §8–21, retired `@grb/sim`)
- [Condition states: retired-sim port notes](conditions-sim-port.md) (rounds 239–269, retired `@grb/sim`)
- [Spell:Cast (op 146): retired-sim action-queue bridge](spell-cast-opcode-sim-bridge.md) (rounds 256–257, retired `@grb/sim`)
- [Spell-level absorption: retired-sim notes](spell-protection-sim-notes.md) (rounds 244–245, retired `@grb/sim`)
- [Ground containers: retired-sim notes](containers-sim-notes.md) (retired `@grb/sim`)
- [Spellbook casting window, option B design record](casting-window-option-b.md) (rounds 260–261, retired `@grb/sim`)

### Audits outside the date-naming convention

Fourteen reports in [audits/](audits) sit outside the `audit-<topic>-<date>.md` convention and keep
their original names; thirteen are listed here, with the date in the row, and the fourteenth —
[the original demo-route and subsystem audit](audits/feature-audit.md) — keeps its name under
[Plans and audits](#plans-and-audits). The eight wave reports are one series: wave 4 opens it, and
waves 1–3 are summarised in the [archive](../found-issues-archive.md).

- [BG2 new-game setup audit](audits/bg2-new-game-audit.md) (2026-11-17)
- [GemRB's own test suite: coverage and its limits](audits/gemrb-test-suite-audit.md) (2026-12-08, r2175)
- [Area load and draw referee, GemRB.js vs GemRB](audits/map-load-referee.md) (2026-11-18, §A/§E refreshed r1717)
- [r1625 audio parity re-audit](audits/audit-r1625-audio-report.md) (2026-12-01; fixed in r1626)
- [`svc.*` census: GUI scripts call names the facade does not define](audits/audit-svc-names-r2066.md) (r2066)
- [Wave-4 audit: game-logic truthfulness sweep](audits/audit-wave4-report.md) (2026-11-30)
- [Wave-5 audit: CRE, save-load, world map, audio and missing-parts sweeps](audits/audit-wave5-report.md) (2026-11-30)
- [Wave-6 audit: stores, GUIOPT and Start menus, GUIMG, fonts, core-2, GameScript sample](audits/audit-wave6-report.md) (2026-11-30)
- [Wave-7 audit: full-engine code quality and parity sanity](audits/audit-wave7-report.md) (2026-11-30)
- [Wave-8 audit: CHU UI logic, sanity and missed functionality](audits/audit-wave8-report.md) (2026-11-30)
- [Wave-9 audit: full-coverage gameplay parity and code quality](audits/audit-wave9-report.md) (2026-12-01)
- [Wave-10 audit: line-by-line code quality and 1:1 port parity](audits/audit-wave10-report.md) (2026-12-01/02)
- [Wave-11 audit: six-verifier whole-project parity and quality](audits/audit-wave11-report.md) (2026-12-02/03)

## Audit reports

Rule 20 says the report is a file before any fix lands; by convention that file is
`audits/audit-<topic>-<date>.md`, and new reports are written there directly. The date suffix is
the part [the index gate](../../../scripts/check-archive-index.mjs) keys on: a flat
`audits/*-YYYY-MM-DD.md` is listed by convention and needs no row here, while a report whose name
starts with `audit-` and carries no date is **not** covered and needs one — which is what the
[section above](#audits-outside-the-date-naming-convention) is for. Reports are evidence for the
rounds that fixed them; the maintained rules are in the
[mechanics pages](../mechanics/index.md) (rule 25).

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
