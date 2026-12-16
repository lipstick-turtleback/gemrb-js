# Round 46 — INV-8: the `Disabled` strref is unsigned, and the retail census says it is latent

**Verdict: the law was wrong on both sides of the seam, and reachability is 0.** `Actor::Disabled`
returns `ieStrRef` (`Actor.cpp:10245–10262`), `ieStrRef::INVALID` is `ieDword(-1)` = `0xFFFFFFFF`
(`ie_types.h:35–100`), and `Interface::CanUseItemType` tests that unsigned sentinel
(`Interface.cpp:2957–2959`). The port returned a JS `-1` from the fallback and compared
`str !== -1`, so the unsigned spelling of "no string" read as a real strref. Fixed with the
shared helper; **measured**: none of the 4 515 shipped ITM/SPL files carries opcode 260
(`CantUseItem`), 261 (`CantUseItemType`) or 299 (`Usability:ItemUsability`), so no retail item
reaches the arm.

The row (INV-8, P4, "needs one real ITEM/SPL with such an effect to settle") was already in the
ledger with its diagnosis; this round measures it and fixes the law the row names.

## Totals

| probe                                                                        |                       points | matched |           mismatched |
| ---------------------------------------------------------------------------- | ---------------------------: | ------: | -------------------: |
| `grb-tmp/round46/op180/probe.mjs` — census of shipped ITM/SPL effect opcodes | 4 515 files / 35 884 effects |  0 hits |                    — |
| `r2140-round46-inv8-strref-sentinel.test.js` — the guard's four cases        |                            4 |       4 |                    0 |
| revert-proof (the old `str !== -1` guard restored)                           |                            1 |       — | 1 (the INVALID case) |

## The law (oracle)

```cpp
ieStrRef Actor::Disabled(const ResRef& name, ieDword type) const   // Actor.cpp:10245
{
    const Effect* fx = fxqueue.HasEffectWithResource(fx_cant_use_item_ref, name);
    if (fx) return ieStrRef(fx->Parameter1);        // :10248–10250
    fx = fxqueue.HasEffectWithParam(fx_cant_use_item_type_ref, type);
    if (fx) return ieStrRef(fx->Parameter1);        // :10252–10254
    fx = fxqueue.HasEffectWithSource(fx_item_usability_ref, name);
    if (fx && fx->Parameter3 == 1) return ieStrRef(fx->IsVariable);
    return ieStrRef::INVALID;                        // :10261
}
```

and the reader, `Interface::CanUseItemType` (`Interface.cpp:2957–2961`):

```cpp
ieStrRef str = actor->Disabled(item->Name, item->ItemType);
if (str != ieStrRef::INVALID && !equipped) { displaymsg->DisplayString(str, …); return 0; }
```

`fx->Parameter1` and `fx->IsVariable` are `ieDword` words, so every arm answers the unsigned
spelling; a JS `-1` fallback makes the sentinel two values at one seam. That is the same family
as `REST30-1` (the `DisplayString` guard, r2121) and `JRN30-2` (the chapter sentinel), and the
helper for it already exists (`isInvalidStrRef`, `DisplayMessage.js:44`).

## The measurement

`grb-tmp/round46/op180/probe.mjs` resolves the three `EffectRef`s through the ported opcode table
(`handlers.js:6278`, `:6279`, `:6321` → **260**, **261**, **299** — they _do_ resolve: a fresh
registry answers `-2`, a booted one answers the opcode, because the descriptors come from the FX
handler table), then walks every `itm`/`spl` resource in `chitin.key` and inspects each effect:

```
opcodes {"260":"CantUseItem","261":"CantUseItemType","299":"Usability:ItemUsability"}
key entries 4515 of types itm/spl
scanned items=2867 spells=1648 effects=35884 effectsWithOp=0 invalidParameter=0
```

Zero hits, and the 35 884 total proves the walk saw real effect blocks. So the defect is **latent
on BG2:EE**: no shipped item grants "can't use item", "can't use item type" or a usability
override. It is reachable only through a mod or another game's data.

## What changed

- `core/Scriptable/Actor.js` — `disabled()`'s fallback answers `ieStrRef.INVALID`
  (`0xFFFFFFFF`), matching the three `Parameter1`/`IsVariable` arms.
- `core/Interface.js` — the guard is `!isInvalidStrRef(str)` with `?? ieStrRef.INVALID`
  (the helper from `REST30-1`), cited to `Interface.cpp:2957–2959`.

Pinned by `r2140-round46-inv8-strref-sentinel.test.js` (the sentinel value, the INVALID answer
refusing nothing, a real strref refusing with its own text, and the `!equipped` half); with the
old guard restored the INVALID case fails, so the pin holds the law.

## Could not measure

A live equip attempt on a mod that ships such an effect (no such data here), the rendered refusal
message, and the same arms on PST:EE/IWD2:EE (no such installs in `_blobs_`). The three arms'
opcode resolution was measured through the FX handler table, not by casting a real spell with one.
