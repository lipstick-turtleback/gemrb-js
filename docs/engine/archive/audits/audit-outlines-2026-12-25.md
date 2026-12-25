# Outline cost at 3840 × 2160, 2026-12-25

Before changes, at `15034c0da`. Local BG2:EE in Chromium with Metal, a 1920 × 1080 game frame at density 2,
default GSR and fine art, grain and auto-pause off. Timed the host's drawWorld through shader submission and counted
calls at createPictures, with a fresh profile per run. Each row covers two consecutive 5.5 second samples starting
1.4 seconds after the save opened. These are CPU timings, not GPU completion times. The fights advance in real time
so the runs can reach different animations.

| Scenario fight-21 (giants) | Frames | Mean draw ms, first / second | p95 ms, first / second | New creature outlines | Time making them | Evictions |
| -------------------------- | -----: | ---------------------------- | ---------------------- | --------------------: | ---------------: | --------: |
| Off                        |    652 | 1.59 / 1.07                  | 3.4 / 1.6              |                     0 |             0 ms |         0 |
| On, 3 million pixels       |    647 | 2.83 / 1.73                  | 7.1 / 3.8              |                   556 |         397.3 ms |       394 |
| On, 9 million pixels       |    658 | 2.70 / 1.40                  | 6.0 / 3.1              |                   517 |         347.1 ms |         0 |

The 3 million run spent 26 ms submitting 7,764 creature outline blits. Preparing the next two animation frames
accounted for 491 of the 556 builds. Even with no evictions the main thread spent about a third of a second
making new outlines. Tripling capacity costs up to 120 MB extra before graphics memory.
In tob-saradush, turning outlines on after 5.5 seconds gave 651 builds in 650 frames, 202.3 ms CPU,
2,161,788 pixels retained and zero evictions. The old FPS-only check missed the cost under the 60 fps cap.

| Candidate                                         | Evidence and disposition                                                                                                                                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Creature frames, including blur and mirror images | Actor.h:558–559, Actor.cpp:8325–8352 and six calls at 8777–8840. The host skips the shadow, and all other calls share one outline cache. Move the xBR and distance work off the drawing thread (OUTLINECPU-1). |
| Paperdoll, item and spell buttons                 | Button.cpp:149–183, 199–225. Two more caches, same synchronous builder. Eight new UI pictures took 8.5 ms in Saradush. Include both widths and redraw when ready.                                              |
| Tab glow and game polygons                        | glowPicture blurs the mask. GameControl and Map draw polygons. Neither calls outlinePicture. Leave unchanged.                                                                                                  |
| Fine art                                          | scale-worker.js already enlarges color frames. Its xBR alpha is for the color sprite and cannot replace a single line around joined parts. Keep the two workloads independent.                                 |

## After the change

A second pass on fight-21 used only the draw timers, with no tracking of individual sprites. Each run covered
11 seconds after the same startup delay. Timing ends at shader submission. GSR can cost GPU time beyond this
measurement. The sample is useful for comparisons on this machine, and cannot rank GPU costs on other machines.

| Settings                                     | Frames | Mean draw ms | p95 draw ms |   FPS |
| -------------------------------------------- | -----: | -----------: | ----------: | ----: |
| Original, lines and fine art on, GSR         |    656 |         2.12 |         5.2 | 59.67 |
| Original, lines off                          |    656 |         1.39 |         3.1 | 59.56 |
| Original, fine windows and creatures off     |    659 |         2.07 |         4.4 | 59.82 |
| Original, GSR off                            |    658 |         2.03 |         4.8 | 59.75 |
| Dedicated worker, lines and fine art on, GSR |    656 |         1.53 |         2.8 | 59.55 |

A separate instrumented run measured 42.1 ms of main-thread mask preparation, dispatch and sprite installation
for 583 requests in 11 seconds. The original spent 397.3 ms in tracing and mask preparation for 556 builds.
The worker version drew 7,685 of 7,812 requested creature lines immediately. Pending lines were absent on 127 draws
(1.6%). Including startup, 732 outline jobs finished, peak 30 outstanding, 48 disk hits and 684 compressed entries
taking 1,385,480 bytes. There were no worker errors.

The first 350 creature masks were replayed at both widths through a separate instance of the real worker.
All 157,546,600 bytes at the two densities matched the pre-change function. The guarded tests in
`apps/game/creature-edges.test.js` cover response order, reuse, saturation, failure, redraw and teardown.
