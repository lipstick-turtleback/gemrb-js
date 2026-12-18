# Rest interruptions

[Executable tests](../../../tests/world/rest-encounters.test.js) · [Record fixture](../../../tests/world/rest-encounters.records.test.js) · [Weight fixture](../../../tests/world/rest-encounters.weights.test.js) · [Chance law](../../../tests/world/rest-encounters.chance.test.js) · [Specification](../index.md) · [ARE records](../resources/are-entities.md) · [Party rest and time](../runtime/tick-loop.md#6-spawn-points-and-rest-interruptions) · [Spawn placement](area-spawns.md) · [Game features](../runtime/game-features.md#feature-matrix)

A rest encounter consumes time and returns **hours still unslept**. Keep the clock change, that return value, and the number of creatures created as three separate observations. A failed placement can still interrupt rest. A missing resource can advance the clock by one hour and report zero remaining.

## ARE V1 record

Read a little-endian unsigned dword at file offset 0xC0. For a populated table this is the absolute address R of **one 228-byte record**. Offsets below are relative to R. The 196 bytes after the label include a 56-byte tail. The next section must not be located by adding 196 to R.

| Offset | Bytes | Meaning and use                                                                                         |
| ------ | ----: | ------------------------------------------------------------------------------------------------------- |
| 0x00   |    32 | Label, skipped on load. GemRB writes zeros.                                                             |
| 0x20   |    40 | Ten unsigned [strrefs](../resources/talk-tables.md) at 32 + 4i, paired with the creature in slot i      |
| 0x48   |    80 | Ten fixed-width CRE or group names at 72 + 8i                                                           |
| 0x98   |     2 | CreatureNum, clamped to 10 on load. Only indices below this count are eligible.                         |
| 0x9A   |     2 | Difficulty multiplier for the budget branch                                                             |
| 0x9C   |     4 | Duration, preserved but unused by this encounter loop                                                   |
| 0xA0   |     2 | RandomWalkDistance, passed to placement                                                                 |
| 0xA2   |     2 | FollowDistance, preserved but unused here                                                               |
| 0xA4   |     2 | Maximum, either a stopping threshold or the starting number of attempts                                 |
| 0xA6   |     2 | Enabled, any nonzero value passes                                                                       |
| 0xA8   |     2 | DayChance, compared directly with a draw from 0 to 99                                                   |
| 0xAA   |     2 | NightChance, same comparison                                                                            |
| 0xAC   |    56 | GemRB skips this region on read and zero-fills it on write. NearInfinity distinguishes EE fields below. |

Example with R = 1024 and index 2. Read the message at 1064, the eight-byte name at 1112, the count at 1176 and the day chance at 1192. The record ends just before byte 1252. Keep the full ten slots in both arrays even if the count is one.

GemRB `plugins/AREImporter/AREImporter.cpp:354,522–542,1525–1526,1692–1693,2536–2555`. The loader seeks to R + 32 unconditionally at this call site. With R = 0 that points
into the file header: offset 32 is the start of the bg1 area-connection block that the
header reader jumps over (`AREImporter.cpp:288`), so the ten strrefs upstream decodes are
that block's bytes and its `CreatureNum`/`Enabled`/`Maximum` come from file offsets
152/166/164 (`AREImporter.cpp:1525–1541`). Measured 2026-12-14 over the shipped installs
(KEY type 0x03F2, signature AREAV1.0, dword at 0xC0): BG:EE has 17 zero pointers in 520
areas, BG2:EE 0 in 423, IWD:EE 0 in 173. All 17 decode `Enabled = 0` and `Maximum = 0`,
so `Map.cpp:2946` short-circuits before the chance roll and upstream's bogus record only
advances time — the same trace the port's `null` produces. The [port](../../../../packages/engine/src/plugins/AREImporter/AREFormat.js) lines 896–920 and 1431–1450 leaves the object null at offset zero, then emits a zero-filled 228-byte block for an absent object when writing. The [record fixture](../../../tests/world/rest-encounters.records.test.js) builds this block as bytes with the 0xC0 pointer: every field above at its offset, the ten-entry clamp on CreatureNum, the writer's `notes − rest = 228` stride and its zero fill of the label and the EE region. It also pins the zero pointer (**PRST-2**): the reader answers `null` and never decodes the bytes at +32, while the writer still allocates its 228-byte block, so a null block comes back zero-valued instead of null. The port exposes no field for +172..+183, because the engine never reads them. Round-trip equality of modeled fields does not imply equality of original bytes.

### Independent format checks

IESDP `file_formats/ie_formats/are_v1.htm:419–422,2473–2564` supplies the offset, stride and ten paired slots. NearInfinity `src/org/infinity/resource/are/RestSpawn.java:43–46,62–103` returns the next position at R + 228. WeiDU `src/tph/include/fj_are_struct.tpa:336–340,531–535` handles a missing table and reads 0xE4 bytes via 0xC0. The IESDP probability labels and NearInfinity's non-IWD labels suggest per-hour checks. The GemRB algorithm below draws for interruption once. For a 30 percent chance over eight hours, one check gives 30 percent, while eight independent checks would give 1 − 0.7⁸ ≈ 94.24 percent. A directory layout cannot settle this behavioral difference.

### Enhanced Edition extension

NearInfinity models a 16-bit flag word at 172, ten unsigned byte weights at 174 through 183 and 44 unknown bytes beginning at 184. The first label in the flag descriptor is the empty state, so the next label belongs to bit zero (`src/org/infinity/datatype/Flag.java:70–73,298–310`). The following meanings summarize editor labels. They are evidence for interpreting a file, with no established retail evaluation order or formula here.

| Mask   | Editor interpretation                                               |
| ------ | ------------------------------------------------------------------- |
| 0x0002 | Disable after interruption                                          |
| 0x0004 | Interruption succeeded                                              |
| 0x0008 | Adjust creature count and encounter difficulty with game difficulty |
| 0x0020 | Use slot weights                                                    |
| 0x0040 | Repeat creature selection                                           |
| 0x0080 | Include creature XP in difficulty                                   |
| 0x0200 | Adjust probability with game difficulty                             |
| 0x0400 | Suppress extra Nightmare Mode creatures                             |

The GemRB loop never reads these masks: the reader stops at NightChance and the slot draw stays `RAND(0, CreatureNum − 1)` even with the weight bytes present (`core/Map.cpp:2967,2989`). The [weight fixture](../../../tests/world/rest-encounters.weights.test.js) parses a block whose weights and flag word are set and pins that draw shape, including a narrowed CreatureNum. Whether retail evaluated the masks is not decidable from the engine or from a directory layout, so no weighted fallback is claimed.

### PROPOSED-0002

For an EE editor that must preserve unknown data, retain the original label and 56-byte tail verbatim when changing only a chance or message. This proposal applies to BG:EE, BG2:EE and IWD:EE editing, outside the GemRB serializer path. Preserving bytes reduces the risk of dropping a gameplay flag. A counterexample would be a successful-interruption bit that must be cleared on any edit. Compare unmodified and single-field edits with a retail save/reload and an independent editor to confirm or retire the rule. For this proposal alone, changing DayChance from 1 to 2 with mask 0x0400 must retain bytes 00 04 at offsets 172–173. GemRB's writer instead clears both.

## Encounter decision and state transitions

GemRB `core/Game.cpp:650–662,1849–1911,1920–1935`, `core/GameScript/Triggers.cpp:3965–3978`, `core/Map.cpp:2819–2866,2943–3005`. Assume a positive integer H, normally eight, and a party that passed rest eligibility.

1. With no Area check the party code advances H game hours and bypasses the encounter reader. Otherwise use GetPC(0, true)'s position. Sample the starting hour once. Day is 07:00 through 20:59 inclusive. For this check 06:00 and 21:00 both use NightChance.
2. If count, enabled or maximum is zero, advance H hours in one call and return zero. Consume no random numbers. Otherwise draw once from 0 through 99 inclusive. A draw **equal to or above** the chosen chance also advances H hours and returns zero. Thus a zero chance still consumes one draw and 100 always passes.
3. Choose the branch using IWDRestSpawns (`Interface.cpp:1487`). The shipped profiles set it
   to 1 in `iwd` and `how` (`data/unhardcoded/iwd.js:2191`, `how.js:2207`) and to 0 in bg1, bg2,
   bgee, bg2ee, iwd2, pst and the project's `iwdee` patch layer (`iwdee-patch.js:197`). `SpawnIni`
   has a different purpose.
4. Both branches probe the selected name directly as a CRE before placement. This matters when a name exists only as a spawngrp.2da column. A failed direct probe never reaches group expansion. On success display the paired strref in gold with SOUND before asking for a fresh creature. Use the party position, radius 20 × 20 and the record's RandomWalkDistance.

**What disables an interrupt.** Only three things, and none of them is the party: a zero
`CreatureNum`, `Enabled` or `Maximum` (`Map.cpp:2946–2949`), a chance the draw does not beat
(`:2952–2957`), and the caller not asking for the `Area` check at all (`Game.cpp:1853–1875`). The
function reads no party size, no game type and no `NONE` sentinel; `IWD_REST_SPAWNS` selects the
branch but never suppresses the roll (`:2961`). A single-PC party interrupts exactly like a full
one. Outside this function two things suppress it: `AF_NOSAVE` stops the rest before the reader
is ever called ([party rest](party-rest.md#eligibility-in-evaluation-order)), and a script-written
chance of 0 leaves the roll in place but never lets it pass, below.

**The chance is mutable at runtime.** Three actions write the header fields the roll reads:
`SetRestEncounterProbabilityDay` sets `DayChance` from `int0` (`Actions.cpp:4855–4860`),
`SetRestEncounterProbabilityNight` sets `NightChance` (`:4862–4866`), and the IWD
`SetRestEncounterChance` sets both from `int0`/`int1` (`:4868–4874`), each through an `(ieWord)`
cast. The port links all three (`core/GameScript/ActionLinks.js:3466–3473,4376–4390`). A script
therefore disables the interruption for its area by writing chance 0 — the roll still happens and
still costs one draw — or forces it with 100. The
[chance test](../../../tests/world/rest-encounters.chance.test.js) pins the literal boundaries
(29 < 30 passes, 30 does not, 0 never, 100 always), the zero-chance single draw, the action
rewrites and the word cast.

### Budget branch

Sum GetXPLevel(0) for PCs whose state lacks STATE_DEAD. Start remaining power at max(1, sum × Difficulty) and spawned count at zero. For each of up to H iterations draw a slot uniformly from 0 through CreatureNum − 1. On a missing CRE advance exactly one hour and retry with a new slot. Keep the original day selection and do not roll chance again.

On the first successful probe, repeatedly place the **same** name while remaining power is positive and count is below Maximum. Pass both counters by reference. Stop on a zero placement result. Return H minus the number of failed probes even if nothing was placed. When all probes fail return zero after H separate advances.

[Shared placement](area-spawns.md) charges a lone creature's modified XP, substituting one for zero. The first may exceed the budget. A later unaffordable creature fails. A group can cross Maximum within a single call because the outer loop checks count before entry. Deduct its group level once if any member loaded. An actor successfully placed increments the shared count. That increment or a failed call bounds the loop even for a zero-cost group.

### Classic IWD branch

Advance one hour **before** drawing a uniform slot. On a failed probe return zero immediately. On success draw an integer delta from −2 through 2 inclusive. Attempts = max(1, Maximum + delta) + (Heart of Fury active ? 1 : 0). Clamp before adding the bonus. Each call omits shared counters, so each uses first-placement eligibility. Stop on failure or exhaustion and return H − 1. The source comments mention finer time granularity in the original game. GemRB advances one full hour here.

### Caller interpretation

For a nonzero return L subtract L from H. If nothing was slept, skip recovery. For a positive HP allowance use max(1, trunc(HP × (H − L) / H)) with the original H. Zero HP retains its full-heal meaning. Positive partial hours allow recovery without the complete-rest PartyRested event. If the map returned zero, the caller keeps the original planned duration. In the classic IWD missing-CRE case this can yield eight hours of recovery after one hour of clock movement. See [party recovery](party-rest.md#one-pass-of-recovery).

## Executable control flow

The service object supplies inclusive integer draws, clock advancement in game hours, a direct CRE probe, a message sink and placement. The placement callback must update both counters on a successful budgeted spawn. The example uses one power value per ordinary creature. Group membership and positional adjustment belong to the placement service.

```js
function checkRest(h, hours, day, s) {
  if (
    !h ||
    !h.creatureNum ||
    !h.enabled ||
    !h.maximum ||
    s.draw(0, 99) >= (day ? h.dayChance : h.nightChance)
  ) {
    s.advance(hours);
    return 0;
  }
  const iwd = s.classicIwd;
  const budget = iwd ? undefined : { difficulty: Math.max(1, s.level * h.difficulty), count: 0 };
  if (iwd) s.advance(1);
  for (let slept = 0; slept < hours; slept++) {
    const index = s.draw(0, h.creatureNum - 1);
    const ref = h.creatureRefs[index];
    if (!s.probe(ref)) {
      if (iwd) return 0;
      s.advance(1);
      continue;
    }
    s.message(h.strrefs[index]);
    if (iwd) {
      const n = Math.max(1, h.maximum + s.draw(-2, 2)) + Number(s.hof);
      for (let i = 0; i < n; i++) if (!s.place(ref, h.randomWalkDistance)) break;
      return hours - 1;
    }
    while (budget.difficulty > 0 && budget.count < h.maximum) {
      if (!s.place(ref, h.randomWalkDistance, budget)) break;
    }
    return hours - slept;
  }
  return 0;
}

// The driver: three vectors the model must answer, so the fence can fail. The service is a
// double; `place` spends the budget the model passes it, which is what ends the while loop.
const service = (over = {}) => ({
  classicIwd: false,
  level: 1,
  hof: 0,
  advanced: 0,
  messages: 0,
  placed: 0,
  draw: (lo) => lo,
  advance: function (hours) {
    this.advanced += hours;
  },
  probe: () => true,
  message: function () {
    this.messages++;
  },
  place: function (ref, walk, budget) {
    this.placed++;
    if (budget) budget.count++;
    return true;
  },
  ...over,
});
const host = (over = {}) => ({
  creatureNum: 1,
  enabled: 1,
  maximum: 1,
  dayChance: 1,
  nightChance: 1,
  difficulty: 1,
  creatureRefs: ["creature"],
  strrefs: [100],
  randomWalkDistance: 0,
  ...over,
});
const closed = service({ draw: () => 99 });
console.assert(
  checkRest(host({ dayChance: 50 }), 3, true, closed) === 0,
  "a failed chance roll returns 0",
);
console.assert(
  closed.advanced === 3 && closed.placed === 0,
  "the guard advances the clock and places nothing",
);
const bg2 = service();
console.assert(checkRest(host(), 8, true, bg2) === 8, "a successful roll sleeps the whole window");
console.assert(bg2.messages === 1 && bg2.placed === 1, "one message, one placement");
const iwd = service({ classicIwd: true });
console.assert(
  checkRest(host({ maximum: 3 }), 8, true, iwd) === 7,
  "the IWD arm returns hours - 1",
);
```

### Conformance traces

Start with H = 8, level sum 2, difficulty 3, Maximum 3, day 30, night 80, enabled 1, walk distance 22. Slot 0 is missing, slot 1 is a CRE of power 2 with message 410. Assume all allowed placements succeed unless otherwise stated. Draws exclude any RNG internal to placement.

| Branch and change                          | Draws    | Clock hours advanced | Return | Observable result                                                        |
| ------------------------------------------ | -------- | -------------------: | -----: | ------------------------------------------------------------------------ |
| Either, disabled                           | none     |                    8 |      0 | No probe                                                                 |
| Budget, day                                | 30       |                    8 |      0 | Equality fails the gate                                                  |
| Budget, night                              | 79, 0, 1 |                    1 |      7 | One message, three actors, final power zero. HP allowance 5 scales to 1. |
| Budget, day, power 100 and difficulty 0    | 0, 1     |                    0 |      8 | One actor despite initial power budget 1                                 |
| Budget, day, first placement fails         | 0, 1     |                    0 |      8 | Message, no actors                                                       |
| Classic IWD, day, Maximum 1, Heart of Fury | 0, 1, −2 |                    1 |      7 | Two placements                                                           |
| Classic IWD, day                           | 0, 0     |                    1 |      0 | No message, no delta draw                                                |

The [branch traces](../../../tests/world/rest-encounters.test.js) execute every row above against `CheckRestInterruptsAndPassTime`: the exact draw sequence, the number of clock steps, the return value, the announced strref, the placement count and the shared budget after the call, plus the 06:00/07:00/20:00/21:00 chance boundary through `RestParty` and the `max(1, trunc(HP × (H − L) / H))` allowance.

The [port loop](../../../../packages/engine/src/core/Map.js) takes its display service from map or game and logs a missing service. Compare the [encounter tests](../../../../packages/engine/test/rest-interrupt.test.js) and [party wrapper tests](../../../../packages/engine/test/r1594-game-rest-cluster.test.js).

## Installed data

Using the [archive inventories](../resources/resource-archives.md#reproducible-installation-observations), walk KEY type 0x03F2 and match BIFF record types. Require AREAV1.0, read R, count zero pointers separately and check R + 228 against resource length before decoding populated records. Gated means count, maximum and enabled all nonzero. Possible also requires at least one nonzero chance. These predicates do not test area eligibility or CRE availability.

| Installation | Read | R zero | Gated | Possible | Gated with unequal chances | Nonzero word at 172 (all rows) |
| ------------ | ---: | -----: | ----: | -------: | -------------------------: | -----------------------------: |
| BG2 demo     |  356 |      0 |    38 |       38 |                          7 |                              0 |
| BG:EE        |  520 |     17 |    79 |       79 |                         14 |                             14 |
| BG2:EE       |  423 |      0 |    87 |       87 |                         30 |                              9 |
| IWD:EE       |  173 |      0 |    64 |       63 |                          4 |                              0 |

All four rows are measured with the recipe above; re-walked 2026-12-14 they reproduce as
printed. The demo row needs one tolerance the extract forces: its
`chitin.key` still lists `data/progtest.bif`, which `_blobs_/bg2-demo/game` does not carry, so a
walk has to skip that archive; with the skip the demo reproduces **356 / 0 / 38 / 38 / 7 / 0**.
What _is_ pinned on the same install is the spawn-point half of the pair: AR0602 ships 13
spawn-point records and AR0700 none —
[`area-spawns.census.test.js`](../../../tests/world/area-spawns.census.test.js). No committed
test drives the rest census: the recipe above is a walk a test could make, and none does.

The `Nonzero word at 172` column counts every decoded record; 13 of BG:EE's 14 and all 9 of
BG2:EE's are gated records that hold `0x0400`. The one non-gated BG:EE word belongs to OH2000
(word `0x1c`, raw count 12336); BG2:EE OH8400 carries count 17746 with maximum and enabled zero.
Neither passes the three gates. They demonstrate why a corrupt count must never extend the fixed
arrays, and why nonzero bytes alone cannot prove use of weighted selection.
