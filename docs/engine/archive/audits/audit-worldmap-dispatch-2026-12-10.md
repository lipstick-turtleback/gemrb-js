# World-map travel dispatch review · 2026-12-10

`GUIMACommon.py:34–57` issues movement before enqueuing the journey's
`AdvanceTime` action. The JS platform seam additionally waits for area
preparation and suppresses journey time when dispatch fails.

| ID    | Port location                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                  |
| ----- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WMP-7 | `plugins/GUIScript/GUIScript.js` CreateMovement, `core/Map.js` moveToNewArea | A current source map can remain active until the next game update, even after its party has already moved. A second request can resume in that interval, find no eligible actors and still return success. GUIMA then queues a second travel-time action and reports another journey. The port should return whether the roster dispatch in `Map.cpp:332–354` actually issued a command. |
| WMP-8 | `plugins/GUIScript/GUIScript.js` CreateMovement                              | The async seam compares the original source map on the original game after preparation. If the facade has switched games, that comparison can still succeed, which lets a stale click issue commands against the old game. Also, a synchronous preparation exception occurs outside the existing rejection handler.                                                                      |

Verified against the oracle: whole-party travel records the nearest world-map
entry and requests its autosave before issuing movement commands
(`Map.cpp:265–282,332–354`). GUIMA closes the picker before dispatch, selects
the entrance (falling back to FROMMAP), and advances 300 seconds per route
hour (`GUIMACommon.py:12–57`). The new return value reports dispatch through
the existing JS continuation. Upstream's synchronous binding returns None
(`GUIScript.cpp:2773–2789`).

An empty roster must refuse before updating WorldMapArea or autosaving.
Otherwise a stale request to a different destination can move the route
origin or overwrite the autosave even though the journey was refused.

## Combined data gate

CDG-4 surfaced in the combined game-data run. The native
`save-pipeline-real.test.js` worker hit the 1,280 MiB RSS limit at 1,307 MiB
after repeated classic and Enhanced Edition boots. The test log recorded
752 MiB after the world-map test and 1,149 MiB after the campaign round trip.
The worker also ran two timed-inventory round trips and two more classic
save cases. Give the campaign, timed-inventory editions, and independent
classic checks separate test workers. Keep the scenarios and both memory
limits intact.
