// SPDX-License-Identifier: GPL-2.0-or-later
// Feature-block decode mapping — the embedded EFF V1 records ITM/SPL carry
// (core readEffectV1, EFFImporter.cpp:82–100 field order) onto the engine Effect
// class. ITMImporter.cpp GetFeature / SPLImporter.cpp GetSpell read the same
// 48-byte structure; the byte decode lives in @grb/core, this is the field map.

import { Effect } from "./Effect.js";

/** One embedded feature record → engine Effect (EFF V1 fields). */
export function importFeature(record) {
	const fx = new Effect();
	fx.Opcode = record.opcode ?? 0;
	fx.Target = record.target ?? 0;
	fx.Power = record.power ?? 0;
	fx.Parameter1 = record.parameter1 ?? 0;
	fx.Parameter2 = record.parameter2 ?? 0;
	fx.TimingMode = record.timingMode ?? 0;
	fx.Resistance = record.resistance ?? 0;
	fx.Duration = record.duration ?? 0;
	fx.ProbabilityRangeMax = record.probabilityRangeMax ?? 0;
	fx.ProbabilityRangeMin = record.probabilityRangeMin ?? 0;
	fx.Resource = record.resource ?? "";
	fx.DiceThrown = record.diceThrown ?? 0;
	fx.DiceSides = record.diceSides ?? 0;
	fx.SavingThrowType = record.savingThrowType ?? 0;
	fx.SavingThrowBonus = record.savingThrowBonus ?? 0;
	fx.IsVariable = record.isVariable ?? 0;
	fx.IsSaveForHalfDamage = record.isSaveForHalfDamage ?? 0;
	return fx;
}

/** A whole feature block (array of records) → Effect[]. */
export function importFeatures(records) {
	return (records ?? []).map(importFeature);
}
