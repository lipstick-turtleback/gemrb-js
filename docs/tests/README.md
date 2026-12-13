# Executable specification tests

Run from the repository root with the project's Node version and dependencies installed.

```sh
npm run test:docs
npm run test:docs:coverage
```

The first command runs this folder through the project memory guard. The regular unit, verbose and data suites discover these tests too. Stock BG2:EE is expected at `_blobs_/Baldur's Gate II Enhanced Edition/`. A missing chitin.key fails the default run. Mods and alternate releases may change fixture counts. To run just the portable cases, explicitly use `GRB_TEST_EE=0 npm run test:docs`. No original resources are copied into this folder.

The second command inventories the [mechanics tree](../engine/mechanics/index.md). Each page gets one primary label. A **test** has a matching chapter test file. An **example** has a checked JavaScript excerpt only. A **gap** has neither here. The inventory includes index and reference pages. It measures the presence of fixtures, not the percentage of behaviors verified. The engine's [existing tests](../../packages/engine/test/) are a separate source of evidence.

The profile checks also compare the local GemRB configuration files when `_blobs_/gemrb-master` is installed.

The [indexed reader](indexed-bg2ee.js) streams SPL, BCS, IDS and DLG records from game archives, ignoring loose overrides. The selector registration test also checks the cited GemRB source lines when that checkout is present.

## What to run and read

| Question                                              | Specification                                                                       | Executable check                                                                                                                                                                 |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which saving throw wins?                              | [Saving throws](../engine/mechanics/combat/saving-throws.md)                        | [Controlled outcomes](combat/saving-throws.test.js) and [BG2:EE spell records](combat/saving-throws.bg2ee.test.js)                                                               |
| Which profile switches differ?                        | [Feature matrix](../engine/mechanics/runtime/game-features.md)                      | [Tests](runtime/game-features.test.js)                                                                                                                                           |
| Which slots run during a cutscene?                    | [Script scheduling](../engine/mechanics/runtime/tick-loop.md)                       | [Tests](runtime/tick-loop.test.js)                                                                                                                                               |
| Which raw words feed a roll?                          | [Random draws](../engine/mechanics/runtime/random-draws.md)                         | [Tests](runtime/random-draws.test.js)                                                                                                                                            |
| When can an actor run or pin a map?                   | [Area activation](../engine/mechanics/world/area-activation.md)                     | [Tests](world/area-activation.test.js)                                                                                                                                           |
| Who receives a cutscene response?                     | [Cutscenes](../engine/mechanics/scripting/cutscenes.md)                             | [Synthetic routing and control](scripting/cutscenes.test.js) and [BG2:EE opening and waits](scripting/cutscenes.bg2ee.test.js)                                                   |
| Can the parser consume the bytes shown in the manual? | [BCS reader](../engine/mechanics/scripting/bcs-interpreter.md)                      | [Published BCS fixture](scripting/bcs-interpreter.test.js)                                                                                                                       |
| Who does a nested selector return?                    | [Object matching](../engine/mechanics/scripting/object-selectors.md)                | [Selection traces](scripting/object-selectors.test.js), [BG2:EE operands](scripting/object-selectors.bg2ee.test.js) and [registrations](scripting/registrations/objects.test.js) |
| Which companion speaks first?                         | [Banter](../engine/mechanics/scripting/banter.md)                                   | [Draw order and voice slots](scripting/banter.test.js) and [BG2:EE tables](scripting/banter.bg2ee.test.js)                                                                       |
| Which replies appear and in what order?               | [Dialogue](../engine/mechanics/scripting/dialog.md)                                 | [State and transition traces](scripting/dialog.test.js) and [stock BG2:EE census](scripting/dialog.bg2ee.test.js)                                                                |
| Which journal entries change when a quest ends?       | [Journal](../engine/mechanics/scripting/journal.md)                                 | [Binary, mutation, feedback and date tests](scripting/journal.test.js)                                                                                                           |
| Which orders survive cancellation?                    | [Action queue](../engine/mechanics/scripting/action-queue.md)                       | [Clear modes and protected entries](scripting/action-queue.test.js)                                                                                                              |
| Is the deadline inclusive?                            | [Timers](../engine/mechanics/scripting/script-timers.md)                            | [Clock and deadline matrix](scripting/script-timers.test.js)                                                                                                                     |
| Can an absent flag satisfy a comparison?              | [Variables](../engine/mechanics/scripting/variables.md)                             | [Addresses and latches](scripting/variables.test.js) and [exact integer reference](scripting/variables.words.test.js)                                                            |
| What bytes survive saving?                            | [Save records](../engine/mechanics/scripting/variables.md#crossing-a-save-boundary) | [GAM and ARE writer and reader](persistence/save-files.test.js)                                                                                                                  |
| Do the worked examples still execute?                 | [Specification index](../engine/mechanics/index.md)                                 | [Explicit chapter list](chapters.js) and [example checks](examples.test.js)                                                                                                      |

## Adding a case

Mirror `docs/engine/mechanics/<section>/<chapter>.md` as `docs/tests/<section>/<chapter>.test.js`. A focused second file can use a suffix such as `.bg2ee.test.js`. Link from the owning chapter. Keep source reasoning and alternative interpretations in Markdown. Pin initial state, input, action order, intermediate observations, expected output and prohibited side effects in the test. Prefer a literal vector or an independent calculation over copying the implementation. Keep authored rules traceable to their [proposal identifiers](../engine/mechanics/proposals.md).

For a self-contained JavaScript example, review the entire fence and add its chapter explicitly to chapters.js. The runner evaluates trusted repository code in separate contexts with a timeout. It treats console assertions as failures. A context is not a security sandbox. Never add untrusted code or game script text. Examples without embedded assertions need an explicit check in examples.test.js. A passing example shows that the published algorithm produces its stated outputs. To establish agreement with grb-js, exercise the engine independently, as the timer test does.

For an installed-data case, identify the edition, resource and expected structural facts. Keep loading separate from any synthetic selector, clock or actor substitutions. Explain limitations in the test and chapter. Record discrepancies in the [findings ledger](../engine/found-issues.md) rather than changing the expected game rule to fit a port quirk.
