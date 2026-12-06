# Audit — `plugins/TLKImporter/TlkOverride.cpp` (plan §6 row 2)

Round r1823. Census: `TlkOverride.js` **47.2 %** depth, 13 functions, **0 unresolved** (was 2),
**3 flagged** (`SHALLOW GetNewStrRef`, `LocateString`, `ResolveAuxString`) and **4 folded**. Oracle:
`_blobs_/gemrb-master/gemrb/plugins/TLKImporter/TlkOverride.cpp` (339 LOC).

The plan's question for this row was a decision, not a transcription: _port the segment-allocator
free list, or record compaction as the deviation?_ The answer is **record it**, with the reasons
below; the remaining rows are representation and host-seam questions with named homes.

## 1. The decision — compaction instead of the free list

Upstream mutates a cache TOT in place: `ClaimFreeSegment` (`:163–189`) carves a 524-byte record out
of the free list kept in the TOT's **first dword**, `ReleaseSegment` (`:191–203`) pushes a whole
chain back onto it, and both rewrite that head. The port keeps the live strings in memory and writes
a fresh **compact** TOT on save (`serializeAux`).

Why the law survives the change:

- **Readers never visit a free segment.** `GetLength`/`GetString` (`:56–109`) follow a live entry's
  next-pointers and stop at `InvalidPos`; `ReleaseSegment` overwrites the released chain's first
  pointer, so a hole can never sit on a live chain. The port's `#readSegments` walks exactly the same
  pointers (with a `visited` guard, rule 21), so it reads a GemRB TOT identically.
- **A compact file is legal input for GemRB.** It writes the free-list head where upstream keeps it —
  the TOT's first dword — as `INVALID_OFFSET` ("no free segments"), which is the state
  `ClaimFreeSegment` leaves behind when the list is empty (`:163–189`; the head write is `:186–187`). Nothing else reads offset 0.
- **Nothing player-visible is stored only in the cache.** Upstream's in-place writes persist in
  `CachePath`; the port's overrides live in memory until the save archive is written, which is the
  only moment GemRB guarantees them (Interface's CompressSave). A session that quits without saving
  writes no archive either way.

What _does_ differ, and is now stated at the class (rule 1/13): storage shape (holes vs none), and
the absence of a cache-directory flush. Boot supplies the archive's `default.toh`/`default.tot`
bytes, so the file-open helpers are the platform seam.

## 2. Census rows, read

| row                                                                                 | disposition                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ClaimFreeSegment` `:163–189`, `ReleaseSegment` `:191–203`                          | **folded** in `port-resolve.mjs` → the compact writer (`serializeAux`), reasons above.                                                                                                                                                                                                |
| `GetAuxHdr` `:287–309`, `GetAuxTlk` `:310–337`                                      | **folded** → boot reads the save archive's pair through the platform filesystem; `GetAuxTlk`'s size validation _is_ ported, inside `init` (W10-PLG-15).                                                                                                                               |
| `LocateString` `:251–266` (13 LOC → 1)                                              | a `Map` replaces the linear TOH scan; the law the scan encodes — **first entry wins for a duplicated ref**, missing ref → `InvalidPos` — is enforced at load (`if (!this.entries.has(ref))`) and pinned by the duplicate-ref test.                                                    |
| `ResolveAuxString` `:269–284` (13 → 3)                                              | upstream returns a malloc'd empty string with `Length = 0` for a missing _or_ damaged entry; the port returns `""`. Fixed in r1205; pinned.                                                                                                                                           |
| `GetNewStrRef` `:227–249` (18 → 6)                                                  | upstream writes the new TOH row immediately (`ClaimFreeSegment` + the row bytes); the port registers the ref and materialises the row in `serializeAux`. Observable behaviour matches: a text-less new ref resolves to `null`/`""` in both, and `AuxCount` bookkeeping is equivalent. |
| `Init`, `CloseResources`, `GetLength`, `GetString`, `UpdateString`, `GetNextStrRef` | unread flags: re-read against `:19–54,56–109,111–161,205–225`, arithmetic and truncation included (`UpdateString` clamps the encoded text to `uint16_t::max()`, `:123`).                                                                                                              |

`UpdateString` deserves one note: upstream's release limb (`:141–148`) writes `InvalidPos` over the
live chain's tail and only then releases the detached segment. The port's equivalent is dropping the
entry's bytes — the previous chain is unreachable from the moment the entry is re-set, so a save
cannot resurrect it. Pinned by "the old continuation was released" in `tlk-override.test.js`.

## 3. Two cross-row cites, kept on purpose

`--cite-outside` reports 2 cites on this file, both correct:

- `init` `:48` cites `TlkOverride.cpp:310–337` — `GetAuxTlk`'s size validation is ported _inside_
  `Init` (upstream's helper only opens the file; the check is what the save path needs), so the
  validation's own cite has to sit in another row's body.
- `updateString` `:262` cites `TlkOverride.cpp:196–248` — the method's flow calls `GetNewStrRef`
  inline, so its doc names both laws it implements (`:111–161` own, `:196–248` the call).

Neither is a misplaced pointer; they are the same situation r1821 recorded for merged bodies.

## 4. Pins

- `packages/engine/test/tlk-override.test.js` (12) already covers this round's claims: the compact
  TOT's **empty free list** (`getUint32(0) === 0xffffffff`), the segment chain's next/prev links,
  a re-open round trip of every override, shorter-text release, duplicate refs, the classic
  codepage, a UTF-8 character spanning two segments, and the combined EE V2 path.
- `r1690-wave10-plugins.test.js` pins the `GetAuxTlk` size validation (W10-PLG-15);
  `r1705-p2-bounds.test.js` pins the bad-TOH boolean contract; `r1405-tlk-rule12-logs.test.js` the
  log lines.

No behaviour changed this round, so no new test file: the round's deliverable is the recorded
deviation plus the two seam folds, and the existing pins already assert the compact-file law
(free-list head, chain links, round trip) the deviation rests on.

## 5. Row status

Plan §6 row 2 **closed**: 0 unresolved, the allocator and the file-open pair folded with reasons,
the three `SHALLOW` rows answered as denser representations of the same law. Nothing in the file is
left unread.
