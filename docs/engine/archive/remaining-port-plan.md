# Finish the GemRB port one dependency slice at a time

> **Status: history for the instances, live for the method.** The two batches this page was
> written around have shipped — `core/EffectQueue.js` carries all three methods with no
> `not implemented:` marker, and `core/Inventory.js` carries the four ranged lookups with the
> generated public `getItemPointer` duplicate gone, so `#getItemPointer` is again the only
> pointer accessor. Pick from the current queue instead
> ([port status](../port-status.md#pending-work-queue-prioritized) and the `pending` array of
> `port-manifest.json`); the loop below is still the procedure AGENTS.md rule 13 cites.

This is the working procedure for selecting batches under the
[full-port roadmap](full-port-roadmap.md). The current totals and open files live in
[port status](../port-status.md). The LOC estimate describes progress through the
source tree. Warning stubs identify individual methods to inspect. Completion
requires reviewed behavior, wiring and tests across the ledger's full scope.

## First two batches (shipped — kept as the worked example)

Start with `core/EffectQueue.cpp` → `packages/engine/src/core/EffectQueue.js`.
These three stubs share the existing opcode resolver and queue fixtures, and
their behavior can be exercised without bringing in Actor, Map or GameControl.
Use [effectqueue.test.js](../../../packages/engine/test/effectqueue.test.js) and
the [queue rules](../mechanics/magic/effects.md#parameter-based-effect-queue-operations).

| Order | JavaScript method            | Existing prerequisites                             | First assertions                                                                                                                                                                                     |
| ----- | ---------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `hasEffectWithParamPair`     | `svc().resolveEffect`, `hasOpcodeWithParamPair`    | Resolve a named ref, find the first live match with exact `Parameter2` and a zero `Parameter1` wildcard, return `null` for an unresolved ref.                                                        |
| 2     | `removeAllEffectsWithParam1` | `svc().resolveEffect`, `removeAllEffectsWithParam` | Expire all live records with the resolved opcode and exact `Parameter1`. Use different `Parameter2` values and include a `Parameter1` of zero to distinguish exact matching from the query wildcard. |
| 3     | `decreaseParam3OfEffect`     | `svc().resolveEffect`, `isLive`, queue order       | Exercise both upstream overloads through the JS entry point. Assert partial absorption, depletion across two matching records, unabsorbed damage, and unchanged damage for an unresolved ref.        |

Next, inspect the ranged lookup slice in `core/Inventory.cpp` →
`packages/engine/src/core/Inventory.js`. Decide the fate of the public
`getItemPointer` stub first. The upstream helper is private and the port already
has `#getItemPointer`, exercised through shield, armor and equipment queries.
Check public references and the existing private helper's contract before
removing the generated duplicate. Then work in the order below, using
[inventory.test.js](../../../packages/engine/test/inventory.test.js) and the
[launcher and ammunition rules](../mechanics/items/item-icons-and-trade.md#launcher-and-ammunition-lookups).

| Order | JavaScript method       | Existing or preceding prerequisites                                | First assertions                                                                                             |
| ----- | ----------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| 1     | `findRangedProjectile`  | `#getItemPointer`, `Item.getExtHeader(0)`, ranged slot bounds      | First compatible ammunition by qualifier bitmask, relative equipped code, unequipped sentinel when no match. |
| 2     | `findTypedRangedWeapon` | `#getItemPointer`, `Item.getWeaponHeader(true)`, melee slot bounds | A bow and a zero-charge projectile header can match. Cover a charged projectile and the fist fallback.       |
| 3     | `findSlotRangedWeapon`  | `findTypedRangedWeapon`, `#getItemPointer`, ranged weapon header   | A weapon-slot or missing-item input falls back to fists. A projectile slot resolves the compatible launcher. |
| 4     | `findRangedWeapon`      | `findSlotRangedWeapon`, `getEquippedSlot`                          | A nonnegative equipped code returns fists. A negative ammunition code resolves the launcher.                 |

After these batches, refresh the queue and rank the next ready slice. For
broader gameplay, take a candidate from a named item in `port-manifest.json →
pending` and trace one path to its first missing prerequisite. For script
coverage, start with a family of Actions, Triggers or Objects that shares a ready
helper and a reusable dispatch fixture. Audit the binding gap early so it can
drive picks alongside the class-method work.

## Repeat this loop each round

1. **Refresh the inventory.** Start at the [file index](../port-files.md) and
   [pending work queue](../port-status.md#pending-work-queue-prioritized). The old
   `not implemented:` stub marker is exhausted (zero left in `packages/engine/src`,
   measured 2026-12-14), so the pick now comes from the ledger plus the files whose
   `port-manifest.json` status is not `verified`; `rg -n 'TODO|FIXME'` over a
   candidate still finds the local notes. Check candidate files for missing methods,
   inline header behavior and unbound dispatch entries. Use existing specs for
   known laws.
2. **Trace the candidate.** Choose one public behavior or a few methods that
   share a fixture. Inspect the upstream body, declaration, and one real caller.
   Follow each unfinished prerequisite to a ready method, an existing seam, a
   missing dependency, or an unresolved call. Include fields, initialization
   order, tables, overloads and callback targets. Stop once you find a ready
   slice or can name the blocker that controls the next pick.
3. **Prefer ready work with a small test surface.** Finish open partial work
   before starting new files. Among eligible slices, prefer those with the
   fewest unfinished dependencies and the smallest upstream bodies. Reuse a
   fixture to break ties, then favor the slice that unblocks a named pending
   behavior or more callers. The percentage of an entire file helps locate
   near-finished work. Apply the dependency check to each method in that file.
4. **Translate and exercise the slice.** Keep the GemRB behavior, feature flags,
   edge cases and source cites. Reuse existing JS helpers, parsers and injected
   services where their contracts match. Write the smallest headless test that
   exercises the real entry point and its meaningful branches. Use actual
   engine implementations for dependencies inside the slice and deterministic
   doubles at established platform or resource boundaries.
5. **Close the round.** Update the impacted file records and resolved `pending`
   items in `port-manifest.json`. Leave a source-cited spec note for new oracle
   findings and append the dated decision. Run `npm run port:report` and review
   the generated diff. Before a commit, run `npm test` (it already includes the
   BG2:EE data), `npm run test:data` (the classic-BG2 demo pass behind
   `GRB_TEST_DATA=1`), `npm run check:fix && npm run check`, and `npm run build:web`.
   End the commit body with the required `Totals:` line. E2E resumes after full code
   parity.
6. **Re-rank from the new state.** Check which caller paths became eligible.
   If a useful slice is still blocked, put the earliest real prerequisite into
   the next pick. Use the first few batches to calibrate how much verified work
   fits in one round. Estimate script families and coupled clusters separately
   when planning time, since each can dominate the effort behind a stub count.

Start with roughly three to five related methods per round. A single difficult
operation with a reproducible fixture is also a complete round. If half a dozen
small helpers already share the same dependency and tests, close the group in one
round.

## Work through long chains and cycles

Read an arrow as “requires.” For example,
`findRangedWeapon → findSlotRangedWeapon → findTypedRangedWeapon → #getItemPointer`.
The private helper is already available. That makes `findTypedRangedWeapon` a
candidate now and the other two candidates in succession. A separate
`findRangedProjectile` query shares the fixture and can land with them.

- **Long chain.** Walk from the desired caller toward the first missing leaf.
  Land that leaf with tests, then take the next caller. If the chain crosses the
  platform boundary, find the existing injected contract and verify the
  inputs, outputs and failure behavior the engine relies on.
- **Apparent cycle.** Resolve the receiver and inspect the branch. A class
  import, shared type, or optional callback can look like a cycle without the
  selected behavior requiring a return call. Confirm the executing path and
  shared state before expanding the batch.
- **Real cycle.** Group only mutually dependent methods on the path. First land
  any independent state, pure helpers or resource contracts that can be tested
  separately. Then translate the remaining cluster together and exercise it
  through the public caller with real implementations on both sides of the
  cycle. Assert the state changes and ordering that reveal incorrect wiring.

Mechanical translation can run ahead of tests **within the working batch**.
Translate the bodies in a local working tree, then write the headless fixture
once the cluster has enough working behavior to run. Unverified bodies are
working material until that test passes. If the cluster stretches across
rounds, commit the tested prerequisites and keep the rest in a local draft.
A completed port commit exercises each behavior it introduces, including private
helpers through the normal entry point. Use a focused test run for iteration,
then the full pre-commit gate.

## Gather dependency data without waiting for new tooling

The following commands work from the repository root today.

```sh
# Local notes by file, then the candidates in one file (the `not implemented:` stub
# marker is gone: the tree has zero as of 2026-12-14).
rg -c 'TODO|FIXME' packages/engine/src | sort -t: -k2,2nr
rg -n 'TODO|FIXME' packages/engine/src/core/Inventory.js

# Upstream names with no counterpart found by the current heuristic.
node scripts/port-methods.mjs core/EffectQueue.cpp
node scripts/port-methods.mjs core/GameScript/Actions.cpp

# Find JS definitions, callers and fixture entry points for a candidate.
rg -n 'hasEffectWithParamPair|hasOpcodeWithParamPair' packages/engine
```

Use `port-methods.mjs` as discovery. It compares names and counts warning-only
bodies as present — in round 650 every EffectQueue name read as present while the
file still held stubs, and that batch has since landed, which is the point: a name
census is a lead, never a status. Compound targets and same-name methods can also
mislead the matcher. The script scans a subset of class and link-table
shapes, and its link-name scan needs validation against the actual per-kind
registrations. `port-stubs.mjs --all --dry` previews additional skeletons the
generator knows how to insert. A zero there says its eligible signatures have
been handled. Neither command certifies behavior.

For each shortlisted method, keep a small scratch record during the round.
Capture the upstream signature and source line, JS target and receiver, direct
prerequisites with states, unresolved calls, normal caller, and one test idea.
For the first batch, the first row would read
`EffectQueue::HasEffectWithParamPair(EffectRef&, ieDword, ieDword)` →
`EffectQueue.hasEffectWithParamPair` → existing resolver and pair query →
queue test for an expired record followed by a live match. Put durable decisions
in the existing ledger and specs so the scratch record can be regenerated.

## Add a generated dependency queue in two passes

The first batches can use the manual loop. Build the tooling as a small offline
extension of `scripts/port-methods.mjs`, with any parsing dependencies confined
to tooling. Keep the default report readable and make its JSON mode valid JSON
on stdout, with the text summary moved out of that mode.

1. **Make the inventory trustworthy.** Match on upstream file, qualified symbol
   and signature, and map to a specific JS declaration. Distinguish missing
   declaration, warning-only stub, concrete body, and reviewed alternate
   implementation. Keep overloads and inline definitions visible even when
   several map to a single JS body. Scan active Actions, Triggers and Objects
   registrations independently and follow each alias to its handler and flags.
   Report unresolved receivers, mappings and unsupported source shapes as
   unknown. Track verification separately using review and test evidence.
   Test discovery alone only locates candidate tests.
2. **Rank a shortlist by real prerequisites.** Start with resolvable calls on
   `this`, `super` and imported or local symbols, plus call references verified
   by hand for the next candidate family. Use C++ call sites for unimplemented
   bodies. Record each edge's source location and whether it is resolved or
   provisional. Add reviewed field, initialization, resource and seam
   prerequisites as needed. Build the next-pick view from unfinished edges and
   list unresolved edges alongside each candidate. Group confirmed cycles by
   strongly connected component and inspect the component's outgoing edges for
   ready prerequisites. Expand analysis when the shortlist repeatedly gets
   stuck on the same family of dynamic calls.

Each queue row should show the symbol and source location, JS path, current
body status, direct unfinished and unresolved prerequisites, callers it could
unblock, and candidate test file. Sort ready work first, then by unfinished
dependency count and upstream body size. Put summary counts and the next few
reviewed candidates in the existing `npm run port:report` output, generated
from the ledger and scans. Use terminal or JSON output for the longer list.
If review mappings need persistence, keep them with the corresponding ledger
record and teach `port-ledger.mjs` to preserve them during regeneration.

Validate the report on known cases before using its ranking. EffectQueue's
warning-only methods must show up as stubs. `Inventory::GetItemPointer` should
map to the reviewed private helper and surface the generated public duplicate.
An active script alias should point to its correct shared handler and retain
its kind and flags. A computed or unresolved call should stay visible for
review, and a fixture with a real cycle should produce one grouped candidate.

## Know when the port is complete

Work down both the class-method queue and the active binding census, then review
every remaining partial file against its declarations, inline behavior and
normal call paths. Review registered opcode handler behavior and their callers
even where the name census is already full. Include parsers, game-variant flags,
shared helpers and platform contracts in the review. Use the
[parity recheck procedure](../parity-recheck-plan.md) for deeper branch checks.

The finish line is the [roadmap contract](full-port-roadmap.md#0-the-contract)
with the faithful engine running through its intended host entry points. Every
`port` and `parser` file has its mappings and behavioral evidence reviewed.
Every `seam` and `replaced` file has a documented disposition and verified
boundary contract. All unresolved inventory items have a disposition, and no
warning stub or unverified draft remains in a required path. Clearing the last
warning marker is the point to check the remaining ledger and dispatch gaps.
