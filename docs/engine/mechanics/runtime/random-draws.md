# Random draws, dice and deterministic replay

[Executable tests](../../../tests/runtime/random-draws.test.js) · [Seed, trace and arity](../../../tests/runtime/random-draws.trace.test.js) · [Specification](../index.md) · [Tick scheduling](tick-loop.md) · [Script updates](../scripting/bcs-interpreter.md#3-per-tick-evaluation) · [Attack rolls](../combat/attack-resolution.md#hit-roll-and-defense) · [Encounter traces](../world/rest-encounters.md#conformance-traces)

A replay needs three records of what happened. First, which raw generator words were produced? Second, how were they mapped to the requested interval? Third, which game operations actually requested a value? Agreement at one level leaves the others untested. For example, two engines with identical state can roll different d20 values from the same raw word.

## Generator ownership and seed

GemRB `core/RNG.cpp:18–44`, `core/RNG.h:24–31`. RNG::getInstance holds one thread-local object. The first call on a thread constructs it. A new area or a new turn does not imply a new stream. The constructor obtains time(NULL), reads the bytes of that time_t in native memory order, and folds them into an initially zero unsigned 32-bit accumulator. On eight-bit-byte systems, for each byte b in order, compute (257 × seed + b) modulo 2³². Seed an mt19937_64 engine with that value. Two initializations in the same second can match. Record time_t width and byte order when reconstructing a live seed.

The [JavaScript implementation](../../../../packages/engine/src/core/RNG.js) lines 94–107 and 188–210 truncates milliseconds divided by 1000, encodes the seconds as signed 64-bit little-endian and hashes those eight bytes. The seed at 1000 ms is 588580609. At 1700000000000 ms it is 3116620457. The module singleton is lazy. seedInstance replaces the object, so references retained before replacement still point at an earlier stream. Direct construction of MT19937_64 with no argument uses 5489. The live RNG constructor supplies the time hash instead.

## Raw generator

The constants below follow the port's MT19937_64 implementation, lines 32–92. GemRB selects the standard C++ engine. Use unsigned 64-bit words, logical right shifts, and truncation modulo 2⁶⁴. Ordinary floating-point multiplication cannot represent this recurrence exactly.

1. State is 312 words and a cursor. Set word 0 to the seed. For i from 1 to 311 inclusive, let p be word i − 1. Set word i to 6364136223846793005 × (p XOR (p >> 62)) + i, reduced to 64 bits. Set cursor to 312.
2. Before returning a word, if cursor is 312, twist the state in place in ascending order. Combine the upper 33 bits of word i and the low 31 bits of word (i + 1) modulo 312 into x. Replace word i with word (i + 156) modulo 312 XOR (x >> 1), then XOR 0xB5026F5AA96619E9 if x is odd. Reads from wrapped indices observe the already updated words. Reset cursor to zero.
3. Read the word at cursor and increment cursor. Apply the four tempering operations below sequentially to a local copy. Return the result. Keep the untempered word in state.

### Executable generator and two interval mappings

The example accepts a seed and an explicit raw-word source. It covers nonempty inclusive int32 intervals after the special cases in the next section. Rejection retries need a source that can produce an accepted word. A finite fixture should fail on exhaustion so a bad test tape cannot loop forever.

```js
function stream(seed) {
  const u64 = (n) => BigInt.asUintN(64, n);
  const state = [u64(BigInt(seed))];
  for (let i = 1; i < 312; i++) {
    const p = state[i - 1];
    state.push(u64(6364136223846793005n * (p ^ (p >> 62n)) + BigInt(i)));
  }
  let cursor = 312;
  return () => {
    if (cursor === 312) {
      for (let i = 0; i < 312; i++) {
        const x = (state[i] & 0xffffffff80000000n) | (state[(i + 1) % 312] & 0x7fffffffn);
        state[i] = state[(i + 156) % 312] ^ (x >> 1n) ^ (x & 1n ? 0xb5026f5aa96619e9n : 0n);
      }
      cursor = 0;
    }
    let y = state[cursor++];
    y ^= (y >> 29n) & 0x5555555555555555n;
    y ^= (y << 17n) & 0x71d67fffeda60000n;
    y ^= (y << 37n) & 0xfff7eee000000000n;
    return u64(y ^ (y >> 43n));
  };
}

function bounded(next, a, b, mapping) {
  if (a === b) return a;
  if (a > b) throw Error("normalize the interval first");
  const n = BigInt(b - a + 1);
  if (mapping === "port") {
    const bucket = ((1n << 64n) - 1n) / n;
    const limit = bucket * n;
    let x;
    do {
      x = next();
    } while (x >= limit);
    return a + Number(x / bucket);
  }
  if (mapping === "libc++" && n < 1n << 32n) {
    const mask = (1n << BigInt((n - 1n).toString(2).length)) - 1n;
    let x;
    do {
      x = next() & mask;
    } while (x >= n);
    return a + Number(x);
  }
  throw Error("outside the example's mappings");
}
for (const [mapping, expected] of [
  ["port", "16,6,15,19,1"],
  ["libc++", "7,19,13,2,7"],
]) {
  const next = stream(5489);
  const dice = Array.from({ length: 5 }, () => bounded(next, 1, 20, mapping));
  if (dice.join() !== expected) throw Error(mapping);
}
```

### Raw checkpoints

Start from seed 5489 with no previous calls. Count words from one. The following checkpoints matched both the port and an independent C++ standard-library program. Indices 312 and 313 test the transition between twists. The late checkpoint catches stale-state errors that can pass the first five draws.

|  Draw | Unsigned decimal result |
| ----: | ----------------------: |
|     1 |    14514284786278117030 |
|     2 |     4620546740167642908 |
|     3 |    13109570281517897720 |
|     4 |    17462938647148434322 |
|     5 |      355488278567739596 |
|   312 |     1370093900783164344 |
|   313 |     6776537281339823025 |
| 10000 |     9981545732273789042 |

## Interval and dice API

GemRB `core/RNG.h:33–93`, `core/Interface.cpp:2250–2265`. Inputs below are mathematical integers in representable ranges. Separate an API request from consumption of a raw word.

| Request                                                                | Action                                                                                                                           | Raw consumption                                    |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| RAND()                                                                 | Signed int32 inclusive [0, 2147483646]. Generic default upper bound is the type maximum minus one.                               | One or more depending on rejection                 |
| RAND(a, a)                                                             | Return a immediately                                                                                                             | Zero                                               |
| RAND(0, b) with signed b negative and representable positive magnitude | Draw on [0, −b] then negate                                                                                                      | At least one                                       |
| Other inverted bounds                                                  | C++ asserts. The port logs and swaps bounds. Do not rely on behavior of a release C++ build with invalid distribution arguments. | Port draws from corrected range                    |
| Valid a less than b                                                    | Uniform over [a, b]. The overload for types smaller than short promotes to short, then narrows.                                  | At least one                                       |
| RandomPoint                                                            | Request x then y using their own bounds                                                                                          | Equal endpoints skip consumption on that axis only |
| RandomFlip                                                             | RAND(0, 1) converted to Boolean                                                                                                  | Distribution dependent                             |
| randPct(p)                                                             | Bernoulli with probability p, in [0, 1]. Port compares binary64(raw) / 2⁶⁴ strictly below p.                                     | One word in the port even for p = 0 or 1           |

A signed minimum cannot be safely negated in its own type. The general C++ negative-bound rule assumes its magnitude fits. In the port, binary64 rounding of an extreme raw value can also produce a quotient of exactly 1. An injected all-ones word therefore fails the port's strict comparison even at p = 1. The same forced input also returned false with the local libc++ Bernoulli distribution. See the [native probe](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-random-stream-2026-12-13.md). Do not use the test name for ordinary p = 1 samples as a proof for all words.

**Interface::Roll(dice, size, add).** For dice or size below one return add. Above 100 dice return add + trunc(dice × size / 2), with no requests. For 1 through 100 dice add RAND(1, size) independently each time. The shortcut is discontinuous. With add zero, 100d1 returns 100 and 101d1 returns 50. Neither consumes any raw words. The port uses signed 32-bit multiplication in the shortcut and JavaScript addition for the result. Restrict a portable C++ comparison to nonoverflowing operands. [LuckyRoll](../combat/attack-resolution.md#hit-roll-and-defense) has additional combat rules.

A mixed trace from 5489 in the port is RAND(5,5) → 5, Roll(101,1,1) → 51, RAND(1,20) → 16, RAND(0,−6) → −1, RAND(0,99) → 71. As a forced rejection test, inject the maximum unsigned 64-bit word then zero into the port's [1,20] request. It consumes both and returns 1. The two seeds above, that trace, the rejection arity and the 100/101-dice discontinuity are pinned literally by [`random-draws.trace.test.js`](../../../tests/runtime/random-draws.trace.test.js).

## Why the same seed produced different dice

GemRB delegates interval selection to std::uniform_int_distribution. The port uses equal-width buckets of size floor((2⁶⁴ − 1) / n) for interval cardinality n and rejects the unused high tail. The local C++ probe used libc++ 220106. The macOS 27.2 SDK libc++ header `__random/uniform_int_distribution.h` (lines 98–104 and 209–231) uses the low ceil(log₂ n) bits for these small intervals and retries candidates ≥ n. The full 32-bit domain has a separate case. Reproduce the comparison by constructing std::mt19937_64 with seed 5489, recording raw checkpoints, reseeding to 5489 and calling std::uniform_int_distribution<int>(1, 20) five times. The probe tests the library, without running a retail game or GemRB executable.

**Which targets need exact seeded replay (RNG-1).** Only this port. The repository ships no compiled or native RNG build — `packages/engine`, `packages/platform-*`, `packages/sdl` and `apps/*` are all JavaScript, and the libc++ probe above is evidence recorded from a host toolchain, not a target. So the mapping is one choice made once (equal-width buckets, libstdc++'s downscale-with-rejection), and a replay record only has to name it; there is no second build whose dice could disagree.

For an exact replay record the seed or generator state and cursor, library and mapping, stream owner, sequence of request bounds, accepted outputs and number of words consumed for each. If two builds intentionally use different mappings, supply the recorded accepted results at the bounded API and assert every requested interval. A test of the mapping itself needs raw words. Checking only the final damage total can hide different numbers of calls.

## Script-visible randomness

GemRB `core/GameScript/GameScript.cpp:1859–1878`, `core/GameScript/GameScript.h:349`, `core/GameScript/Triggers.cpp:2611–2633,3751–3764`, `core/Interface.cpp:3551–3570`. After checking sender, script and IF_ACTIVE, GameScript::Update assigns RAND<int>() to the shared RandomNumValue before iterating blocks. GetRumour refreshes the same value after obtaining a valid dialogue and before FindRandomState. A new script update can overwrite the value even in the same world tick. The port stores it on the ScriptRuntime. See [BCS dispatch](../scripting/bcs-interpreter.md#3-per-tick-evaluation).

- For RandomNum, RandomNumGT and RandomNumLT, either argument ≤ 0 returns false. Otherwise compute v = 1 + (RandomNumValue modulo Range), taking the remainder **before** adding one. Compare v to Value by equality, strict greater-than or strict less-than. Value above Range is permitted. None of these comparisons draws again.
- With shared value 17 and Range 6, v = 6. RandomNum(6,6), RandomNumGT(6,5) and RandomNumLT(6,7) all succeed. RandomNumGT(6,0) fails the argument check. A second range of 3 yields 3 from the same word. Treating these tests as independent probabilities gives the wrong branch frequencies.
- A uniform integer in [0, 2147483646] has 2147483647 possibilities. Modulo 6 gives residue zero one extra occurrence because 2147483647 = 6 × 357913941 + 1. Avoid replacing the remainder with a new unbiased d6.
- StuffGlobalRandom uses unsigned max = int0 + 1. At max zero it writes the shared value directly, otherwise its remainder modulo max. Return true. No one-based adjustment applies.

IESDP `scripting/triggers/bg1triggers.htm:228–236`, `bg2triggers.htm:233–241`, `totltriggers.htm:232–240` and `bgeetriggers.htm:516–536` describe one-based comparisons. The raw TRIGGER.IDS entries in the BG2 demo, BG:EE, BG2:EE and IWD:EE all give 0x4047, 0x4048 and 0x4049 in that order. NearInfinity's menu lexer recognizes Infinity_RandomNumber, which supplies no evidence for the script RNG implementation. WeiDU `src/tppe.ml:182–189` implements a separate installer expression with an inclusive range and zero on inverted bounds. Neither establishes the generator or seeding of a retail executable.

## Regression checks

The [RNG tests](../../../../packages/engine/test/rng.test.js) and [boundary tests](../../../../packages/engine/test/r1458-rng-law-pins.test.js) cover the project implementation. Also compare the [text dream gate](../world/party-rest.md#repetition-dreams-and-completion). An ineligible chapter can leave the same visible outcome while moving the cursor in only one implementation.
