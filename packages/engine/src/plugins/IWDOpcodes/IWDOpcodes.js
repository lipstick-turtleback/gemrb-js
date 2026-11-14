// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/IWDOpcodes/IWDOpcodes.cpp
// Purpose: IWDOpcodes implementation for resource or engine plugin behavior.
// Readiness: 3% (partial)
// Priority: wave 3
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the first slice of GemRB plugins/IWDOpcodes/IWDOpcodes.cpp
// (round 434, wave 3 — partial). The IWD-specific effect opcodes:
// fx_draw_upon_holy_might (84), fx_ironskins (da), fx_cold_damage (ea),
// fx_crushing_damage (ed). These ride the Actor state/stat/damage engine + the
// OpcodeRegistry dispatch, following the FXOpcodes handler pattern.
//
// The EffectFunction signature is (Owner, target, fx) → FX_RESULT; global reads
// arrive via the ctx captured by buildIwdOpcodes. The remaining IWD handlers
// land in subsequent slices.

import { FX_RESULT } from "../../core/EffectQueue.js";
import { makeEffectDesc } from "../../core/OpcodeRegistry.js";
import { MOD_TYPE } from "../../core/Scriptable/Actor.js";
import { DAMAGE } from "../../includes/damages.js";
import { IE } from "../../includes/ie_stats.js";
import { PI } from "../../includes/opcode_params.js";

// STAT_ADD/GET/SET (EffectQueue.h:88–117) — same as the FXOpcodes slice.
const STAT_ADD = (target, stat, mod) => target.setStat(stat, target.getStat(stat) + mod, 0);
const STAT_GET = (target, stat) => target.getStat(stat);
const STAT_SET = (target, stat, mod) => target.setStat(stat, mod, 0);

/** fx_draw_upon_holy_might (IWDOpcodes.cpp:416–424) — iwd2. */
function fx_draw_upon_holy_might(_owner, target, fx) {
	if (target.setSpellState(PI.SS_HOLYMIGHT)) return FX_RESULT.NOT_APPLIED;
	STAT_ADD(target, IE.IE_STR, fx.Parameter1);
	STAT_ADD(target, IE.IE_CON, fx.Parameter1);
	STAT_ADD(target, IE.IE_DEX, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

/** fx_ironskins (IWDOpcodes.cpp:430–456) — ironskins / stoneskins (iwd2). */
function fx_ironskins(_owner, target, fx) {
	if (fx.Parameter2) {
		// ironskins
		const tmp = STAT_GET(target, IE.IE_STONESKINS);
		if (fx.Parameter1 > tmp) STAT_SET(target, IE.IE_STONESKINS, fx.Parameter1);
		target.setSpellState(PI.SS_IRONSKIN);
		target.addPortraitIcon(PI.IRONSKIN);
		return FX_RESULT.APPLIED;
	}
	// stoneskins (iwd2)
	if (fx.FirstApply) {
		let tmp = fx.CasterLevel * 10;
		if (tmp > 150) tmp = 150;
		fx.Parameter3 = tmp;
	}
	if (!fx.Parameter3) return FX_RESULT.NOT_APPLIED;
	if (target.setSpellState(PI.SS_STONESKIN)) return FX_RESULT.NOT_APPLIED;
	target.setGradient?.(14);
	target.addPortraitIcon(PI.STONESKIN_IWD);
	return FX_RESULT.APPLIED;
}

/** fx_cold_damage (IWDOpcodes.cpp:474–478). */
function fx_cold_damage(owner, target, fx) {
	target.damage(
		fx.Parameter1,
		DAMAGE.DAMAGE_COLD,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_crushing_damage (IWDOpcodes.cpp:518–522). */
function fx_crushing_damage(owner, target, fx) {
	target.damage(
		fx.Parameter1,
		DAMAGE.DAMAGE_CRUSHING,
		owner,
		MOD_TYPE.ADDITIVE,
		fx.IsVariable,
		fx.SavingThrowType,
	);
	return FX_RESULT.NOT_APPLIED;
}

/** buildIwdOpcodes(ctx) — the EffectDesc registration table for this slice. */
export function buildIwdOpcodes(ctx = {}) {
	const c = { ...ctx };
	const wrap = (fn) => (owner, target, fx) => fn(owner, target, fx, c);
	return [
		makeEffectDesc("DrawUponHolyMight", wrap(fx_draw_upon_holy_might), 0, 0x84),
		makeEffectDesc("IronSkins", wrap(fx_ironskins), 0, 0xda),
		makeEffectDesc("ColdDamage", wrap(fx_cold_damage), 0, 0xea),
		makeEffectDesc("CrushingDamage", wrap(fx_crushing_damage), 0, 0xed),
	];
}
