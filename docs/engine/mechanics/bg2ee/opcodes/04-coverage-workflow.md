# Build a full opcode inventory from original resources

[Rules review](../README.md)

**Review.** The CSV row is synthetic. Counts of resource occurrences measure usage. Report separately whether a handler produces the right result for each mode and timing combination. The [project report](../../../port-status.md) tracks port progress.

## Source draft

No game installation was supplied to this task. Coverage cannot be measured from documentation alone. Extract from your own legal BG2:EE installation with Near Infinity or your existing KEY/BIF reader. Include the override directory and campaign-specific resources.

### Inventory algorithm [D]

1. Enumerate effective ITM, SPL, CRE, EFF and PRO resources after precedence resolution.
2. Parse every embedded effect, including global/equipped and extended-header effects. Index externally referenced EFFs and nested SPLs; retain parent resource and header indices.
3. Count distinct opcode IDs and unique mode tuples `(opcode, P2, timing, flags)`; do not count only top-level spells.
4. Emit usage CSV: `opcode, mode, timing, sourceType, resource, header, effectIndex, count`. Preserve raw flags as hex.
5. Join with implementation registry, test registry and reference URL. Report unsupported and partially supported handlers separately.
6. Prioritize gameplay-critical opcodes and high-frequency mode tuples; include low-frequency quest-breaking cases regardless of count.

```js
const coverageRow = {
  opcode: 12,
  mode: "0x00010000",
  timing: 0,
  sourceType: "SPL",
  resource: "TEST0001",
  header: 0,
  effectIndex: 0,
  implementation: "candidate",
  unitTests: 2,
  oracleTests: 0,
}; // synthetic example, not measured game usage
```

### Coverage metric

`fullySupportedUsage / totalUsage` is weighted asset coverage; it is not behavior coverage. Also track `fullySupportedModes / distinctModes`, protection/timing interaction tests, and campaign smoke tests. Every unsupported opcode must retain its raw representation in save files. A resource scan should fail strict-mode CI if new unsupported behavior appears in a modded target profile.

References: [Near Infinity](https://github.com/Argent77/NearInfinity), [IESDP opcode index](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm), [GemRB FXOpcodes](https://github.com/gemrb/gemrb/blob/master/gemrb/plugins/FXOpcodes/FXOpcodes.cpp).
