// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PSTOpcodes/PSTOpcodes.cpp
// Purpose: PSTOpcodes implementation for resource or engine plugin behavior.
// Readiness: 80% (partial)
// Priority: wave 3
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the first slice of GemRB plugins/PSTOpcodes/PSTOpcodes.cpp
// (round 433, wave 3 — partial). The PST-specific effect opcodes: fx_bless (82),
// fx_curse (cb), fx_embalm (ce). These ride the Actor state/stat engine + the
// OpcodeRegistry dispatch, following the FXOpcodes handler pattern.
//
// The EffectFunction signature is (Owner, target, fx) → FX_RESULT; global reads
// arrive via the ctx captured by buildPstOpcodes (the 3-arg dispatch is kept).
// The remaining PST handlers land in subsequent slices.

import { ScriptableType } from "../../core/Core.js";
import { FX_DURATION } from "../../core/Effect.js";
import { BASE_ADD, FX_RESULT, STAT_ADD, STAT_SET, STAT_SUB } from "../../core/EffectQueue.js";
import { GFFlags } from "../../core/globals.js";
import { ieStrRef } from "../../core/ie_types.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { EFFECT_FLAGS, makeEffectDesc } from "../../core/OpcodeRegistry.js";
import { RGBModifier } from "../../core/Palette.js";
import { Color, ColorBlack } from "../../core/RGBAColor.js";
import { MOD_TYPE } from "../../core/Scriptable/Actor.js";
import { STRING_FLAGS } from "../../core/StringMgr.js";
import { IE } from "../../includes/ie_stats.js";

/** fx_bless (PSTOpcodes.cpp:1027–1048) — the PST-modified Bless. */
function fx_bless(_owner, target, fx) {
	if (target.stateGet(IE.STATE_BLESS)) return FX_RESULT.NOT_APPLIED; // non-cumulative
	target.setColorMod?.(255, RGBModifier.ADD, 0x18, new Color(0xc8, 0xc8, 0xc8, 0));
	target.stateSet(IE.STATE_BLESS);
	target.ToHit.HandleFxBonus(-(fx.Parameter1 | 0), fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	STAT_SUB(target, IE.IE_SAVEVSDEATH, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSWANDS, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSPOLY, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSBREATH, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSSPELL, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

/** fx_curse (PSTOpcodes.cpp:1050–1071). */
function fx_curse(_owner, target, fx) {
	if (target.stateGet(IE.STATE_PST_CURSE)) return FX_RESULT.NOT_APPLIED; // non-cumulative
	target.stateSet(IE.STATE_PST_CURSE);
	target.ToHit.HandleFxBonus(-(fx.Parameter1 | 0), fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	STAT_SUB(target, IE.IE_SAVEVSDEATH, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSWANDS, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSPOLY, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSBREATH, fx.Parameter1);
	STAT_SUB(target, IE.IE_SAVEVSSPELL, fx.Parameter1);
	return FX_RESULT.APPLIED;
}

/** fx_embalm (PSTOpcodes.cpp:1119–1141) — PST healing with an AC bonus. */
function fx_embalm(_owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_EMBALM)) return FX_RESULT.NOT_APPLIED; // non-cumulative
	target.stateSet(IE.STATE_EMBALM);
	if (!fx.Parameter1) {
		fx.Parameter1 = fx.Parameter2 ? fx.CasterLevel * 2 : ctx.roll(1, 6, 1);
	}
	STAT_ADD(target, IE.IE_MAXHITPOINTS, fx.Parameter1);
	BASE_ADD(target, IE.IE_HITPOINTS, fx.Parameter1);
	target.AC.HandleFxBonus(fx.Parameter2 ? 2 : 1, fx.TimingMode === FX_DURATION.INSTANT_PERMANENT);
	return FX_RESULT.APPLIED;
}

/** fx_iron_fist (PSTOpcodes.cpp:1156–1168). */
function fx_iron_fist(_owner, target, fx) {
	let toHitBonus = 3;
	let damageBonus = 6;
	if (fx.Parameter2 !== 0) {
		toHitBonus = fx.Parameter1 & 0xffff;
		damageBonus = fx.Parameter1 >>> 16;
	}
	STAT_ADD(target, IE.IE_FISTHIT, toHitBonus);
	STAT_ADD(target, IE.IE_FISTDAMAGE, damageBonus);
	return FX_RESULT.APPLIED;
}

/** fx_set_status (PSTOpcodes.cpp:119–137). */
function fx_set_status(_owner, target, fx) {
	if (fx.Parameter1) {
		if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) target.baseStateSet(fx.Parameter2);
		else target.stateSet(fx.Parameter2);
	} else if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT) {
		target.baseStateCure(fx.Parameter2);
	} else {
		target.stateCure(fx.Parameter2);
	}
	return FX_RESULT.PERMANENT;
}

/** fx_move_view (PSTOpcodes.cpp:1143–1151) — viewport scroll, timer injected. */
function fx_move_view(_owner, _target, fx, ctx) {
	const map = ctx.getCurrentArea?.();
	if (map) ctx.setMoveViewPort?.(fx.Pos, fx.Parameter1, true);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_stop_all_action (PSTOpcodes.cpp:1142–1150) — time stop, game injected. */
function fx_stop_all_action(_owner, _target, fx, ctx) {
	ctx.timeStop?.(null, fx.Parameter2 ? 0 : 0xffffffff);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_retreat_from (PSTOpcodes.cpp:88–113) — run/walk away from the owner. */
function fx_retreat_from(owner, target, fx) {
	if (!owner) return FX_RESULT.NOT_APPLIED;
	if (!fx.Parameter3) fx.Parameter3 = 100; // distance to run
	if (fx.Parameter2 === 8) {
		target.runAwayFrom(owner.Pos, fx.Parameter3, false); // backs away, one shot
		return FX_RESULT.NOT_APPLIED;
	}
	target.runAwayFrom(owner.Pos, fx.Parameter3, true);
	if (fx.Parameter2 !== 7) target.setRunFlags?.(128 /* IF_RUNNING */);
	return FX_RESULT.APPLIED;
}

/** fx_transfer_hp (PSTOpcodes.cpp:321–373) — blood bridge HP transfer/swap. */
function fx_transfer_hp(owner, target, fx, ctx) {
	if (owner.Type !== ScriptableType.ST_ACTOR) return FX_RESULT.NOT_APPLIED;
	const caster = ctx.getCasterObject?.() ?? owner;
	if (caster === target || !caster || !target) return FX_RESULT.NOT_APPLIED;
	if (fx.IsVariable) {
		fx.Parameter1 += fx.CasterLevel;
		fx.IsVariable = 0;
	}
	let receiver;
	let donor;
	switch (fx.Parameter2) {
		case 3:
		case 0:
			receiver = target;
			donor = caster;
			break;
		case 4:
		case 1:
			receiver = caster;
			donor = target;
			break;
		case 2: {
			// swap HP, then fall through to the NOT_APPLIED return.
			const a = caster.getBase(IE.IE_HITPOINTS);
			const b = target.getBase(IE.IE_HITPOINTS);
			caster.setBase(IE.IE_HITPOINTS, b);
			target.setBase(IE.IE_HITPOINTS, a);
			return FX_RESULT.NOT_APPLIED;
		}
		default:
			return FX_RESULT.NOT_APPLIED;
	}
	let damage = receiver.getStat(IE.IE_MAXHITPOINTS) - receiver.getStat(IE.IE_HITPOINTS);
	if (damage > (fx.Parameter1 | 0)) damage = fx.Parameter1 | 0;
	if (damage) {
		damage = donor.damage(damage, fx.Parameter2, caster, MOD_TYPE.ADDITIVE, fx.SavingThrowType);
		receiver.newBase(IE.IE_HITPOINTS, damage, MOD_TYPE.ADDITIVE);
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_flash_screen (PSTOpcodes.cpp:375–384) — window-manager fade, injected. */
function fx_flash_screen(_owner, _target, fx, ctx) {
	const p1 = fx.Parameter1 >>> 0;
	const c = new Color(p1 & 0xff, (p1 >>> 8) & 0xff, (p1 >>> 16) & 0xff, 0xff);
	ctx.setFadeColor?.(c);
	ctx.setFadeFromColor?.(2); // needs to be at least 2 for any effect
	return FX_RESULT.NOT_APPLIED;
}

/**
 * ColorBoundInfringed (PSTOpcodes.cpp:431–445) — which bound the current screen tint has left.
 * Upstream's own note: not the usual luminance (ITU-R BT.601) but r*77 + b*154 + g*25, so the
 * b/g terms are swapped. 0 = inside the bounds, 1 = below the minimum, 2 = above the maximum.
 */
function colorBoundInfringed(cur, tintMin, tintMax) {
	const zip = (c) => c.r * 77 + c.b * 154 + c.g * 25;
	if (zip(cur) >= zip(tintMin)) return zip(cur) <= zip(tintMax) ? 0 : 2;
	return 1;
}

/**
 * fx_tint_screen (PSTOpcodes.cpp:447–597, opcode 0xc3 "TintScreen", EFFECT_NO_ACTOR) — PST's
 * screen-fade machine. It never tints actors despite the name: it walks the window manager's
 * FadeColor toward Parameter1 in constant steps, then drives GlobalTimer's two fade counters per
 * Parameter2 mode. Upstream only ever used modes 1 and 5 (the c3 user list at :390–428).
 *
 * All the reachable state is injected, because none of it lives in an actor: `getFadeColor` /
 * `setFadeColor` / `addFadeColor` are WindowManager::FadeColor, the two `setFade*Color` seams are
 * GlobalTimer, `playScreenAction` is AudioPlayback::Play(ref, ScreenAction, Hits), and
 * `hasFeature` answers GFFlags.HAS_EE_EFFECTS. A missing seam logs (rule 12) instead of silently
 * doing nothing.
 */
function fx_tint_screen(_owner, _target, fx, ctx) {
	if (!ctx.getFadeColor || !ctx.setFadeColor || !ctx.addFadeColor) {
		Log(LogLevel.ERROR, "PSTOpcodes", "fx_tint_screen: missing WindowManager FadeColor seams");
		return FX_RESULT.NOT_APPLIED;
	}
	let fadeColor = Color.fromABGR((fx.Parameter1 >>> 0) & 0xffffffff); // usually gray
	const type = fx.Parameter2 >>> 0;
	if (!ctx.hasFeature(GFFlags.HAS_EE_EFFECTS)) {
		// Upstream keeps this on purpose: the game fades to a darker tint than the light gray most
		// spells pass, so the colour is forced black with a half alpha until real tinting arrives.
		fadeColor = new Color(ColorBlack.r, ColorBlack.g, ColorBlack.b, 0x80);
	}

	let tintMin = new Color(0, 0, 0, 0);
	let tintMax = new Color(0, 0, 0, 0);
	const tintNone = new Color(0, 0, 0, 0);
	let step = new Color(0, 0, 0, 0);
	if (type & 8) {
		tintMin = ColorBlack;
		tintMax = tintNone;
		step = fadeColor;
		if (type & 1) {
			// step becomes the negated Parameter1 components, i.e. it walks the other way
			step = new Color(step.r, step.g, step.b, step.a);
			step.imul(-1);
		}
	} else {
		// ensure the step stays constant
		let initialTint;
		if (fx.FirstApply) {
			initialTint = ctx.getFadeColor(); // current global lighting
			fx.Parameter4 = (fx.Duration - ctx.getGameTime()) >>> 0; // estimate the amount of steps
			fx.Parameter5 = initialTint.packed();
			fx.Parameter3 = fx.Parameter4;
		} else {
			initialTint = new Color(fx.Parameter5 >>> 0);
		}
		tintMin = initialTint;
		tintMax = fadeColor;
		const div = fx.IsVariable === 0 ? fx.Parameter4 : fx.IsVariable;
		// Upstream divides by `div` with no guard; a zero divisor is avoided here because JS would
		// yield Infinity/NaN instead of the C++ division-by-zero the caller never intended.
		step = div === 0 ? tintNone : fadeColor.sub(initialTint).div(div);
	}

	// Only update the colour during the initial fade-in; the fade code overwrites alpha anyway.
	if (fx.Parameter3 && colorBoundInfringed(ctx.getFadeColor().add(step), tintMin, tintMax) === 0) {
		ctx.addFadeColor(step);
		fx.Parameter3 = (fx.Parameter3 - 1) >>> 0;
	}
	if (fx.FirstApply) ctx.playScreenAction?.(fx.Resource);

	// Only some types actually use the duration, the rest are permanent.
	const fromTime = ctx.defaultTicksPerSec();
	const toTime = fromTime;
	const fadeTo = (count, factor = 1) => ctx.setFadeToColor?.(count, factor);
	const fadeFrom = (count, factor = 1) => ctx.setFadeFromColor?.(count, factor);

	// NOTE: upstream does not really treat type as a bit field; the original only used 1 and 5.
	switch (type) {
		case 0:
		case 1: // quick fade light→dark, then quick fade back to light
			// order matters: SetFadeToColor resets fadeFromCounter
			fadeTo(toTime, 2);
			fadeFrom(fromTime, 2);
			return FX_RESULT.NOT_APPLIED;
		case 2:
		case 3: // quick fade light→dark, then instant light
			fadeTo(toTime, 2);
			fadeFrom(1, 2);
			return FX_RESULT.NOT_APPLIED;
		case 4:
		case 5:
		case 6:
		case 7: // fade light→target over the duration, then back to light
			if (fx.FirstApply) {
				fadeTo(toTime, 2);
				fx.Parameter6 = (toTime + 1) >>> 0;
				fx.Duration = (fx.Duration + toTime) >>> 0;
			} else if (fx.Parameter6 !== 0) {
				fx.Parameter6 = (fx.Parameter6 - 1) >>> 0;
				fx.Duration = (fx.Duration + 1) >>> 0;
			}
			// hold the colour once the fade-in is done
			if (!fx.Parameter6) {
				ctx.setFadeColor(fadeColor);
				if (fx.Duration === ctx.getGameTime()) fadeFrom(fromTime, 2);
			}
			break;
		case 8: // no effect
			return FX_RESULT.NOT_APPLIED;
		case 9: // very fast light→black→light: instant inverted RGB for the effect's duration
			ctx.setFadeColor(ColorBlack);
			fadeTo(Math.trunc(ctx.defaultTicksPerSec() / 2));
			fadeFrom(Math.trunc(ctx.defaultTicksPerSec() / 2));
			return FX_RESULT.NOT_APPLIED;
		case 10: // instant black for the effect's duration, then instant light
			ctx.setFadeColor(ColorBlack);
			if (fx.FirstApply) fadeTo(1);
			fadeFrom(1);
			break;
		case 100: // keep the starting global lighting for the given duration
			ctx.setFadeColor(tintNone);
			break;
		case 101: // jump to Parameter1, fade back to the starting lighting on expiry
			fadeTo(1);
			// a permanent duration never terminates on its own unless Parameter1 IS the starting lighting
			if (fx.TimingMode === FX_DURATION.INSTANT_PERMANENT && !tintMax.equals(tintNone)) {
				return FX_RESULT.NOT_APPLIED;
			}
			// about to expire
			if (fx.Duration === ctx.getGameTime()) fadeFrom(ctx.defaultTicksPerSec());
			break;
		case 200: // meant to fade back to the starting lighting, but just kills it
			fadeTo(1);
			fadeFrom(1);
			return FX_RESULT.NOT_APPLIED;
		default:
			Log(
				LogLevel.ERROR,
				"PSTOpcodes",
				"fx_tint_screen: Unknown type passed: {} through {} by {}!",
				type,
				fx.SourceRef,
				fx.CasterID,
			);
			return FX_RESULT.NOT_APPLIED;
	}
	return FX_RESULT.APPLIED;
}

/** fx_special_effect (PSTOpcodes.cpp:602–625) — cast a special projectile spell. */
function fx_special_effect(owner, target, fx) {
	switch (fx.Parameter2) {
		case 0:
			fx.Resource = "ADDER"; // adder's kiss
			break;
		case 1:
			fx.Resource = "BALL"; // ball lightning
			break;
		case 2:
			fx.Resource = "RDEAD"; // raise dead
			break;
	}
	const oldSpellResRef = owner.SpellResRef;
	// flags: no deplete, instant, no interrupt.
	owner.directlyCastSpell?.(target, fx.Resource, fx.CasterLevel, true, false);
	owner.setSpellResRef?.(oldSpellResRef);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_prayer (PSTOpcodes.cpp:573–600) — bless/curse all in range by alignment. */
function fx_prayer(owner, target, fx, ctx) {
	let ea = target.getStat(IE.IE_EA);
	let type;
	if (ea > IE.EA_EVILCUTOFF) type = 1;
	else if (ea < IE.EA_GOODCUTOFF) type = 0;
	else return FX_RESULT.NOT_APPLIED; // neutral
	const map = target.getCurrentArea();
	let i = map.getActorCount(true);
	while (i--) {
		const tar = map.getActor(i, true);
		ea = tar.getStat(IE.IE_EA);
		if (ea > IE.EA_EVILCUTOFF) type ^= 1;
		else if (ea > IE.EA_GOODCUTOFF) continue;
		// not a real perma effect — apply now, never resisted.
		const newfx = ctx.createEffect(
			type ? "Curse" : "Bless",
			fx.Parameter1,
			fx.Parameter2,
			FX_DURATION.INSTANT_LIMITED,
		);
		newfx.Source = fx.Source;
		newfx.Duration = 60;
		ctx.applyEffect(newfx, tar, owner);
	}
	return FX_RESULT.APPLIED;
}

/** fx_hostile_image (PSTOpcodes.cpp:1170–1174) — not implemented upstream. */
function fx_hostile_image(_owner, _target, _fx) {
	Log(LogLevel.ERROR, "PSTOpcodes", "fx_hostile_image: not implemented! Source: {}", _fx.Source); // PSTOpcodes.cpp:1172
	return FX_RESULT.NOT_APPLIED;
}

/** fx_jumble_curse (PSTOpcodes.cpp:660–686) — hiccup + spell failure. */
function fx_jumble_curse(_owner, target, fx, ctx) {
	if (target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	const game = ctx.getGame();
	// do a hiccup every 75th refresh.
	if (Math.floor(fx.Parameter3 / 75) !== Math.floor(fx.Parameter4 / 75)) {
		let tmp = fx.Parameter1;
		if (!tmp) tmp = ieStrRef.PST_HICCUP;
		const tmpstr = ctx.getString(tmp, STRING_FLAGS.SPEECH | STRING_FLAGS.SOUND);
		target.overHead.setText(tmpstr);
		target.getHit?.();
	}
	fx.Parameter4 = fx.Parameter3;
	fx.Parameter3 = game.gameTime; // Game::GameTime
	STAT_SET(target, IE.IE_DEADMAGIC, 1);
	STAT_SET(target, IE.IE_SPELLFAILUREMAGE, 100);
	STAT_SET(target, IE.IE_SPELLFAILUREPRIEST, 100);
	STAT_SET(target, IE.IE_SPELLFAILUREINNATE, 100);
	return FX_RESULT.APPLIED;
}

/** fx_speak_with_dead (PSTOpcodes.cpp:688–700). */
function fx_speak_with_dead(_owner, target, fx, ctx) {
	if (!target.stateGet(IE.STATE_DEAD)) return FX_RESULT.NOT_APPLIED;
	if (fx.FirstApply) fx.Parameter4 = fx.Duration - ctx.getGame().gameTime;
	if (fx.Parameter4 === 1) ctx.setVariable(target, "Speak_with_Dead", 0, "GLOBAL");
	fx.Parameter4--;
	return FX_RESULT.NOT_APPLIED;
}

/** fx_detect_evil (PSTOpcodes.cpp:702–727) — periodic color pulse in range. */
function fx_detect_evil(_owner, target, fx, ctx) {
	if (fx.FirstApply) {
		// fix duration (50 + 25/level, max 5 min), hardcoded in the original.
		ctx.convertTiming?.(fx, Math.min(50 + 25 * fx.CasterLevel, 300));
	}
	let type = fx.Parameter2;
	if (!type) type = 0x08031e0a; // alignment/evil/speed 30/range 10
	let speed = (type & 0xff00) >> 8;
	if (!speed) speed = 30;
	if (!(ctx.getGame().gameTime % speed)) {
		let color = fx.Parameter1;
		if (!color) color = 0xff00ff00; // magenta
		const newfx = ctx.createEffect(
			"Color:BriefRGB",
			color,
			speed << 16,
			FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
		);
		newfx.Target = 2; // FX_TARGET_PRESET
		ctx.affectAllInRange?.(
			target.getCurrentArea(),
			target.Pos,
			(type & 0xff000000) >>> 24,
			(type & 0xff0000) >> 16,
			(type & 0xff) * 10,
			target,
			newfx,
		);
	}
	return FX_RESULT.APPLIED;
}

/** SetRGBMod (PSTOpcodes.cpp:139–146) — static tint on a scripted animation. */
function setRGBMod(color, sca) {
	const rgb = { speed: -1, rgb: Color.fromABGR(color), type: RGBModifier.TINT };
	sca.alterPalette(rgb);
}

/** fx_play_bam_blended (PSTOpcodes.cpp:148–190) — blended BAM VVC. */
function fx_play_bam_blended(owner, target, fx, ctx) {
	const src = owner || target;
	if (!src) return FX_RESULT.NOT_APPLIED;
	const area = src.getCurrentArea();
	if (!area) return FX_RESULT.APPLIED;
	const sca = ctx.getScriptedAnimation(fx.Resource, true);
	if (!sca) return FX_RESULT.NOT_APPLIED;
	sca.setBlend();
	// transparency based on the original palette.
	if (fx.Parameter1) setRGBMod(fx.Parameter1, sca);
	const playonce = !(fx.TimingMode === FX_DURATION.INSTANT_LIMITED && fx.Parameter2 & 1);
	if (playonce) sca.playOnce();
	else sca.setDefaultDuration(fx.Duration - ctx.getGame().Ticks);
	// convert it to an area VVC.
	if (!target) fx.Parameter2 |= 2;
	if (fx.Parameter2 & 2) {
		sca.setPos(fx.Pos);
		area.addVVCell(sca);
	} else {
		const twin = sca.detachTwin();
		if (twin) target.addVVCell(twin);
		target.addVVCell(sca);
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_play_bam_not_blended (PSTOpcodes.cpp:192–273) — non-blended BAM VVC. */
function fx_play_bam_not_blended(owner, target, fx, ctx) {
	const src = owner || target;
	if (!src) return FX_RESULT.NOT_APPLIED;
	const area = src.getCurrentArea();
	if (!area) return FX_RESULT.APPLIED;
	const doublehint = (fx.Parameter2 & 0x30000) === 0x30000;
	const sca = ctx.getScriptedAnimation(fx.Resource, doublehint);
	if (!sca) return FX_RESULT.NOT_APPLIED;
	switch (fx.Parameter2 & 0x300000) {
		case 0x300000: // per-pixel transparency
			sca.setBlend();
			break;
		case 0x200000: // an insane combo
			sca.setBlend();
			sca.setFade(fx.Parameter1 & 0xff, fx.DiceSides);
			break;
		case 0x100000: // per-surface transparency
			sca.setFade(fx.Parameter1 & 0xff, fx.DiceSides);
			break;
		default:
			if (fx.Parameter1) setRGBMod(fx.Parameter1, sca);
	}
	const playonce = fx.TimingMode !== FX_DURATION.INSTANT_LIMITED;
	switch (fx.Parameter2 & 0x30000) {
		case 0x20000: // foreground
			sca.ZOffset += 9999;
			sca.YOffset += 9999;
			break;
		case 0x30000: // both
			sca.ZOffset += 9999;
			sca.YOffset += 9999;
			if (sca.twin) {
				sca.twin.ZOffset -= 9999;
				sca.twin.YOffset -= 9999;
			}
			break;
		default: // background
			sca.ZOffset -= 9999;
			sca.YOffset -= 9999;
	}
	if (playonce) sca.playOnce();
	else sca.setDefaultDuration(fx.Duration - ctx.getGame().Ticks);
	const twin = sca.detachTwin();
	if (target && fx.Parameter2 & 4096) {
		if (twin) target.addVVCell(twin);
		target.addVVCell(sca);
	} else {
		// random placement works only when not sticky.
		let x = 0;
		let y = 0;
		if (fx.Parameter2 & 1) {
			const tmp = ctx.randWord();
			x = tmp & 31;
			y = (tmp >> 5) & 31;
		}
		sca.setPos(fx.Pos);
		sca.XOffset -= x;
		sca.YOffset -= y;
		if (twin) {
			twin.setPos(fx.Pos);
			twin.XOffset -= x;
			twin.YOffset -= y;
			area.addVVCell(twin);
		}
		area.addVVCell(sca);
	}
	return FX_RESULT.NOT_APPLIED;
}

/** fx_change_background (PSTOpcodes.cpp:676–684) — gemrb-specific. */
function fx_change_background(_owner, _target, fx, ctx) {
	const map = ctx.getGame().getCurrentArea?.();
	if (map) map.setBackground(fx.Resource, fx.Duration);
	return FX_RESULT.NOT_APPLIED;
}

/** fx_multiple_vvc (PSTOpcodes.cpp:628–656) — gemrb-specific VEF overlay. */
function fx_multiple_vvc(owner, _target, fx, ctx) {
	const area = owner.getCurrentArea();
	if (!area) return FX_RESULT.NOT_APPLIED;
	const vef = ctx.getVEFObject(fx.Resource, true);
	if (vef) area.addVVCell(vef);
	return FX_RESULT.NOT_APPLIED;
}

/** buildPstOpcodes(ctx) — the EffectDesc registration table for this slice. */
export function buildPstOpcodes(ctx = {}) {
	const c = {
		roll: (d, _s, adj) => (adj | 0) + d,
		createEffect: () => ({}),
		applyEffect: () => {},
		getGame: () => ({ GameTime: 0, Ticks: 0 }),
		getString: () => "",
		setVariable: () => {},
		getScriptedAnimation: () => null,
		randWord: () => 0,
		getVEFObject: () => null,
		// fx_tint_screen's screen-fade seams (WindowManager/GlobalTimer/audio, wired by the host).
		hasFeature: () => false,
		getFadeColor: () => null,
		setFadeColor: () => {},
		addFadeColor: () => {},
		setFadeToColor: () => {},
		setFadeFromColor: () => {},
		defaultTicksPerSec: () => 15,
		playScreenAction: () => {},
		...ctx,
	};
	const wrap = (fn) => (owner, target, fx) => fn(owner, target, fx, c);
	return [
		makeEffectDesc("Bless", wrap(fx_bless), 0, 0x82),
		makeEffectDesc("Curse", wrap(fx_curse), 0, 0xcb),
		makeEffectDesc("Embalm", wrap(fx_embalm), 0, 0xce),
		makeEffectDesc("IronFist", wrap(fx_iron_fist), 0, 0xd0),
		makeEffectDesc("SetStatus", wrap(fx_set_status), 0, 0xba),
		makeEffectDesc("MoveView", wrap(fx_move_view), 0, 0xcd),
		makeEffectDesc("StopAllAction", wrap(fx_stop_all_action), 0, 0xcf),
		makeEffectDesc("RetreatFrom", wrap(fx_retreat_from), 0, 0x6e),
		makeEffectDesc("TransferHP", wrap(fx_transfer_hp), 0, 0xc0),
		makeEffectDesc("TintScreen", wrap(fx_tint_screen), EFFECT_FLAGS.NO_ACTOR, 0xc3), // PSTOpcodes.cpp:77
		makeEffectDesc("FlashScreen", wrap(fx_flash_screen), 0, 0xc2),
		makeEffectDesc("SpecialEffect", wrap(fx_special_effect), 0, 0xc4),
		makeEffectDesc("Prayer", wrap(fx_prayer), 0, 0xcc),
		makeEffectDesc("HostileImage", wrap(fx_hostile_image), 0, 0xd1),
		makeEffectDesc("JumbleCurse", wrap(fx_jumble_curse), 0, 0xd3),
		makeEffectDesc("SpeakWithDead", wrap(fx_speak_with_dead), 0, 0xd4),
		makeEffectDesc("DetectEvil", wrap(fx_detect_evil), 0, 0xd2),
		makeEffectDesc("PlayBAM1", wrap(fx_play_bam_blended), 0, 0xbb),
		makeEffectDesc("PlayBAM2", wrap(fx_play_bam_not_blended), 0, 0xbc),
		makeEffectDesc("PlayBAM3", wrap(fx_play_bam_not_blended), 0, 0xbd),
		makeEffectDesc("PlayBAM4", wrap(fx_play_bam_not_blended), 0, 0xbe),
		makeEffectDesc("PlayBAM5", wrap(fx_play_bam_not_blended), 0, 0xbf),
		makeEffectDesc("ChangeBackground", wrap(fx_change_background), 0, 0xc7),
		makeEffectDesc("MultipleVVC", wrap(fx_multiple_vvc), 0, 0xc5),
	];
}
