# Verification and evidence protocol

[Rules review](../README.md)

The [49 vectors](vectors.json) exercise standalone formulas in [check-vectors.mjs](check-vectors.mjs). They cover 11 chapters, including 17 APR examples. They never import the engine. Their evidence labels describe the supplied draft. In particular, `07-009` and `07-012` accept ties that [GemRB rejects](../combat.md#07-thac0-and-armor-class). The two damage examples only add terms. The two reputation examples use whole points.

To reproduce the draft arithmetic from the repository root with the project memory guard running, use

```sh
npm run mem:guard -- --limit 4G --label rules-vectors -- node --max-old-space-size=1024 docs/engine/archive/bg2ee/verification/check-vectors.mjs
```

The protocol below uses “oracle” for the retail executable. In GemRB.js, GemRB is the behavioral oracle. Real-data tests load game resources and do not execute the retail binary.

## Source draft

### Two separate test tiers

1. Candidate unit tests: mathematical identities, parser and state invariants; run in Node without original assets.
2. Oracle tests: compare a controlled encounter in the original BG2:EE executable to the same input in the port. No oracle tests have been run for this repository. A wiki statement or GemRB match is not an oracle result.

### Controlled original-game fixtures

Use a clean copied installation and a test save. Create minimal test resources with Near Infinity or WeiDU: one attacker, one defender, fixed equipment, no autonomous AI, no unplanned spells. Fix ability scores and all relevant resistances, saves, proficiencies and level fields. Use a constant damage header for rounding tests; eliminate dice variability where possible. Enable detailed attack, damage and save feedback. Record video or tick instrumentation for scheduling. For random events repeat independently; distinguish shared draws from correlation. Do not edit the production installation or save.

Record the installed build, platform, difficulty, settings, mod list, checksums of the effective resources, native inputs, expected state, observations and reproduction steps. Use EEex only if necessary to observe internal state, and distinguish runs with an injected observer from vanilla tests. Record unknowns instead of filling expected fields with a guess. Compare original and port traces at event boundaries (start, release, hit, protection, HP mutation, effect expiry), not screenshot similarity.

### Priority

| Tier | Must resolve before                                                          |
| ---- | ---------------------------------------------------------------------------- |
| P0   | Basic combat: attack rolls, timing, APR, damage/resistance, state and HP     |
| P1   | Spells: effect admission order, protections, timing, stacking, saving throws |
| P2   | Campaign: progression, shops, rest, reputation, AI-related state             |
| P3   | Rare interactions, version/mod profiles and visual timing                    |

`vectors.json` contains portable baseline math and parser fixtures, with provenance labels. They are intended as test inputs, not recorded original-game results. `check-vectors.mjs` executes the standalone mathematical models; replace `evaluate` with adapters to your own engine when integrating. The runner is deliberately not a gameplay engine.
