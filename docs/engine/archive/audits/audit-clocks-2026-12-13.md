# Clock and Time Stop audit, 2026-12-13

Baseline a74b09d1. Documentation and read-only synthetic probes. The GemRB side uses source traces. The port side calls the live GameLoop, GlobalTimer, TimeStruct and registered Timestop handler in isolation. No original executable was run.

## Documentation corrections

The previous tick overview treated a tick as one second, described a reference-counted freeze and ran timer effects for every loaded map. The actual control path checks a dialogue bit, refreshes the current area, advances by one logical tick, then lets the script pass visit resident maps. A first timer call can allow scripts without an AdvanceTime. The rest button's callback count is evaluated on script passes. The previous projectile summary implied the timeless bit bypassed pause. Its guard follows the unconditional freeze return.

## Reproduction cases

- **CLK-1**. Give the JS Timestop handler GameTime 4294967280 and absolute Duration 14. It stores 2147483647 and reports inactive. GemRB halves the unsigned difference of 30 and stores 4294967295. For ordinary G = 100 and D = 641 both report 370. This probe bypasses the rest of effect dispatch.
- **CLK-2**. At a 15 Hz timer rate with startTime 100, a current area and nonzero current timestamp 166, initialize RealTime to 0xFFFFFFFF. The JS value becomes 4294967296 in memory. Upstream's dword returns to zero. Check the Freeze branch independently.
- **CLK-3**. Ticks2Ms(4294968) returns 286331200 in JS. With the unsigned 32-bit product in Interface.h the numerator becomes 704 and the quotient 46. This concerns conversion of large intervals, not a one-tick movement request.
- **CLK-4**. Remove the effective gametime.2da from a hypothetical resource search. GemRB throws on the failed read. JS boot selects the BG2 fallback and logs. Source comparison only. The vendored profile tables remain intact.
- Normal timer calls reproduced all ten rows of the [trace](../../mechanics/runtime/clocks.md#reproducible-timer-traces). The port intentionally keeps a subinterval remainder on the ordinary path. Direct input 187 from startTime 100 gives 166 in JS. The outer frame check still uses 187. This behavior is already documented by the implementation.
- The [spell survey](../../mechanics/magic/time-stop.md#reproducing-the-spell-survey) covered 5046 indexed SPL entries and 5044 exact V1 signatures. Seventeen files referenced opcode 231. The data cannot establish which handler ran in a retail executable.
