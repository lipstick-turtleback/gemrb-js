# Archived web UI — logic & hints for the active host

> **Status:** reference / hint mine (round 936). The old Preact host (`apps/web` +
> `e2e`) was archived to `_archive_/web-ui` in round 913 (owner
> directive), and the whole `_archive_/` tree was deleted after commit `26dbfabf`
> (recover any file with `git show 26dbfabf:<path>`). The active host is `apps/game`. This file extracts what the archive
> still teaches us — chiefly about **animation pacing, the stance/cycle law, and
> script coverage** — and turns the first-area-load `unverified, mechanically
translated` warnings into a verification worklist.
>
> **Rule (owner, round 936):** the archive is a _hint source_, not a code source.
> **Do not override ported engine code with archive code.** Where the archive
> reveals how something was expected to work, reuse the **already-ported engine
> implementation** (or port the missing law faithfully with a `File.cpp:NNNN`
> cite + unit test). The archive helpers were view-side (AGENTS.md rule 5: sim is
> model, host is view) — they decided nothing about the engine.

## What is in the archive

| File                 | Lines | What it teaches                                                                                                                                                                                                                                                                                   |
| -------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sprites.js`         | 462   | The **animation clock** (literal `Animation::NextFrame` port) + the **stance/cycle law** (block table, orientation fold, once/loop, palette). Most is already re-ported into `apps/game/sprites.js`.                                                                                              |
| `sprites.test.js`    | 420   | Pins for the stance/cycle law — a model for pinning the active host's sprite helpers.                                                                                                                                                                                                             |
| `anim-harness.js`    | 255   | View-side dev tool: draws every body-BAM **block × orientation** sheet for a creature list, so the stance/cycle law can be checked visually. Confirms block roles + `bodyLayout`/`foldOrientation` indexing.                                                                                      |
| `scripts-harness.js` | 281   | Decodes every compiled BCS an area references (area script, ARE actor overrides, CRE slots) and resolves each trigger/action id through TRIGGER.ids/ACTION.ids, **highlighting unported ids**. The method for answering "what does the demo scripting use, and what is not ported yet?" per area. |
| `dlg-harness.js`     | 347   | Dialog tree explorer (DLG states/transitions) — reference for the interim dialog panel.                                                                                                                                                                                                           |
| `creature-info.js`   | 278   | Creature stat sheet rendering — reference for a future stats window.                                                                                                                                                                                                                              |
| `main.js`            | 5339  | The old full host (window manager, panels). Reference for the real-GUI milestone, not for mechanics.                                                                                                                                                                                              |
| `ui/`                | —     | Preact window chrome (store/shell/geometry/slots) — reference for draggable/resizable windows later.                                                                                                                                                                                              |

## Hint 1 — animation pacing is already ported; the host should use it

The archive `sprites.js:102–157` is a literal port of **`Animation::NextFrame`
(`core/Animation.cpp:78–121`)**:

- `ANI_DEFAULT_FRAMERATE = 15` (`Animation.h:19`); per-frame `delta = floor(1000/fps)`
  (`Animation.cpp:88`, integer ms).
- **Random start frame** in the ctor (`Animation.cpp:19`, `frameIdx = RAND(0,count-1)`)
  so a crowd of identical creatures does not blink in lockstep.
- **Catch-up skip** on slow renderers: `inc = floor((now-starttime)/delta)`, then
  re-baseline `starttime = now` (`Animation.cpp:106–110`).
- **Once** clamps to `count-1` and sets `endReached` (`Animation.cpp:112–114`);
  **loop** wraps modulo (`Animation.cpp:115–117`).
- **Frozen** (`gameAnimation && core->IsFreezed()`) holds the frame, `time = lastTime`
  (`Animation.cpp:86–88`); pause-gap adjustment on resume (`Animation.cpp:93–99`).

**The engine already ports this** as the `Animation` class
([`packages/engine/src/core/Animation.js`](../../../packages/engine/src/core/Animation.js))
— `NextFrame`, `getCurrentFrameIndex`, `fps`, random start, catch-up, once/loop,
`playReversed`, `GetSyncedNextFrame`. Verified against `Animation.cpp:78–121`.

**Consequence for `apps/game`:** the host currently advances BAM cycles with an
_interim_ fixed `ANIM_FRAME_MS = 100` (~10 fps, no random start, no freeze). The
faithful path is to drive the engine's animation clock — `Actor.AdvanceAnimations`
(`Actor.cpp:8402–8473`) over `CharAnimations`/`Animation` — through
`Map.UpdateDrawingState`, instead of the host-side timer. That is the render-fidelity
milestone; the archive confirms the _law_ the engine already implements. Do **not**
copy the archive's `createAnimation/advanceAnimation` over the engine class — reuse
the engine class.

## Hint 2 — the stance/cycle law (already in the active host)

Archive `sprites.js` + `anim-harness.js` confirm the law already re-ported into
`apps/game/sprites.js` and specified in
[`mechanics/presentation/animation-stances.md`](../mechanics/presentation/animation-stances.md) /
[`mechanics/presentation/avatar-selection.md`](../mechanics/presentation/avatar-selection.md):

- **Block roles** (`one_file[MAX_ANIMS]`, `CharAnimations.cpp:1242`):
  b0 CAST/CONJURE/HEAD_TURN/SHOOT (+attack fallback), b1 READY/WALK/AWAKE/HIDE (idle
  loop), b2 ATTACK/ATTACK_*/DAMAGE, b3 DIE/EMERGE, b4 TWITCH/SLEEP/GET_UP/PST_START.
- **Cycle index** = `one_file[stance] * orientations + foldOrientation(facing)`
  (`CharAnimations.cpp:1281`); `bodyLayout(cycleCount)` → blocks × orientations;
  16→9 orientation fold (`CharAnimations.cpp:1050–1070`).
- **Once vs loop** (`CharAnimations.cpp:1030–1056`): the `STANCE_ONCE` set.
- **Spawn stance** READY (`Actor.cpp:10713`).
- **Palette** (`SetupColors`, `CharAnimations.cpp:496–553`): PALETTE-"0" avatars
  decode with the paperdoll palette (`setupPaperdollPalette`).
- **avrs.2da absence** is a documented deviation (the demo ships no avatars table;
  GemRB requires it, `CharAnimations.cpp:58`; we vendor it, `Interface.cpp:393–401`).

## Hint 3 — script coverage method

`scripts-harness.js` is the template for a coverage probe: for an area, decode the
area script + every ARE actor override + every CRE script slot
(`CRE_SLOTS = [override, class, race, general, default]`, `CREImporter.cpp:1008`),
resolve each trigger/action id through the IDS tables, and report ids with no
ported handler. This is how to find the _next_ script actions/triggers to port,
per area, without throwaway probes. The active engine's script allowlist lives in
`core/GameScript/ActionLinks.js` / `TriggerLinks.js`; see
[`mechanics/scripting/bcs-interpreter.md`](../mechanics/scripting/bcs-interpreter.md).

## First-load `unverified` worklist (round 936)

These fire on the first area load (AR0602). They are **mechanically translated but
not yet reviewed against upstream** — candidates for polishing + unit tests. Cites
are the upstream law; "spec" is the existing behavior doc to check against. Priority
is a suggestion (simple/contained first), not a commitment.

| Function                           | Upstream cite                  | Domain / existing spec         | Notes                                                                      |
| ---------------------------------- | ------------------------------ | ------------------------------ | -------------------------------------------------------------------------- |
| `Actor.SetColor`                   | `Actor.cpp:8083–8118`          | colors / `avatar-animation.md` | sets the 7 CRE color indices + palette refresh; contained, good first pin. |
| `Actor.ClearCurrentStanceAnims`    | `Actor.cpp:10033–10037`        | animation                      | tiny (clears the stance anim array); trivial to verify.                    |
| `Game.CheckBored`                  | `Game.cpp:2465–2493`           | banter / `banter.md`           | bored banter timer; ambient, self-contained.                               |
| `Game.CheckAreaComment`            | `Game.cpp:2546–2576`           | banter / `banter.md`           | area-entry comment timer; ambient.                                         |
| `Game.CheckPartyBanter`            | `Game.cpp:2496–2543`           | banter / `banter.md`           | party banter scheduling; ambient.                                          |
| `Map.UpdateProjectiles`            | `Map.cpp:1610–1621`            | `projectiles.md`               | per-tick projectile advance/expiry; core to combat visuals.                |
| `Actor.UpdateModalState`           | `Actor.cpp:7975–8060`          | `modal-states.md`              | modal spell per round (Bard song / Turn Undead); contained.                |
| `Actor.RefreshPCStats`             | `Actor.cpp:3031–3174`          | `stat-mods.md`                 | intoxication/morale/APR/lore/regen refresh; larger.                        |
| `CharAnimations.PulseRGBModifiers` | `CharAnimations.cpp:2723–2772` | `avatar-animation.md`          | RGB pulse (spell glow); animation pipeline.                                |
| `Actor.AdvanceAnimations`          | `Actor.cpp:8402–8473`          | `actor-animations.md`          | stance anim parts in z-order; the animation drive (Hint 1).                |
| `Actor.UpdateActorState`           | `Actor.cpp:7877–7973`          | `actor-animations.md`          | selection/talk/projectile/stance per tick; the big per-actor update.       |

**Verification method (per function):** read the upstream body at the cite → compare
branch-by-branch with the JS port → fix divergences (keep the cite comment) → write
a headless unit test exercising the law (real-disc where it needs data) → drop the
`unverified` warning once reviewed. Record the review in
[`decisions.md`](../decisions.md) and the ledger; regenerate `port-status.md`.

## See also

- [`boot-plan.md`](../plans/boot-plan.md) — active boot plan + render-fidelity next moves.
- [`mechanics/presentation/draw-order.md`](../mechanics/presentation/draw-order.md) — the painter pass / depth law.
- [`mechanics/presentation/animation-stances.md`](../mechanics/presentation/animation-stances.md), [`mechanics/presentation/avatar-selection.md`](../mechanics/presentation/avatar-selection.md) — animation law.
- [`decisions.md`](../decisions.md) — round 929 (interim `ANIM_FRAME_MS`), round 936 (this doc).
