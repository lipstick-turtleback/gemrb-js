# Opcode census — what the shipped data uses, and what this tree derives

[Executable tests](../../../tests/magic/opcode-census.test.js) · [Split and record sum](../../../tests/magic/opcode-census.split.test.js) · [Effects pipeline](effects.md) · [Specification](../index.md)

## 1. What this table is

Every `SPL ` and `ITM ` record in the BG2:EE retail `chitin.key` was decoded with the real importers
— **4515** records, none sampled — and every effect in them counted. The shipped data uses **293
distinct opcodes**; the table below is that set, one row per id, and each id's usage is the pair
`records / distinct resrefs`.

The census of _documentation_ is a different measurement and lives on
[Effects](effects.md#measured-dispatch-and-documentation-coverage): of the 354 ids the FX table binds
on this game, 107 have no describing sentence in this tree, and that count is pinned there as a
literal. That grep deliberately skips this page: listing an id is not describing it.

Three things this page is **not**:

- **Not a list of what is implemented.** Every id below is dispatched by the FX table; an opcode
  with `—` in the last column is implemented and undescribed, never unimplemented.
- **Not a claim that a `—` row is unknown.** `—` means no section in this tree _derives_ the
  handler's law — fields, branches, return code. A page that merely spells the id does not earn the
  link, which is why this column is curated and the grep-based count on the effects page is larger.
- **Not a progress bar.** The counts are a measurement of shipped data, not of the port.

## 2. The 293 opcodes the shipped spells and items use

`derived in` links the section that states the handler's law; `—` means no such section exists yet.

| id  | hex   | IDS name                        | records | resrefs | derived in                                                                                           |
| --- | ----- | ------------------------------- | ------- | ------- | ---------------------------------------------------------------------------------------------------- |
| 0   | 0x0   | `ACVsDamageTypeModifier`        | 724     | 324     | [effects.md](effects.md#the-next-six-by-use)                                                         |
| 1   | 0x1   | `AttacksPerRoundModifier`       | 166     | 145     | —                                                                                                    |
| 2   | 0x2   | `Cure:Sleep`                    | 9       | 9       | —                                                                                                    |
| 3   | 0x3   | `State:Berserk`                 | 4       | 4       | —                                                                                                    |
| 4   | 0x4   | `Cure:Berserk`                  | 8       | 8       | —                                                                                                    |
| 5   | 0x5   | `State:Charmed`                 | 32      | 31      | —                                                                                                    |
| 6   | 0x6   | `CharismaModifier`              | 45      | 26      | —                                                                                                    |
| 7   | 0x7   | `Color:SetPalette`              | 2537    | 780     | [effects.md](effects.md#the-next-six-by-use)                                                         |
| 8   | 0x8   | `Color:SetRGB`                  | 296     | 87      | —                                                                                                    |
| 9   | 0x9   | `Color:PulseRGB`                | 495     | 140     | —                                                                                                    |
| 10  | 0xa   | `ConstitutionModifier`          | 28      | 25      | —                                                                                                    |
| 11  | 0xb   | `Cure:Poison`                   | 49      | 28      | —                                                                                                    |
| 12  | 0xc   | `Damage`                        | 687     | 273     | [effects.md](effects.md#the-next-six-by-use)                                                         |
| 13  | 0xd   | `Death`                         | 27      | 23      | —                                                                                                    |
| 14  | 0xe   | `Cure:Defrost`                  | 2       | 2       | —                                                                                                    |
| 15  | 0xf   | `DexterityModifier`             | 44      | 41      | —                                                                                                    |
| 16  | 0x10  | `State:Hasted`                  | 100     | 40      | —                                                                                                    |
| 17  | 0x11  | `CurrentHPModifier`             | 228     | 64      | —                                                                                                    |
| 18  | 0x12  | `MaximumHPModifier`             | 204     | 44      | —                                                                                                    |
| 19  | 0x13  | `IntelligenceModifier`          | 21      | 21      | —                                                                                                    |
| 20  | 0x14  | `State:Invisible`               | 220     | 33      | —                                                                                                    |
| 21  | 0x15  | `LoreModifier`                  | 4       | 4       | —                                                                                                    |
| 22  | 0x16  | `LuckModifier`                  | 17      | 7       | —                                                                                                    |
| 23  | 0x17  | `MoraleModifier`                | 133     | 117     | [effects.md](effects.md#the-next-eight-the-tail-of-the-actionable-list)                              |
| 24  | 0x18  | `State:Panic`                   | 49      | 31      | —                                                                                                    |
| 25  | 0x19  | `State:Poisoned`                | 19      | 11      | —                                                                                                    |
| 26  | 0x1a  | `RemoveCurse`                   | 5       | 5       | —                                                                                                    |
| 27  | 0x1b  | `AcidResistanceModifier`        | 69      | 34      | —                                                                                                    |
| 28  | 0x1c  | `ColdResistanceModifier`        | 156     | 60      | —                                                                                                    |
| 29  | 0x1d  | `ElectricityResistanceModifier` | 123     | 52      | —                                                                                                    |
| 30  | 0x1e  | `FireResistanceModifier`        | 209     | 77      | —                                                                                                    |
| 31  | 0x1f  | `MagicDamageResistanceModifier` | 85      | 35      | —                                                                                                    |
| 32  | 0x20  | `Cure:Death`                    | 29      | 10      | —                                                                                                    |
| 33  | 0x21  | `SaveVsDeathModifier`           | 165     | 74      | —                                                                                                    |
| 34  | 0x22  | `SaveVsWandsModifier`           | 157     | 66      | —                                                                                                    |
| 35  | 0x23  | `SaveVsPolyModifier`            | 159     | 68      | —                                                                                                    |
| 36  | 0x24  | `SaveVsBreathModifier`          | 161     | 70      | —                                                                                                    |
| 37  | 0x25  | `SaveVsSpellsModifier`          | 147     | 73      | —                                                                                                    |
| 38  | 0x26  | `State:Silenced`                | 25      | 6       | —                                                                                                    |
| 39  | 0x27  | `State:Helpless`                | 102     | 57      | —                                                                                                    |
| 40  | 0x28  | `State:Slowed`                  | 37      | 28      | —                                                                                                    |
| 41  | 0x29  | `Sparkle`                       | 1       | 1       | —                                                                                                    |
| 42  | 0x2a  | `WizardSpellSlotsModifier`      | 33      | 13      | —                                                                                                    |
| 43  | 0x2b  | `Cure:Petrification`            | 1       | 1       | —                                                                                                    |
| 44  | 0x2c  | `StrengthModifier`              | 158     | 66      | —                                                                                                    |
| 45  | 0x2d  | `State:Stun`                    | 38      | 22      | —                                                                                                    |
| 46  | 0x2e  | `Cure:Stun`                     | 40      | 27      | —                                                                                                    |
| 48  | 0x30  | `Cure:Silence`                  | 4       | 4       | —                                                                                                    |
| 49  | 0x31  | `WisdomModifier`                | 19      | 19      | —                                                                                                    |
| 50  | 0x32  | `Color:BriefRGB`                | 243     | 95      | —                                                                                                    |
| 51  | 0x33  | `Color:DarkenRGB`               | 2       | 2       | —                                                                                                    |
| 52  | 0x34  | `Color:GlowRGB`                 | 3       | 3       | —                                                                                                    |
| 53  | 0x35  | `AnimationIDModifier`           | 13      | 11      | —                                                                                                    |
| 54  | 0x36  | `ToHitModifier`                 | 151     | 55      | —                                                                                                    |
| 55  | 0x37  | `KillCreatureType`              | 47      | 27      | —                                                                                                    |
| 56  | 0x38  | `Alignment:Invert`              | 1       | 1       | —                                                                                                    |
| 57  | 0x39  | `Alignment:Change`              | 1       | 1       | —                                                                                                    |
| 58  | 0x3a  | `DispelEffects`                 | 43      | 24      | —                                                                                                    |
| 59  | 0x3b  | `StealthModifier`               | 27      | 27      | —                                                                                                    |
| 60  | 0x3c  | `MiscastMagicModifier`          | 52      | 25      | —                                                                                                    |
| 61  | 0x3d  | `AlchemyModifier`               | 1548    | 362     | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 62  | 0x3e  | `PriestSpellSlotsModifier`      | 24      | 11      | —                                                                                                    |
| 63  | 0x3f  | `State:Infravision`             | 4       | 4       | —                                                                                                    |
| 65  | 0x41  | `State:Blur`                    | 86      | 43      | [effects.md](effects.md#the-four-that-were-table-only)                                               |
| 66  | 0x42  | `TransparencyModifier`          | 36      | 17      | —                                                                                                    |
| 67  | 0x43  | `SummonCreature`                | 197     | 20      | —                                                                                                    |
| 68  | 0x44  | `UnsummonCreature`              | 7       | 7       | —                                                                                                    |
| 69  | 0x45  | `State:NonDetection`            | 9       | 8       | —                                                                                                    |
| 70  | 0x46  | `Cure:NonDetection`             | 1       | 1       | —                                                                                                    |
| 71  | 0x47  | `SexModifier`                   | 5       | 5       | —                                                                                                    |
| 73  | 0x49  | `DamageBonusModifier`           | 57      | 20      | —                                                                                                    |
| 74  | 0x4a  | `State:Blind`                   | 28      | 20      | —                                                                                                    |
| 75  | 0x4b  | `Cure:Blind`                    | 42      | 21      | —                                                                                                    |
| 76  | 0x4c  | `State:Feeblemind`              | 14      | 5       | —                                                                                                    |
| 77  | 0x4d  | `Cure:Feeblemind`               | 60      | 41      | —                                                                                                    |
| 78  | 0x4e  | `State:Diseased`                | 13      | 5       | —                                                                                                    |
| 79  | 0x4f  | `Cure:Disease`                  | 48      | 27      | —                                                                                                    |
| 80  | 0x50  | `State:Deafness`                | 1       | 1       | —                                                                                                    |
| 81  | 0x51  | `Cure:Deafness`                 | 81      | 41      | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 82  | 0x52  | `SetAIScript`                   | 2       | 2       | —                                                                                                    |
| 83  | 0x53  | `Protection:Projectile`         | 290     | 18      | —                                                                                                    |
| 84  | 0x54  | `MagicalFireResistanceModifier` | 143     | 30      | —                                                                                                    |
| 85  | 0x55  | `MagicalColdResistanceModifier` | 108     | 31      | —                                                                                                    |
| 86  | 0x56  | `SlashingResistanceModifier`    | 80      | 32      | —                                                                                                    |
| 87  | 0x57  | `CrushingResistanceModifier`    | 81      | 33      | —                                                                                                    |
| 88  | 0x58  | `PiercingResistanceModifier`    | 80      | 32      | —                                                                                                    |
| 89  | 0x59  | `MissilesResistanceModifier`    | 81      | 33      | —                                                                                                    |
| 90  | 0x5a  | `OpenLocksModifier`             | 20      | 20      | —                                                                                                    |
| 91  | 0x5b  | `FindTrapsModifier`             | 20      | 20      | —                                                                                                    |
| 92  | 0x5c  | `PickPocketsModifier`           | 19      | 19      | —                                                                                                    |
| 93  | 0x5d  | `FatigueModifier`               | 78      | 12      | —                                                                                                    |
| 94  | 0x5e  | `IntoxicationModifier`          | 1       | 1       | —                                                                                                    |
| 97  | 0x61  | `StrengthBonusModifier`         | 69      | 7       | [effects.md](effects.md#the-four-that-were-table-only)                                               |
| 98  | 0x62  | `State:Regenerating`            | 61      | 45      | —                                                                                                    |
| 99  | 0x63  | `SpellDurationModifier`         | 1       | 1       | —                                                                                                    |
| 100 | 0x64  | `Protection:Creature`           | 92      | 15      | —                                                                                                    |
| 101 | 0x65  | `Protection:Opcode`             | 2329    | 247     | —                                                                                                    |
| 102 | 0x66  | `Protection:SpellLevel`         | 287     | 24      | [spell-protection.md](spell-protection.md#op-102-protectionspelllevel-minor-globe--fxopcodescpp3571) |
| 103 | 0x67  | `ChangeName`                    | 1       | 1       | —                                                                                                    |
| 104 | 0x68  | `ExperienceModifier`            | 4       | 4       | —                                                                                                    |
| 105 | 0x69  | `GoldModifier`                  | 5       | 5       | —                                                                                                    |
| 106 | 0x6a  | `MoraleBreakModifier`           | 135     | 117     | —                                                                                                    |
| 107 | 0x6b  | `PortraitChange`                | 2       | 1       | —                                                                                                    |
| 108 | 0x6c  | `ReputationModifier`            | 5       | 5       | —                                                                                                    |
| 109 | 0x6d  | `State:HoldNoIcon`              | 12      | 12      | —                                                                                                    |
| 111 | 0x6f  | `Item:CreateMagic`              | 233     | 69      | —                                                                                                    |
| 112 | 0x70  | `Item:Remove`                   | 72      | 14      | —                                                                                                    |
| 115 | 0x73  | `DetectAlignment`               | 9       | 5       | —                                                                                                    |
| 116 | 0x74  | `Cure:Invisible2`               | 16      | 16      | —                                                                                                    |
| 117 | 0x75  | `Reveal:Area`                   | 2       | 2       | —                                                                                                    |
| 119 | 0x77  | `MirrorImage`                   | 79      | 7       | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 120 | 0x78  | `Protection:Weapons`            | 116     | 41      | —                                                                                                    |
| 122 | 0x7a  | `Item:CreateInventory`          | 52      | 15      | —                                                                                                    |
| 123 | 0x7b  | `Item:RemoveInventory`          | 1       | 1       | —                                                                                                    |
| 124 | 0x7c  | `DimensionDoor`                 | 10      | 10      | —                                                                                                    |
| 125 | 0x7d  | `Unlock`                        | 1       | 1       | —                                                                                                    |
| 126 | 0x7e  | `MovementRateModifier`          | 109     | 74      | —                                                                                                    |
| 127 | 0x7f  | `MonsterSummoning`              | 1       | 1       | —                                                                                                    |
| 128 | 0x80  | `State:Confused`                | 44      | 16      | —                                                                                                    |
| 129 | 0x81  | `AidNonCumulative`              | 20      | 1       | —                                                                                                    |
| 130 | 0x82  | `BlessNonCumulative`            | 3       | 3       | —                                                                                                    |
| 131 | 0x83  | `ChantNonCumulative`            | 1       | 1       | —                                                                                                    |
| 132 | 0x84  | `HolyNonCumulative`             | 20      | 3       | —                                                                                                    |
| 133 | 0x85  | `LuckNonCumulative`             | 1       | 1       | —                                                                                                    |
| 134 | 0x86  | `State:Petrification`           | 9       | 9       | —                                                                                                    |
| 135 | 0x87  | `Polymorph`                     | 55      | 55      | —                                                                                                    |
| 136 | 0x88  | `ForceVisible`                  | 15      | 12      | —                                                                                                    |
| 137 | 0x89  | `ChantBadNonCumulative`         | 1       | 1       | —                                                                                                    |
| 138 | 0x8a  | `AnimationStateChange`          | 3       | 2       | —                                                                                                    |
| 139 | 0x8b  | `DisplayString`                 | 1562    | 338     | [effects.md](effects.md#the-next-six-by-use)                                                         |
| 140 | 0x8c  | `CastingGlow`                   | 7       | 3       | —                                                                                                    |
| 141 | 0x8d  | `VisualSpellHit`                | 1132    | 368     | —                                                                                                    |
| 142 | 0x8e  | `Icon:Display`                  | 1875    | 593     | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 143 | 0x8f  | `Item:CreateInSlot`             | 39      | 11      | —                                                                                                    |
| 144 | 0x90  | `DisableButton`                 | 275     | 99      | —                                                                                                    |
| 145 | 0x91  | `DisableCasting`                | 243     | 110     | —                                                                                                    |
| 146 | 0x92  | `Spell:Cast`                    | 170     | 44      | —                                                                                                    |
| 147 | 0x93  | `Spell:Learn`                   | 4       | 2       | —                                                                                                    |
| 148 | 0x94  | `Spell:CastPoint`               | 2       | 2       | —                                                                                                    |
| 150 | 0x96  | `FindTraps`                     | 3       | 3       | —                                                                                                    |
| 151 | 0x97  | `ReplaceCreature`               | 87      | 87      | [effects.md](effects.md#the-four-that-were-table-only)                                               |
| 152 | 0x98  | `PlayMovie`                     | 2       | 2       | —                                                                                                    |
| 153 | 0x99  | `Overlay:Sanctuary`             | 2       | 2       | —                                                                                                    |
| 154 | 0x9a  | `Overlay:Entangle`              | 3       | 3       | —                                                                                                    |
| 155 | 0x9b  | `Overlay:MinorGlobe`            | 48      | 14      | —                                                                                                    |
| 156 | 0x9c  | `Overlay:ShieldGlobe`           | 25      | 6       | —                                                                                                    |
| 157 | 0x9d  | `Overlay:Web`                   | 4       | 4       | —                                                                                                    |
| 158 | 0x9e  | `Overlay:Grease`                | 21      | 2       | —                                                                                                    |
| 159 | 0x9f  | `MirrorImageModifier`           | 20      | 1       | —                                                                                                    |
| 161 | 0xa1  | `Cure:Panic`                    | 137     | 121     | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 162 | 0xa2  | `Cure:Hold`                     | 38      | 25      | —                                                                                                    |
| 163 | 0xa3  | `FreeAction`                    | 36      | 23      | —                                                                                                    |
| 164 | 0xa4  | `Cure:Intoxication`             | 54      | 22      | —                                                                                                    |
| 165 | 0xa5  | `PauseTarget`                   | 90      | 16      | —                                                                                                    |
| 166 | 0xa6  | `MagicResistanceModifier`       | 118     | 82      | —                                                                                                    |
| 167 | 0xa7  | `MissileHitModifier`            | 2       | 2       | —                                                                                                    |
| 168 | 0xa8  | `RemoveCreature`                | 8       | 8       | —                                                                                                    |
| 169 | 0xa9  | `Icon:Disable`                  | 870     | 137     | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 170 | 0xaa  | `DamageAnimation`               | 4       | 4       | —                                                                                                    |
| 171 | 0xab  | `Spell:Add`                     | 180     | 41      | [effects.md](effects.md#the-next-eight-the-tail-of-the-actionable-list)                              |
| 172 | 0xac  | `Spell:Remove`                  | 1011    | 66      | —                                                                                                    |
| 173 | 0xad  | `PoisonResistanceModifier`      | 104     | 104     | —                                                                                                    |
| 174 | 0xae  | `PlaySound`                     | 3040    | 727     | [effects.md](effects.md#the-next-six-by-use)                                                         |
| 175 | 0xaf  | `State:Hold`                    | 42      | 16      | —                                                                                                    |
| 176 | 0xb0  | `MovementRateModifier2`         | 24      | 15      | —                                                                                                    |
| 177 | 0xb1  | `ApplyEffect`                   | 1556    | 210     | [effects.md](effects.md#applyeffect--the-state-machine-effectqueuecpp1127)                           |
| 180 | 0xb4  | `CantUseItem`                   | 52      | 6       | —                                                                                                    |
| 181 | 0xb5  | `CantUseItemType`               | 22      | 2       | —                                                                                                    |
| 184 | 0xb8  | `DontJumpModifier`              | 3       | 3       | —                                                                                                    |
| 185 | 0xb9  | `State:Hold2`                   | 42      | 8       | —                                                                                                    |
| 188 | 0xbc  | `AuraCleansingModifier`         | 7       | 3       | —                                                                                                    |
| 189 | 0xbd  | `CastingSpeedModifier`          | 8       | 5       | —                                                                                                    |
| 190 | 0xbe  | `AttackSpeedModifier`           | 19      | 6       | —                                                                                                    |
| 191 | 0xbf  | `CastingLevelModifier`          | 1       | 1       | —                                                                                                    |
| 192 | 0xc0  | `FindFamiliar`                  | 2       | 2       | —                                                                                                    |
| 193 | 0xc1  | `InvisibleDetection`            | 7       | 7       | —                                                                                                    |
| 197 | 0xc5  | `Bounce:Projectile`             | 186     | 6       | [effects.md](effects.md#the-next-eight-the-tail-of-the-actionable-list)                              |
| 199 | 0xc7  | `Bounce:SpellLevel`             | 9       | 1       | —                                                                                                    |
| 200 | 0xc8  | `Bounce:SpellLevelDec`          | 131     | 3       | —                                                                                                    |
| 201 | 0xc9  | `Protection:SpellLevelDec`      | 404     | 8       | —                                                                                                    |
| 204 | 0xcc  | `Protection:School`             | 111     | 11      | —                                                                                                    |
| 205 | 0xcd  | `Protection:SecondaryType`      | 23      | 3       | —                                                                                                    |
| 206 | 0xce  | `Protection:Spell`              | 2346    | 207     | —                                                                                                    |
| 207 | 0xcf  | `Bounce:Spell`                  | 7       | 2       | —                                                                                                    |
| 208 | 0xd0  | `MinimumHPModifier`             | 34      | 34      | —                                                                                                    |
| 209 | 0xd1  | `PowerWordKill`                 | 5       | 5       | —                                                                                                    |
| 210 | 0xd2  | `PowerWordStun`                 | 3       | 3       | —                                                                                                    |
| 211 | 0xd3  | `State:Imprisonment`            | 4       | 4       | —                                                                                                    |
| 212 | 0xd4  | `Cure:Imprisonment`             | 2       | 2       | —                                                                                                    |
| 213 | 0xd5  | `Maze`                          | 7       | 7       | —                                                                                                    |
| 214 | 0xd6  | `CastFromList`                  | 3       | 3       | —                                                                                                    |
| 215 | 0xd7  | `PlayVisualEffect`              | 2095    | 642     | [effects.md](effects.md#playvisualeffect-opcode-215)                                                 |
| 216 | 0xd8  | `LevelDrainModifier`            | 15      | 14      | —                                                                                                    |
| 217 | 0xd9  | `PowerWordSleep`                | 1       | 1       | —                                                                                                    |
| 218 | 0xda  | `StoneskinModifier`             | 34      | 6       | —                                                                                                    |
| 219 | 0xdb  | `ACVsCreatureType`              | 248     | 12      | —                                                                                                    |
| 220 | 0xdc  | `DispelSchool`                  | 14      | 14      | —                                                                                                    |
| 221 | 0xdd  | `DispelSecondaryType`           | 24      | 19      | —                                                                                                    |
| 222 | 0xde  | `RandomTeleport`                | 4       | 4       | —                                                                                                    |
| 224 | 0xe0  | `Cure:LevelDrain`               | 9       | 9       | —                                                                                                    |
| 225 | 0xe1  | `Reveal:Magic`                  | 1       | 1       | —                                                                                                    |
| 226 | 0xe2  | `Protection:SecondaryTypeDec`   | 10      | 1       | —                                                                                                    |
| 230 | 0xe6  | `DispelSecondaryTypeOne`        | 19      | 5       | —                                                                                                    |
| 231 | 0xe7  | `TimeStop`                      | 7       | 7       | —                                                                                                    |
| 232 | 0xe8  | `CastSpellOnCondition`          | 28      | 27      | —                                                                                                    |
| 233 | 0xe9  | `Proficiency`                   | 403     | 68      | —                                                                                                    |
| 234 | 0xea  | `CreateContingency`             | 4       | 2       | —                                                                                                    |
| 235 | 0xeb  | `WingBuffet`                    | 22      | 21      | —                                                                                                    |
| 236 | 0xec  | `ProjectImage`                  | 22      | 4       | —                                                                                                    |
| 238 | 0xee  | `Disintegrate`                  | 12      | 12      | —                                                                                                    |
| 239 | 0xef  | `Farsee`                        | 34      | 2       | —                                                                                                    |
| 240 | 0xf0  | `Icon:Remove`                   | 485     | 102     | [effects.md](effects.md#the-next-six-by-use)                                                         |
| 241 | 0xf1  | `ControlCreature`               | 14      | 1       | —                                                                                                    |
| 242 | 0xf2  | `Cure:Confusion`                | 14      | 14      | —                                                                                                    |
| 243 | 0xf3  | `DrainItems`                    | 2       | 2       | —                                                                                                    |
| 244 | 0xf4  | `DrainSpells`                   | 7       | 3       | —                                                                                                    |
| 247 | 0xf7  | `BerserkStage2Modifier`         | 2       | 2       | —                                                                                                    |
| 248 | 0xf8  | `SetMeleeEffect`                | 48      | 19      | —                                                                                                    |
| 249 | 0xf9  | `SetRangedEffect`               | 25      | 9       | —                                                                                                    |
| 250 | 0xfa  | `DamageLuckModifier`            | 15      | 4       | —                                                                                                    |
| 251 | 0xfb  | `ChangeBardSong`                | 6       | 6       | —                                                                                                    |
| 252 | 0xfc  | `SetTrap`                       | 5       | 5       | —                                                                                                    |
| 253 | 0xfd  | `SetMapNote`                    | 5       | 5       | —                                                                                                    |
| 254 | 0xfe  | `RemoveMapNote`                 | 10      | 5       | —                                                                                                    |
| 255 | 0xff  | `Item:CreateDays`               | 6       | 6       | —                                                                                                    |
| 257 | 0x101 | `Sequencer:Create`              | 3       | 3       | —                                                                                                    |
| 258 | 0x102 | `Sequencer:Activate`            | 3       | 3       | —                                                                                                    |
| 259 | 0x103 | `SpellTrap`                     | 18      | 2       | —                                                                                                    |
| 260 | 0x104 | `*Crash*`                       | 3       | 3       | —                                                                                                    |
| 261 | 0x105 | `RestoreSpells`                 | 10      | 2       | —                                                                                                    |
| 263 | 0x107 | `BackstabModifier`              | 2       | 2       | —                                                                                                    |
| 264 | 0x108 | `DropWeapon`                    | 1       | 1       | —                                                                                                    |
| 265 | 0x109 | `ModifyGlobalVariable`          | 33      | 18      | —                                                                                                    |
| 267 | 0x10b | `Protection:String`             | 2275    | 225     | —                                                                                                    |
| 268 | 0x10c | `ExploreModifier`               | 3       | 3       | —                                                                                                    |
| 269 | 0x10d | `ScreenShake`                   | 14      | 14      | —                                                                                                    |
| 270 | 0x10e | `Cure:CasterHold`               | 1       | 1       | —                                                                                                    |
| 271 | 0x10f | `SummonDisable`                 | 3       | 3       | —                                                                                                    |
| 272 | 0x110 | `ApplyEffectRepeat`             | 10      | 10      | —                                                                                                    |
| 273 | 0x111 | `RemoveProjectile`              | 7       | 6       | —                                                                                                    |
| 275 | 0x113 | `HideInShadowsModifier`         | 13      | 13      | —                                                                                                    |
| 276 | 0x114 | `DetectIllusionsModifier`       | 5       | 5       | —                                                                                                    |
| 277 | 0x115 | `SetTrapsModifier`              | 5       | 5       | —                                                                                                    |
| 278 | 0x116 | `ToHitBonusModifier`            | 15      | 10      | —                                                                                                    |
| 280 | 0x118 | `ForceSurgeModifier`            | 4       | 4       | —                                                                                                    |
| 281 | 0x119 | `WildSurgeModifier`             | 10      | 6       | —                                                                                                    |
| 282 | 0x11a | `ScriptingState`                | 392     | 64      | —                                                                                                    |
| 283 | 0x11b | `ApplyEffectCurse`              | 23      | 8       | —                                                                                                    |
| 284 | 0x11c | `MeleeHitModifier`              | 1       | 1       | —                                                                                                    |
| 285 | 0x11d | `MeleeDamageModifier`           | 1       | 1       | —                                                                                                    |
| 286 | 0x11e | `MissileDamageModifier`         | 1       | 1       | —                                                                                                    |
| 287 | 0x11f | `NoCircleState`                 | 5       | 5       | —                                                                                                    |
| 288 | 0x120 | `FistHitModifier`               | 1       | 1       | —                                                                                                    |
| 289 | 0x121 | `FistDamageModifier`            | 2       | 2       | —                                                                                                    |
| 290 | 0x122 | `TitleModifier`                 | 3       | 2       | —                                                                                                    |
| 291 | 0x123 | `DisableOverlay`                | 8       | 8       | —                                                                                                    |
| 292 | 0x124 | `Protection:Backstab`           | 20      | 20      | —                                                                                                    |
| 293 | 0x125 | `OffscreenAIModifier`           | 1       | 1       | —                                                                                                    |
| 294 | 0x126 | `ExistanceDelayModifier`        | 1       | 1       | —                                                                                                    |
| 295 | 0x127 | `DisableChunk`                  | 5       | 5       | —                                                                                                    |
| 296 | 0x128 | `Protection:Animation`          | 569     | 169     | —                                                                                                    |
| 297 | 0x129 | `Protection:Turn`               | 6       | 6       | —                                                                                                    |
| 298 | 0x12a | `CutScene2`                     | 1       | 1       | —                                                                                                    |
| 300 | 0x12c | `NPCBump`                       | 1       | 1       | —                                                                                                    |
| 301 | 0x12d | `CriticalHitModifier`           | 6       | 6       | —                                                                                                    |
| 302 | 0x12e | `CanUseAnyItem`                 | 1       | 1       | —                                                                                                    |
| 303 | 0x12f | `AlwaysBackstab`                | 1       | 1       | —                                                                                                    |
| 304 | 0x130 | `MassRaiseDead`                 | 1       | 1       | —                                                                                                    |
| 305 | 0x131 | `OffhandHitModifier`            | 4       | 4       | —                                                                                                    |
| 307 | 0x133 | `Reveal:Tracks`                 | 1       | 1       | —                                                                                                    |
| 309 | 0x135 | `ModifyLocalVariable`           | 13      | 13      | —                                                                                                    |
| 310 | 0x136 | `TimelessState`                 | 5       | 5       | —                                                                                                    |
| 316 | 0x13c | `MagicalRest`                   | 2       | 2       | —                                                                                                    |
| 317 | 0x13d | `State:Haste2`                  | 3       | 3       | —                                                                                                    |
| 318 | 0x13e | `Stat:SetStat`                  | 198     | 63      | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 319 | 0x13f | `Usability:ItemUsability`       | 123     | 123     | [effects.md](effects.md#the-next-eight-the-tail-of-the-actionable-list)                              |
| 321 | 0x141 | `RemoveEffectsByResource`       | 1896    | 151     | [effects.md](effects.md#removealleffectsresref-timing--opcode-321s-selector)                         |
| 324 | 0x144 | `Protection:Spell3`             | 436     | 70      | —                                                                                                    |
| 325 | 0x145 | `SaveBonus`                     | 1       | 1       | —                                                                                                    |
| 326 | 0x146 | `ApplyEffectsList`              | 89      | 20      | [effects.md](effects.md#the-four-that-were-table-only)                                               |
| 328 | 0x148 | `State:Set`                     | 1182    | 106     | [effects.md](effects.md#eight-opcodes-derived-from-the-shipped-data)                                 |
| 331 | 0x14b | `IWDEEMonsterSummoning`         | 47      | 1       | —                                                                                                    |
| 332 | 0x14c | `DamageBonusModifier2`          | 2       | 2       | —                                                                                                    |
| 337 | 0x151 | `RemoveEffect`                  | 3       | 3       | —                                                                                                    |
| 338 | 0x152 | `DisableRest`                   | 1       | 1       | —                                                                                                    |
| 341 | 0x155 | `ChangeCritical`                | 9       | 9       | —                                                                                                    |
| 342 | 0x156 | `AnimationOverrideData`         | 7       | 7       | —                                                                                                    |
| 344 | 0x158 | `EnchantmentVsCreatureType`     | 19      | 12      | —                                                                                                    |
| 345 | 0x159 | `EnchantmentBonus`              | 22      | 3       | —                                                                                                    |
| 346 | 0x15a | `SaveVsSchoolModifier`          | 20      | 1       | —                                                                                                    |
| 363 | 0x16b | `ModalStateCheck`               | 20      | 1       | —                                                                                                    |
| 365 | 0x16d | `MakeUnselectable`              | 3       | 3       | —                                                                                                    |
| 367 | 0x16f | `MinimumBaseStats`              | 12      | 12      | —                                                                                                    |

## 3. Undescribed and unused

Thirty-two of the 107 undescribed ids never occur in a shipped `SPL `/`ITM ` record on this install
— they are reachable only through scripts or other content. They are the tail of the to-do list:

```
113, 179, 182, 194, 202, 203, 223, 227,
229, 237, 245, 246, 262, 266, 274, 279,
306, 311, 312, 314, 315, 327, 329, 330,
333, 335, 336, 339, 340, 343, 347, 366
```

The other 75 are the used half of the documentation gap and carry 882 effect records between them;
they appear above with `—`, next to 192 more used ids that the grep counts as mentioned but that no
section derives. The `—` column is therefore 267 rows — "not derived", not "not described". The
split is measured, not asserted: the census test re-derives the used set and proves the 32 never
occur, so the 267-row column and the 192 mentioned-but-not-derived ids follow from the table and the
26 derived links; the 107 undescribed ids are the literal in
[`effects.coverage.test.js`](../../../tests/magic/effects.coverage.test.js), and
[`opcode-census.split.test.js`](../../../tests/magic/opcode-census.split.test.js) pins the
intersection — 76 ids, 887 records — so the three numbers cannot drift apart.

## 4. Method and what is pinned

The walk opens the install's own `chitin.key`, follows each row's BIF locator, decodes the record with
`SPLImporter`/`ITMImporter` and counts `castingFeatures` + extended-header effects for spells,
`equippingEffects` + ability effects for items. It is the same walk
[`effects.usage.bg2ee.test.js`](../../../tests/magic/effects.usage.bg2ee.test.js) uses for the two
batches of handler prose.

[`opcode-census.test.js`](../../../tests/magic/opcode-census.test.js) re-derives the table and compares
it row for row: the id set, each hex, each IDS name, each `records`/`resrefs` pair, the 4515, the 293,
the 32-id tail, and that every `derived in` link points at a section of a page that exists. A
transposed digit or a deleted opcode row fails the test rather than ageing quietly.
