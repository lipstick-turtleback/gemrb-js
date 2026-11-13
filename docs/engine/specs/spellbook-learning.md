# Spec: spell learning — Spell:Learn (op 147) / Actor::LearnSpell

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_learn_spell`), `core/Scriptable/
Actor.cpp` (`Actor::LearnSpell`), `core/Spellbook.h` (LS_* flags), `core/Spellbook.cpp`
(`Spellbook::LearnSpell`). Status: **core learning ported round 263** (`learnSpell`:
known-spell array + innate memorization, hot-cache peek / async load, already-known and
invalid no-ops, `onLearnSpell` seam for the LS_LEARN message + LS_ADDXP XP). The LS_STATS
learn-chance roll is skipped at Normal difficulty (the sim's operating point; intmod not
on the demo); the full book-type/level/slot `Spellbook` model + GetBookMask remain
unported (see Deviations).

## Opcode

**Spell:Learn = 0x93 = 147** (`fx_learn_spell`, FXOpcodes.cpp:4787):
`target->LearnSpell(fx.Resource, fx.Parameter1 ^ LS_STATS)`; `FX_NOT_APPLIED`.
(Parameter1 unused for the spell itself; GemRB lets it gate XP. Parameter2 selects the
spell type on BG1/PST; BG2/IWD2 infer it from the resource.)

## LS_* flags — `Spellbook.h:33-37`

| flag     | value | meaning                             |
| -------- | ----- | ----------------------------------- |
| LS_ADDXP | 1     | give XP for learning it             |
| LS_LEARN | 2     | give a message when learned         |
| LS_STATS | 4     | check stats (the learn-chance roll) |
| LS_MEMO  | 8     | memorize it instantly (add innate)  |
| LS_NOXP  | 16    | disable the XP (overrides LS_ADDXP) |

## Actor::LearnSpell — `Actor.cpp:6405`

```
if !(flags & LS_MEMO) and spellbook.HaveSpell(name, 0): return LSR_KNOWN
spell = gamedata->GetSpell(name); if !spell: return LSR_INVALID
if spell.SpellType == IE_SPL_INNATE: flags |= LS_MEMO   # innates always memorized
kit = GetStat(IE_KIT)
if (flags & LS_STATS) and difficulty > Normal:
    roll = LuckyRoll(1, 100, 0)
    if specialist mage (GetKitIndex(kit)) and spell.PrimaryType:
        roll += (kit == 1 << (PrimaryType + 5)) ? +15 : -15
    if roll > GetIntelligenceBonus(0, IE_INT): return LSR_FAILED
if bookmask == -1: bookmask = GetBookMask()
explev = spellbook.LearnSpell(spell, flags & LS_MEMO, bookmask, kit, level)
if flags & LS_LEARN: message = GotAbility / GotSong / GotSpell (by SpellType)
if !explev: return LSR_INVALID
if message: DisplayConstantStringName(message, XPCHANGE)
if (flags & LS_ADDXP) and !(flags & LS_NOXP):
    ShareXP(GetXPBonus(XP_LEARNSPELL, explev), SX_DIVIDE)
return LSR_OK
```

Result codes: LSR_KNOWN / LSR_INVALID / LSR_FAILED / LSR_OK. The learn-chance table is
`intmod` via `Interface::GetIntelligenceBonus(0, INT)` (the "learn chance" column).

## Deviations / port gap (why deferred)

The port's spellbook is a simplified model: `actor.spells` (known-resref array) +
`cre.memorizedSpells` (actor-save.js:151/234, chargen.js mageSpells). It lacks:

- the **INT learn-chance table** (`GetIntelligenceBonus` / intmod) — ability-bonuses.js
  has STR/CON/DEX only;
- **Spellbook.LearnSpell** (book types / levels / memorization, returns the XP level);
- **GetBookMask** (which spellbooks the actor has).
  Porting op 147 faithfully needs that subsystem first; the opcode handler itself is a
  thin wrapper over LearnSpell.
