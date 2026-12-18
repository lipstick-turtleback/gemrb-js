# Regression prevention review, 2026-12-18

The seven days ending 2026-12-18 09:03:33 +0200 cover 377 commits on
`truthfulness-sweep` from `4124ac13` through `b6933474`. The file list shows
367 commits touching `docs/` and 265 touching `*.test.js` (overlapping sets).
This review screened commit subjects and paths, then sampled fixes and their
evidence for gaps in the porting checklist. It makes no new parity claims.

| Evidence                                                                 | What a passing check could miss                                                                                                                | Review question                                                                                     |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `72f3418b` and `1c207825` (config), `b6933474` (skills)                  | The fallback refreshed state, but the installed writer bypassed it. A raw stat agreed with the script binding until a profile applied a bonus. | Which caller selects the implementation, and what input distinguishes the routes?                   |
| `53bca40e` (party), `1c207825` (store), `61f21f60` (travel)              | A failed load could erase the party. A failed store lookup could retain a stale store. An early return could skip required writes.             | Which effects must already have happened at each exit, and what can the next caller observe?        |
| `d7e8b764` (repaint), `c3adb349` (restored effects), `ce42eb14` (hotkey) | One frame or one load looked plausible while repeated work accumulated pixels, effects or handlers.                                            | What must remain stable, and what may legitimately change on each pass?                             |
| `9abcc49e`, `c0366da2` and `b6933474` (dates and portrait layout)        | A sibling expression used different syntax or lived in another game script.                                                                    | Can the upstream callers account for every consumer independently of a search for the old spelling? |

The existing procedure already requires two-way sweeps and boundary tests.
The missing step is choosing a case where the old and intended behaviors
produce different observations. Use the existing sweep notes and regression
tests to capture that evidence.
