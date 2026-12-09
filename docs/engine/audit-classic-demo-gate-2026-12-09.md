# Classic demo gate review · 2026-12-09

`npm run test:data` reported two assertion failures and one worker exit.

| ID    | Evidence                                                            | Finding                                                                                                                                                                                                                                                                                                                       |
| ----- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CDG-1 | `are-write-real.test.js`, “AR0601 cached”                           | The test looks under the old literal `cache/` prefix. The writer uses the configured `CachePath` (`Interface.cpp:3758–3767`, default `./Cache2` in `InterfaceConfig.h:48`).                                                                                                                                                   |
| CDG-2 | `gui-inventory.test.js`, merchant total stays at the one-item price | The test manually fires the amount text field's custom action as a confirm. Upstream binds confirmation to Done, control 2 (`GUISTORE.py:1329–1334,1361–1364`, `TextEdit.cpp:52–56`). The faithful engine behavior was restored in W18-S6-07.                                                                                 |
| CDG-3 | `save-filesystem.test.js`, worker exited 137 at 1418 MiB            | The classic save/reload case passed alone at 1136 MiB per the test probe. The combined run admits both editions' multi-boot cases into one worker and crosses the 1280 MiB in-process ceiling after the classic case. Isolate the editions in their own test files so the classic worker's allocations are reclaimed on exit. |

Both assertion failures reproduced in a guarded run of only the affected cases.
