# Proposed behavior register

[Specification](index.md) · [Evidence order](../plans/specification-plan.md#evidence-order-for-every-rule) · [Register check](../../tests/proposals.test.js) · [Status pin](../../tests/proposals.status.test.js)

A proposal is an authored answer to an unresolved behavior question. It is provisional. It cannot establish GemRB parity or authorize a code change. Existing chapters predating this register still need a provenance pass.

## Register

| ID                                                            | State    | Scope                                                                    | Evidence needed to retire it                                                                             |
| ------------------------------------------------------------- | -------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [PROPOSED-0001](resources/resource-archives.md#proposed-0001) | proposed | Atomic refusal of inconsistent archive spans                             | Compare both reader paths on truncated payloads and overflow, record a reviewed malformed-input contract |
| [PROPOSED-0002](world/rest-encounters.md#proposed-0002)       | proposed | Preserve EE rest label and extension on isolated chance or message edits | Compare retail round trips and independent editor output for changed records                             |

## Where the port already stands

The register tracks the _rule_, not the code, so each row needs its implementation
status next to it — otherwise a reader implements a decision twice or assumes the
repo has no position.

- **PROPOSED-0001** — the entry tables are refused atomically on the lazy open only:
  with `services.lazy`, `openBifArchive` throws when
  `[tablesAt, tablesAt + tableBytes)` leaves the archive
  (`plugins/BIFImporter/BIFImporter.js:331–340`). The eager open (`:348–349`) has no
  window check — it reads the whole file and leaves the archive constructor's count
  guard (`:140–146`, "Entry counts exceed file size") to refuse a directory whose
  counts cannot fit at all. A _payload_ window is refused on neither path: the
  in-memory `#slice` clamps it through `subarray` (`:203–207`). So the table arm of the
  proposal is implemented on one branch only, the payload arm not at all, and the
  remaining question — whether GemRB isolates the second failure instead of rejecting
  the directory — is untouched. Both arms and the eager/lazy split are pinned by
  [`proposals.status.test.js`](../../tests/proposals.status.test.js), which fails the
  day the payload arm ships; that is when this row changes state.
- **PROPOSED-0002** — the port's ARE serializer clears both fields like GemRB does:
  `w.pad(32)` for the label and `w.pad(56)` for the tail
  (`plugins/AREImporter/AREFormat.js:1439,1444`, matching `AREImporter.cpp:2539,2555`).
  The proposal is an editor rule, so nothing in the port implements it and nothing should.

## Lifecycle

1. Trace GemRB, then IESDP, NearInfinity and WeiDU. Record which question each answers. Check local data without distributing it. If the answer is known, cite it directly. Record a port divergence separately.
2. If a necessary behavior remains undecided, assign the next unused four-digit ID. Use a level-three heading containing just the ID at the point of use. State the assumed rule, why it is reasonable, affected profiles, counterexample and how to disprove it. Add a row here. Link to it from dependent rules and label any proposed test expectations with the same ID.
3. Keep IDs forever. Move from proposed to confirmed, replaced or rejected with dated evidence and a decision link. Preserve the heading as a pointer to the resolution. A test written from a proposal cannot independently confirm it.

List proposal definitions, including untracked drafts, from the repository root with `grep -rnE '^### PROPOSED-[0-9]{4}$' -- docs/engine/mechanics`. Compare the set with the register, including retired IDs. Check for duplicate definitions before assigning a new ID. The [register check](../../tests/proposals.test.js) makes that comparison for you: it fails when a definition has no row, a row names no definition, an ID is duplicated or out of order, or a row's link does not point at the page that defines it.
