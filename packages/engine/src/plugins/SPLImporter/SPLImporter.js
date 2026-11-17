// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SPLImporter/SPLImporter.cpp plugins/SPLImporter/SPLImporter.h
// Purpose: SPLImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1; target packages/core/src/formats/spl.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// The byte-level decode lives in @grb/core parseSpl; this module maps the parsed
// record onto the engine Spell/SPLExtHeader classes, mirroring SPLImporter.cpp
// GetSpell (:90–168) / GetExtHeader (:171–220). The embedded feature blocks map
// through core/FeatureBlock (the shared EFF V1 field map).

import { FX_TARGET } from "../../core/Effect.js";
import { importFeatures } from "../../core/FeatureBlock.js";
import { SpecialSpell } from "../../core/GameData.js";
import { SPLExtHeader, Spell } from "../../core/Spell.js";

/** GetExtHeader (SPLImporter.cpp:171–220) — one spell ability header. */
function importExtHeader(h, spellName, gameData) {
	const eh = new SPLExtHeader();
	eh.SpellForm = h.form;
	eh.Hostile = h.hostile; // PST uses this byte
	eh.Location = h.location;
	eh.unknown2 = h.unknown2;
	eh.memorisedIcon = h.memorisedIcon;
	eh.Target = h.target;
	// the dead/area-target hack (SPLImporter.cpp:184–191, splspec.2da)
	if (eh.Target === 1 && gameData) {
		const flags = gameData.getSpecialSpell(spellName);
		if (flags & SpecialSpell.DeadTarget) eh.Target = 3;
		else if (flags & SpecialSpell.AreaTarget) eh.Target = 4;
	}
	eh.TargetNumber = h.targetNumber || 1; // 0 → 1 (:193–195)
	eh.Range = h.range;
	eh.RequiredLevel = h.requiredLevel;
	eh.CastingTime = h.castingTime;
	eh.DiceSides = h.diceSides;
	eh.DiceThrown = h.diceThrown;
	eh.DamageBonus = h.damageBonus;
	eh.DamageType = h.damageType;
	eh.FeatureOffset = h.featureOffset;
	eh.Charges = h.charges;
	eh.ChargeDepletion = h.chargeDepletion;
	// "for some odd reasons 0 and 1 are the same" (:210–212)
	eh.ProjectileAnimation = h.projectileAnimation ? h.projectileAnimation - 1 : 0;
	eh.features = importFeatures(h.effects);
	return eh;
}

/** GetSpell (SPLImporter.cpp:90–168) — build an engine Spell from a parsed SPL. */
export function importSpell(parsed, gameData = null) {
	if (!parsed) return null;
	const spl = new Spell();
	spl.Name = parsed.name ?? "";
	spl.SpellName = parsed.spellName;
	spl.SpellNameIdentified = parsed.spellNameIdentified;
	spl.CompletionSound = parsed.completionSound;
	spl.Flags = parsed.flags;
	spl.SpellType = parsed.spellType;
	spl.ExclusionSchool = parsed.exclusionSchool;
	spl.PriestType = parsed.priestType;
	spl.CastingGraphics = parsed.castingGraphics;
	spl.unknown1 = parsed.unknown1;
	spl.PrimaryType = parsed.primaryType;
	spl.SecondaryType = parsed.secondaryType;
	spl.SpellLevel = parsed.spellLevel;
	spl.SpellbookIcon = parsed.spellbookIcon;
	spl.ExtHeaderOffset = parsed.extHeaderOffset;
	spl.FeatureBlockOffset = parsed.featureBlockOffset;
	spl.CastingFeatureOffset = parsed.castingFeatureOffset;
	spl.CastingFeatureCount = parsed.castingFeatureCount;
	spl.ext_headers = (parsed.extHeaders ?? []).map((h) => importExtHeader(h, spl.Name, gameData));
	// casting features: preset targets become self (SPLImporter.cpp:160–163)
	spl.casting_features = importFeatures(parsed.castingFeatures).map((fx) => {
		if (fx.Target === FX_TARGET.PRESET) fx.Target = FX_TARGET.SELF;
		return fx;
	});
	return spl;
}
