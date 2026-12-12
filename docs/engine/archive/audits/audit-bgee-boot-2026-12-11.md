# BG:EE profile and area boot audit — 2026-12-11

Data: `_blobs_/Baldur's Gate Enhanced Edition` (`engine.lua` `engine_mode = 0`,
`lang/en_US/dialog.tlk` with 34,000 entries, `dlc/sod-dlc.zip` not extracted).
Served with the `grb-dev-bgee` launch entry (port 8096); each area opened at
`http://localhost:8096/?game=/game&debug=1&area=<AREA>`.

## Profile (r2276)

GemRB defines `bgee` itself, so unlike IWD:EE (r2275) nothing is composed. The
port vendors upstream's `unhardcoded/bgee` (183 files) and `override/bgee`
(`wildmag.2da`) and maps `engine_mode = 0` to `bgee`. The page title reads
"GemRB running Baldur's Gate 1 EE", the bg2 GUI scripts run with their EE
branches (`IsBG2EE`'s `bgee` case is upstream's own), and the BG:EE CHU UI draws
without art or layout errors.

## Areas

| Area   | Actors / doors / containers / regions | Notes                                                         |
| ------ | ------------------------------------- | ------------------------------------------------------------- |
| AR2600 | 45 actors (Candlekeep)                | clean                                                         |
| AR0700 | 90 / 12 / 13 / 32                     | Baldur's Gate centre; clean                                   |
| AR4800 | 29 / 9 / 7 / 62                       | Nashkel; clean                                                |
| AR2301 | 17 / 0 / 2 / 3                        | Friendly Arm Inn; area script creates Dorn → finding 1        |
| AR1900 | 20 / 0 / 29 / 7                       | bandit camp; `RNDTRE02/03` treasure resolves cleanly          |
| AR0602 | 2 / 0 / 0 / 1                         | no `AR0602.BCS` (data-true); finding 2's strrefs show at boot |

The remaining lines on every boot are already accepted in `known-issues.md`:
the console window's `ScrollView` template line, `SaveGameIterator`'s missing
`save` directory (debug boots), the space-padded `2DA` signatures, `followpath`,
and the two override actions.

## Findings

1. **`Nonexistent random item (bad table entry) detected: ` (empty name).**
   AR2301's script runs `CreateCreature("DORN")`. `DORN.CRE` stores an all-zero
   resref in item 0 (`["", "CHAN04", "SW2HD1"]`, probed from the raw CRE).
   `Interface::ReadItem` → `ResolveRandomItem` (`Interface.cpp:3424–3427`) logs
   exactly this for an empty resref, and `CREImporter.cpp:1128–1133` then drops
   the slot. The port matches (`GameData.resolveRandomItem`, `readItem`), so this is
   upstream-identical data noise. → `known-issues.md`.
2. **`missing text strref 70306` (and 52260, 46529, 64298, 55651, 54404).**
   Upstream's `unhardcoded/bgee/strings.2da` points 28 of its 172 refs past the
   base TLK's 34,000 entries. Those strings come with Siege of Dragonspear: the
   install ships SoD as `dlc/sod-dlc.zip` (`mod.key`, its own `data/`,
   `override/` and an 8.7 MB `lang/en_US/dialog.tlk`), and GemRB has no code that
   mounts a DLC zip. → BGE-1 (P3, open).
