# Threads and structure: what is worth doing

Measured on 2027-01-02 with a CPU profile of the real page in Chromium, BG2:EE, ten seconds right after a save opens, one run each.
An Apple computer; a slower one takes longer in the same proportions. `npm run probe -- parts <scenario>` measures it again.

| Step                              | State |
| --------------------------------- | ----- |
| a check for speed                 | done  |
| finding ways on a thread          | done  |
| reading and unpacking on a thread | done  |
| `bootEngine` by subject           | begun |
| the action bar by subject         | done  |
| one object for a running game     | begun |

## Where the time goes

This was measured before the steps above.

| A frame at 60 a second has 16.7 ms | Trademeet, 98 creatures | Saradush, a siege |
| ---------------------------------- | ----------------------- | ----------------- |
| before SVCSETTLE-1 was fixed       | 24.2 ms                 | 19.5 ms           |
| now, everything                    | 6.7 ms                  | 8.8 ms            |
| scripts and actions                | 1.2 ms                  | 1.4 ms            |
| reading and unpacking files        | 1.1 ms                  | 0.9 ms            |
| finding ways, the party walking    | 0.2 ms                  | 0.0 ms            |
| frames over 20 ms in ten seconds   | 82 before, 4 now        | 72 before, 10 now |

The average frame has room to spare. What a player still notices are single long pauses in the first seconds, of 60 to 180 ms:

- **reading and unpacking**: 98 ms and 88 ms of fighters' movements read ahead (half of it `inflate`), 31 ms for one item file, 22 ms for
  one sound;
- **one long way**: 60 ms for a single order to walk;
- **garbage collection**: up to 84 ms after loading, which comes from the same unpacking;
- the browser itself, up to 120 ms, in the first frames.

## Threads, by what they give

1. **Reading and unpacking ahead: yes, first.** `willNeed` already brings bytes in the background, but the page still unpacks them, and a read
   on the page passes through text, a character a byte (`blob-sync.js`). Done without a worker of our own: the browser
   reads and unpacks in the background, and the engine finds the bytes ready. It keeps its synchronous reads: what has not come is read as before (AGENTS.md rule 11).
2. **Finding ways: yes, small.** GemRB does it on threads, and the port has all of it: `PathFinderScheduler`, `PathFinderWorker`, and the
   worker for the web with its tests. The page starts two of them now. Who needs a way in the same tick
   still gets it at once (`Map.findPath`).
3. **The whole engine in one worker: later, if at all.** Reads would be truly synchronous there, and the page would never hang. But sound,
   films, input and the finer pictures all meet the engine on the page today. It is a rebuild of the host, and a long frame stays long.
4. **Rules, scripts, drawing: no.** About 1 ms for the scripts, and each expects the others' answers at once. Copying the state to
   another thread would cost more than it saves.

Already on threads: enlarging pictures, finding shadows, mixing sound.

## Structure, by what it gives

1. **A check for speed.** SVCSETTLE-1 slowed every game for five days while all 12,000 tests passed. `tests/integration/engine-speed.test.js` now
   runs two crowded places with every `npm test` and compares a tick with a piece of work that never changes: 4.6 of it in Trademeet, 72 with
   the old defect, 15 allowed.
2. **Take `bootEngine` apart.** It is one function of 6,834 lines with 231 names of its own, and `boot.js` was changed in 153 commits in three
   weeks, more than any other file. Begun: 23 modules in `engine/src/boot/`, each with one function that gets what it
   needs by name. `bootEngine` has 5,008 lines left; the largest blocks are the object it returns, the `Game`, the view of the area and the script engine.
3. **One object for a running game.** About 500 variables at the top of modules and 141 functions that set such things stand in for GemRB's
   globals. That is why a page can hold one game only, and why tests have to reset things. Begun with the largest group: the 58 members of GemRB's
   `Interface` are one object now (`newMembers` of `core/Interface.js`), and a new boot gets a new one. 444 variables are left, most of them the state
   of one window script each, as in GemRB's Python; they stay. What else was kept from one game for the next is forgotten now (NEXTGAME-1).
   `check-structure.mjs` lets neither them nor the longest functions grow.
4. **The action bar.** Done: `bindActionsWindow` had 1,893 lines and has 762. Weapons, spells, items, songs and shapes, modal feats, the rows to
   choose from and the looks of a button are modules in `GUIScripts/actions/`.

Not worth it: splitting `Actor.js` (12,302 lines). It is long because upstream's `Actor.cpp` is, and the same order makes the two
comparable (AGENTS.md rule 1).
