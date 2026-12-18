# The porting ruleset — how to continue without re-introducing fixed defects

The operating procedure for every porting, bug-fix, audit and UI round. Read this
before starting a round; it condenses the non-negotiables in
[AGENTS.md](../../../AGENTS.md), the pre-flight checklist in
[lessons-learned.md](lessons-learned.md), the numeric law in
[integer-law.md](../mechanics/runtime/integer-law.md) and the audit method in
[parity-recheck-plan.md](../parity-recheck-plan.md). Where they overlap, those
pages own the detail; this page owns the **order of work** and the **definition of
done**.

## The one idea

A defect is fixed only when its **whole class** is fixed, pinned, documented and
made hard to repeat. A site patch fixes one occurrence; a law fix removes the home
where the defect could return. Prefer, in order:

1. **One correct home** for a value or operation (e.g. `Uint32Array` stat storage
   plus `signedStat` at the oracle's cast; `readPoint`/`readSize`/`readRegion` for
   compound wire fields).
2. **One shared helper** when the same rule serves several callers.
3. **A per-site fix**, only when the oracle genuinely varies by call site — and
   then the cite says which variant it is.

A green test on the edited site earns nothing until the family sweep below has
been closed and the old workaround, stale doc, or obsolete helper has been
deleted. **Evidence beats assertion:** "checked clean" is not evidence; a
candidate list with per-hit dispositions is.

## 0. Non-negotiables

1. **Oracle-first.** Read the declared type/signature **and** the body **and** the
   call sites before writing code. Sign, width, default arguments, C++ casts,
   implicit conversions, copy-vs-reference semantics and error branches are all
   part of the law.
2. **Port the mechanism 1:1; never invent a substitute.** A platform seam, a
   helper or a constant is imported from its canonical home, not duplicated or
   "improved".
3. **Cast and wrap where C++ does.** Storage holds the bit pattern; the cast is
   written where the oracle writes it; narrow fields truncate at their width.
4. **Every ported behavior has a pinning test**, including the boundary value
   where the law changes (negative, bit 31, 0, max, sentinel, empty, duplicate,
   wrap, hidden HP).
5. **No silent failure.** Every refusal, caught exception, `false`/`GEM_ERROR`
   result or dropped input logs what failed and why, with context; hosts log
   through their own hook.
6. **Docs ride the code in the same commit.** A changed law updates its mechanics
   page, `decisions.md`, the found-issues ledger and the manifest in that commit.
   Never leave two laws in the tree, even briefly.
7. **Nothing is "clean" beyond the evidence produced.** State the sample, the
   method and the counts; open a `found-issues.md` row for every unresolved hit.
8. **Memory is guarded and loops are bounded.** Run Node under the memory guard;
   every loop has a provable progress argument or the oracle's bound; every cache
   is bounded and has a bound test.
9. **Commit in coherent, green slices** (target ≤ 15–20 pending files), each with
   a `Totals:` line. Do not push without a request.

## 1. The round loop

### Step 0 — Preflight (before reading code)

- Read [lessons-learned.md](lessons-learned.md) and the mechanics page for the
  subsystem. Check [known-issues.md](known-issues.md) and
  [found-issues.md](../found-issues.md) so a known issue is not re-dug or wrongly
  re-fixed.
- Name the concrete oracle files and port files in scope. If the round is a
  defect class, name the class up front (for example "signed stat read", "compound
  point read", "2DA signed lookup").

### Step 1 — Oracle study

- Open the upstream **declaration** as well as the implementation: field types,
  parameter types, default arguments on the base declaration, sentinels, return
  conventions, logging.
- Open every **caller** that relies on a default, an optional parameter, or an
  implicit conversion (bool→int, unsigned→int, value-copy).
- Record exact file:line cites as you go. When evaluating a comparison, ask
  whether either operand is unsigned, narrower, or wrapped before believing the
  JS result.

### Step 2 — Port the slice 1:1

- Mirror structure, names, call order and guards. Remove any stand-in or
  convenience path the port had; do not leave two mechanisms alive.
- Mark every deliberate deviation in code with its reason and add a dated
  `decisions.md` entry.
- If the oracle is silent where the port must log, add a log marked as a port
  addition (rule 12).

### Step 3 — Family sweep (mandatory, same commit)

A site fix is not finished until the same shape has been searched across the
**entire engine** and every hit has a disposition. The sweep is two-directional:
scan the port for the bad shape, and scan the oracle for the required mechanism
to find places the port forgot to use it.

| Trigger                                 | Mandatory sweep                                                                                                      | Close condition                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Stat signedness / overflow              | `getStat(` / `getBase(` reads vs oracle `GetPlayerStat`, `(int)`/signed stat reads; raw `BaseStats[...]` writes      | every hit fixed or justified with a cite; redundant folds removed; gate |
| Labels / UI numbers                     | every display/edit page printing a stat vs oracle `GemRB.GetPlayerStat` / signed 2DA accessor                        | all profile variants and equivalent inline reads accounted for          |
| Signed C++ parameter / arithmetic       | every ported function whose oracle parameter is `int`/signed; `Math.floor`/`Math.round` divisions; `+`/`-`/`*` wraps | casts at function entry; products wrapped with `Math.imul`/`>>> 0`      |
| Compound wire field (point/size/region) | `{ x: read…(), y: read…() }` and hand-rolled `readRegion` math in every importer                                     | all use `readPoint` / `readSize` / `readRegion`; ratchet falls          |
| 2DA/table numeric accessor              | every `queryField(` call compared with the oracle's `QueryFieldSigned`/`Unsigned`/`AsStrRef`                         | accessor matches the table column type and the consumer's expected sign |
| Resource format field width/sign        | every `ReadScalar<T>`/`ReadPoint`/`ReadSize`/`ReadStruct` in the importer vs the ported reader call                  | reader width and signedness match the struct; sibling importers checked |
| Constants / flags / IDs                 | every literal and helper name; `check-annotated-literals`; canonical import                                          | no local fork of an upstream constant/helper; allowlist reviewed        |
| Default arguments / base-class contract | base declaration + all callers relying on the default; overrides copy the default verbatim                           | caller grep shown; a pin exercises the omitted argument                 |
| Sentinels / loop bounds                 | `npos`, `-1`, `SHRT_MAX`, `INVALID_*`, unbounded retries/queues; check-loop-bounds                                   | explicit sentinel branch; termination test on adversarial input         |
| Logs and silent refusals                | cpp↔js line diff of log/guard branches; `check-catch-logs`, `check-refusal-logs`; comment-only "logs"                | each guard logs with context; upstream-silent sites marked as additions |
| Value vs reference / state lifetime     | struct stores and snapshots, singletons/statics across boots, listener/closure retention                             | copy/snapshot or teardown path; bound/retention test                    |
| Docs and tests referencing the old law  | grep docs and tests for the superseded API/value/phrase and for "future work" describing what you just changed       | contradictory text and old expectations rewritten in the same commit    |

Record the sweep as a small closure table in the round's notes or audit report:

| Area / file | Candidate | Disposition                                                | Evidence / owner              |
| ----------- | --------- | ---------------------------------------------------------- | ----------------------------- |
| …           | …         | fixed / confirmed-clean / open `FI-n` / out-of-scope (why) | test file or exact line proof |

Build the candidate list from the operation's callers before searching for
the faulty expression. Include game-specific copies, injected implementations
and inline equivalents. Match each caller to the code it actually selects.
If multiple callers share a helper, check for work they still do before or
after it. Record any unmatched caller in the same table.

Rules for the sweep:

- Every candidate gets a **disposition**; "looked around, seems fine" is not one.
- A confirmed-clean item quotes the line and explains why; an open item becomes a
  `found-issues.md` row in the same session.
- When the focused fix reveals a **central mechanism change** (storage type, law,
  shared reader), re-sweep the consumers and producers already touched earlier in
  the session and retire interim workarounds and interim documentation.
- If a new finding contradicts an earlier "clean" claim, record the correction
  (found-issues row + decisions entry); never silently delete a claim or row.

### Step 4 — Pin the behavior

Use [Lesson 67](lessons-learned.md#lesson-67--choose-a-case-that-exposes-the-difference)
to choose an observable difference. Apply the checks that fit the change.

| If the change affects…       | Exercise…                                                                        | Assert…                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Dispatch or a binding        | the installed route and any supported fallback with inputs that distinguish them | the value or action seen by the downstream caller on each route                |
| A guard or state replacement | success and failure with existing state                                          | which writes happened, in what order, and what survives for the next operation |
| Reused state                 | initial setup, reuse and another cycle on the same owner                         | the expected change per cycle, including zero for stable state                 |

For a regression, run the focused test against the old behavior when practical.
Otherwise identify the assertion that would have failed and the old result
from the trace or source. A test that passes both versions needs a different
input, entry point or observation.

- Add a unit test for the new or fixed behavior and for the boundary where the
  law changes. Feed the actual bad payload (e.g. the wrapped bit pattern), not
  only the happy-path number.
- Derive expected values from the oracle/formula or loaded table, **not** from the
  implementation under test. If an existing test enshrined the bug, fix the test
  to the oracle law and say so.
- Exercise the real entry point with real engine classes; stubs implement the full
  cited seam and answer only the exact resource name/arguments requested.
- Assert scalars or ids, never live engine graphs (rule 21 / Lesson 43).
- For a new resource/parser path: test malformed/truncated/zero/negative/high-bit
  inputs, log messages on refusal, and a write→read round-trip where a writer
  exists. Prefer a synthetic fixture under `packages/engine/test/` over game data.

### Step 5 — Update the records (same commit)

- **Mechanics page:** what the oracle does (with cites), what the port does, every
  known deviation and why. One page per topic; no duplicated law for the same
  subsystem. If a law page supersedes an older passage, rewrite that passage now.
- **Integer/numeric law:** update
  [integer-law.md](../mechanics/runtime/integer-law.md) when types, storage,
  casts or arithmetic rules change; keep the gate description truthful about what
  it does and does not catch.
- **Audit report first (rule 20):** save the consolidated audit report under
  `docs/engine/archive/audits/` **before** fixing, then reference the fixing test
  and commit. A chat summary is not a report.
- **`decisions.md`:** append a dated entry for the design choice/deviation and
  update the ledger/manifest test references as required (rule 7).
- **`found-issues.md`:** record every discrepancy found while verifying, with
  oracle cite, port location, and disposition; fixed rows move verbatim to the
  archive when paid down. Never delete a row silently.
- **Grep for stale prose:** old API names, "plain JS array", "folds needed",
  "will be fixed later" in code comments, mechanics pages and audits. Delete or
  correct it in the same commit.

### Step 6 — Verify in the ladder

Run and read the output; do not claim a pass without it:

```sh
# targeted first (under the guard), with --imports as in npm test
npm run mem:guard -- --limit 4G --label round -- node --max-old-space-size=1024 --test --import ./scripts/test-env.mjs --import ./scripts/test-memory-probe.mjs --import ./scripts/test-assert-bounds.mjs <test-file>

npm test                 # full unit + real-data checks (rule 8)
npm run check:fix && npm run check   # formatting + every static gate
npm run build:web        # web bundle still builds
npm run test:demo        # when the demo data is present
npm run test:data        # full suite + demo
```

Remember what the gates **do not** prove: `npm run check` is static and runs no
tests; a resolving cite is not necessarily the right body; a ratchet that does
not grow is not proof that no bad site exists; `check:ie-numbers` sees only its
two line-based shapes. A ratchet may only be lowered by fixing sites; lower it
when you do, and never raise it without a recorded decision.

### Step 7 — Commit the coherent slice

- Keep the commit single-purpose and small enough to review (rule 24). Split
  unrelated workstreams.
- Message explains the oracle law, the class sweep and the verification commands;
  body ends with the `Totals:` line carrying exact counts from the run.
- Re-read the diff for accidental deletions (headers, nearby guards) and confirm
  the working tree is clean.

## 2. Stop-and-audit red flags

Stop the round and widen the sweep when any of these appear:

- A claim of "all clean", "done" or "no other sites" without a listed
  search/candidate set and outputs.
- The code says one thing and a mechanics page, test comment or audit says the
  opposite ("plain array" vs `Uint32Array`, an old helper name that no longer
  exists, "will do this later" for an interim fix).
- A central fix landed but per-site folds, guards or temporary helpers remain.
- A test expectation was computed with the same formula being tested, or a stub
  answers every requested resource regardless of name/args.
- A new gate exception, higher ratchet, blanket `catch`, optional service
  fallback (`?.`/`??`) or host stand-in is being added to make tests pass.
- A fix only covers the UI/site where it was reported while adjacent reads/labels
  in the same file still use the old pattern.
- The sweep grep only searched the one touched file or only one syntactic shape.
- Two commits in the same session change the same law; reconcile the first
  commit's doc/mechanism instead of shipping both versions of the truth.

## 3. Definition of done

A port increment is done only when all boxes are true:

- [ ] Oracle declaration, body and callers read; exact cites in code and docs.
- [ ] Canonical home/helper used; no duplicated constant or interim workaround.
- [ ] Family sweep table filled: each caller accounted for, clean or excluded
      cases justified, and unresolved findings in the ledger.
- [ ] Boundary tests pass. Each regression test distinguishes the old behavior
      on the affected route. Correct any expectations that encoded the bug.
- [ ] Mechanics page/law updated; superseded text removed; audit report saved
      before fixes; decisions + found-issues + manifest updated.
- [ ] Rule 12 logging, rule 21 bounds/retention and rule 26 numeric types checked
      for the new/changed path.
- [ ] Verification ladder run with output: targeted tests, full `npm test`,
      `npm run check:fix && npm run check`, `npm run build:web`, and demo/data
      suites where applicable.
- [ ] Coherent commit with `Totals:` line; working tree clean.
