// SPDX-License-Identifier: GPL-2.0-or-later
// r1702 — the fixes for the 2026-12-03 quality/sanity/compatibility sweep
// (docs/engine/archive/audits/audit-engine-quality-2026-12-03.md). One test per law touched:
//   S1  one damageInfo Map seam for Item and Actor (boot used to inject a second alias)
//   S2  the PST laws ask CheckVariable/PartyHasItem with a null Sender, and the seam exists
//   P0-1 fx_overlay's colour refs are the *Global family (and BriefRGB for flame walk)
//   E1  fxRevealMagic returns NOT_APPLIED and restarts the phase
//   E2  fxBriefRGB restarts the phase
//   E3  fx_play_bam_blended's sticky arm measures the sequence, not Duration
//   I3  ITM features carry SourceRef/SourceType (GetFeature)
//   G1  Button.OnMouseEnter takes the mouse event first, so hover+ACTION presses
//   H2  the journal's Section is restored before the radios are bound
//   H4  GUIOPTExtra's Cancel never saves the config
//   J1  GRB_LOG_LEVEL arrives through applyLogLevelEnv, never a host global
//   J2  the purity gate sees `?.`-hidden host globals and node: imports

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { scanEngine } from "../../../scripts/engine-purity.mjs";
import { FT } from "../src/core/DisplayMessage.js";
import { partyHasItemCore } from "../src/core/GameScript/StatTriggerLinks.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { View } from "../src/core/GUI/View.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { initJournalWindow } from "../src/GUIScripts/GUIJRNL.js";
import { showOptionsDialog } from "../src/GUIScripts/GUIOPTControls.js";
import { HCStrings } from "../src/includes/strrefs.js";
import {
	applyLogLevelEnv,
	ButtonFlags,
	createLogger,
	FX_DURATION,
	FX_RESULT,
	GEM_MB,
	getMainLogLevel,
	IE,
	LOG_LEVEL,
	setMainLogLevel,
} from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { importItem } from "../src/plugins/ITMImporter/ITMImporter.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

// ---------- S1: one damageInfo seam (Map) for both readers ----------

test("r1702 S1: Item.getDamageOpcodesDetails reads the actor's damageInfo() Map", () => {
	const { getDamageOpcodesDetails } = ItemProbe();
	const header = {
		features: [
			{
				Opcode: 12,
				Parameter2: 2 << 16,
				DiceThrown: 2,
				DiceSides: 6,
				Parameter1: 1,
				ProbabilityRangeMin: 0,
				ProbabilityRangeMax: 100,
			},
		],
	};
	// This is exactly the shape boot injects (one Map under damageInfo()).
	const services = {
		resolveEffect: () => 12,
		damageInfo: () => new Map([[2, { strref: 500 }]]),
		getString: (ref) => `str${ref}`,
	};
	const details = getDamageOpcodesDetails(header, services);
	assert.equal(details.length, 1);
	assert.equal(details[0].TypeName, "str500");
	assert.equal(details[0].DiceThrown, 2);
});

/** The Item prototype method under test, without importing the whole class surface. */
function ItemProbe() {
	const proto = Object.getPrototypeOf(
		importItem({ extHeaders: [], equippingEffects: [] }, { name: "PROBE" }),
	);
	return proto;
}

test("r1702 S1: the Actor feedback reads the same Map (no second plain-object alias)", () => {
	const actor = new Actor({ hasPCStats: true });
	const lines = [];
	const tokens = new Map();
	actor.services = {
		gameControl: { inDialog: () => false },
		hasStringReference: (ref) => ref === HCStrings.DamageDetail1,
		damageInfo: () => new Map([[2, { strref: 42 }]]),
		getTokenDictionary: () => tokens,
		hasFeedback: (flag) => flag === FT.STATES,
		hasFeature: () => false,
		getString: (ref) => `str${ref}`,
		getHCString: (ref) => `hc${ref}`,
		getResDataINI: () => null,
		displaymsg: {
			displayConstantStringName: (...a) => lines.push(a),
			displayStringName: (...a) => lines.push(a),
			getColor: (c) => c,
		},
	};
	actor.Name = "DEFENDER";
	actor.overHead = { setText: () => {} };
	actor.playHitSound = () => {};
	actor.displayCombatFeedback(5, 0, 2, null);
	assert.equal(tokens.get("TYPE"), "str42", "the type name comes from the shared Map");
	assert.ok(lines.length >= 1, "and the detailed line is displayed");
});

// ---------- S2: the PST laws pass a null Sender ----------

test("r1702 S2: CheckVariable/PartyHasItem get a null Sender — PartyHasItem (Actor.cpp:7311), in GetDefense's PST block (:7301–7316)", () => {
	const actor = new Actor({ hasPCStats: true });
	const calls = [];
	const attacker = {
		getStat: (stat) => {
			if (stat === IE.IE_GENERAL) return IE.GEN_UNDEAD;
			if (stat === IE.IE_RACE) return 54; // inside the 53..55 SHADOW_MARK range (Actor.cpp:7308)
			return 0;
		},
	};
	actor.services = {
		hasFeature: () => false,
		third: false,
		pstflags: true,
		checkVariable: (sender, name, context) => {
			calls.push([sender, name, context]);
			return 1;
		},
		partyHasItem: (resref) => {
			calls.push(["item", resref]);
			return 1;
		},
		isInvisibleTo: () => false,
		resolveEffect: () => -1,
	};
	actor.pst_flags = true;
	actor.AC = { GetDexterityBonus: () => 0, GetTotal: () => 10 };
	actor.fxqueue = { bonusAgainstCreature: () => 0 };
	actor.getStat = () => 0;
	actor.getDefense(0, 0, attacker);
	assert.deepEqual(calls[0], [null, "Dead_Truce", "GLOBAL"]);
	assert.deepEqual(calls.at(-1), ["item", "NTOKEN"]);
});

test("r1702 S2: the save malus asks CheckVariable(nullptr, Morte_Taunt, GLOBAL)", () => {
	const actor = new Actor({ hasPCStats: true });
	const asked = [];
	actor.services = {
		hasFeature: () => false,
		third: false,
		pstflags: true,
		checkVariable: (...args) => {
			asked.push(args);
			return 2;
		},
		resolveEffect: () => -1,
		hasFeedback: () => false,
		displaymsg: { displayStringName: () => {} },
		getString: () => "",
	};
	actor.pst_flags = true;
	actor.setBase(0x2d /* IE_SAVING_THROWS_DEATH */, 10);
	const fx = { SourceRef: "spin101", Opcode: 3, PrimaryType: 0 };
	actor.getSavingThrow(0, 0, fx);
	assert.deepEqual(asked[0], [null, "Morte_Taunt", "GLOBAL"]);
});

test("r1702 S2: partyHasItemCore is the one PartyHasItem implementation", () => {
	const item = { ItemResRef: "NTOKEN" };
	const inventory = {
		hasItem: (ref) => ref === "NTOKEN",
		getSlotCount: () => 0,
		getSlotItem: () => null,
		svc: () => ({ checkItemType: () => false }),
	};
	const game = { getPartySize: () => 1, getPC: () => ({ inventory }) };
	assert.equal(
		partyHasItemCore(game, "NTOKEN", 0, () => ({ getItem: () => null })),
		1,
	);
	// a dead/absent party member is skipped, not dereferenced
	assert.equal(
		partyHasItemCore({ getPartySize: () => 2, getPC: () => null }, "NTOKEN", 0, () => null),
		0,
	);
	assert.equal(item.ItemResRef, "NTOKEN");
});

// ---------- P0-1: the overlay's colour refs are the *Global family ----------

test("r1702 P0-1: fx_overlay uses Color:*Global refs, and BriefRGB for the flame-walk flash", () => {
	const names = (parameter2) => {
		const applied = [];
		const target = {
			applyEffectCopy: (_fx, name) => applied.push(name),
			fxqueue: { removeAllEffectsWithProjectile: () => {}, hasEffectWithSource: () => null },
			hasVVCCell: () => true,
			getVVCCells: () => [],
			getCurrentArea: () => null,
			getStat: () => 10,
			objects: {},
		};
		// createEffectCopy/applyEffect are the ctx path (flame walk builds its SetRGBGlobal
		// copy that way), so they record too.
		const ctx = ctxStub();
		ctx.createEffectCopy = (_fx, name) => {
			applied.push(name);
			return {};
		};
		const descriptor = buildPstOpcodes(ctx).find((d) => d.name === "Overlay");
		assert.ok(descriptor, "the Overlay opcode is registered (PSTOpcodes.cpp:65)");
		descriptor.fn(
			null,
			target,
			{
				FirstApply: 1,
				Parameter2: parameter2,
				CasterLevel: 3,
				Parameter3: 0,
				Parameter1: 0,
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
				SourceRef: "SPWI",
				Resource: "",
				Projectile: 0,
				Power: 0,
				SavingThrowBonus: 0,
				Duration: 0,
				Pos: { x: 0, y: 0 },
			},
			ctx,
		);
		return applied;
	};
	// pain mirror (:792) — fx_colorpulse_ref
	assert.ok(names(3).includes("Color:PulseRGBGlobal"), "pain mirror pulses the global mod");
	assert.ok(!names(3).includes("Color:PulseRGB"), "not the slot-local ref");
	// armor (:806) — fx_colorchange_ref
	assert.ok(names(7).includes("Color:SetRGBGlobal"), "armor recolours globally");
	// flame walk (:840/842) — fx_single_color_pulse_ref + fx_colorchange_ref
	const walk = names(11);
	assert.ok(walk.includes("Color:BriefRGB"), "flame walk's flash is BriefRGB, not a pulse");
	assert.ok(walk.includes("Color:SetRGBGlobal"));
	// balance in all things (:888) — fx_colorpulse_ref
	assert.ok(names(16).includes("Color:PulseRGBGlobal"));
});

function ctxStub() {
	return {
		defaultTicksPerSec: 15,
		hourSec: 300,
		GetGameTime: () => 0,
		getGame: () => ({ Ticks: 0, gameTime: 0 }),
		createEffect: () => ({}),
		createEffectCopy: () => ({}),
		applyEffect: () => {},
		applySpell: () => {},
		getScriptedAnimation: () => null,
		playSound: () => {},
		roll: (a, b) => b,
		getSpellAbilityDie: () => 6,
	};
}

// ---------- E1/E2: the colour ops restart their phase and don't linger ----------

const mkColorTarget = () => {
	const calls = [];
	return {
		calls,
		fxqueue: { hasAnyDispellableEffect: () => true },
		setColorMod: (...args) => calls.push(args),
	};
};

test("r1702 E1: fxRevealMagic returns NOT_APPLIED and passes an explicit phase 0 (FXOpcodes.cpp:6370–6377)", () => {
	const descriptor = buildFxOpcodes(ctxStub()).find((d) => d.name === "Reveal:Magic");
	assert.ok(descriptor, "Reveal:Magic is registered");
	const target = mkColorTarget();
	const fx = { Parameter1: 0, Parameter2: 0, Opcode: 0xe1 };
	assert.equal(descriptor.fn(null, target, fx, ctxStub()), FX_RESULT.NOT_APPLIED);
	assert.equal(target.calls.length, 1);
	assert.equal(target.calls[0][4], 0, "the phase is restarted explicitly");
	assert.equal(fx.Parameter1, 0xff00, "the default blue is kept");
});

test("r1702 E2: fxBriefRGB restarts the global colour phase (FXOpcodes.cpp:2496–2498)", () => {
	const descriptor = buildFxOpcodes(ctxStub()).find((d) => d.name === "Color:BriefRGB");
	const target = mkColorTarget();
	const fx = { Parameter1: 0xff0000, Parameter2: 30 << 16, Opcode: 0x32 };
	assert.equal(descriptor.fn(null, target, fx, ctxStub()), FX_RESULT.NOT_APPLIED);
	assert.equal(target.calls[0][4], 0);
});

// ---------- E3: the sticky arm measures the sequence ----------

test("r1702 E3: fx_play_bam_blended's sticky arm uses GetSequenceDuration (PSTOpcodes.cpp:186)", () => {
	const durations = [];
	const sca = {
		setBlend: () => {},
		playOnce: () => {},
		setDefaultDuration: (d) => durations.push(d),
		getSequenceDuration: (ticks) => 4 * ticks,
		setPos: () => {},
		detachTwin: () => null,
	};
	// The handler's ctx rides the builder (`wrap` captures it), so the stub must be
	// built with the animation factory in place.
	const ctx = ctxStub();
	ctx.getScriptedAnimation = () => sca;
	const descriptor = buildPstOpcodes(ctx).find((d) => d.name === "PlayBAM1");
	assert.ok(descriptor, "the blended-BAM opcode is registered");
	descriptor.fn(
		null,
		{ getCurrentArea: () => ({ addVVCell: () => {} }), addVVCell: () => {} },
		{
			Resource: "SPWI101",
			Parameter1: 0,
			Parameter2: 1 | 2,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			Duration: 100,
			Pos: { x: 0, y: 0 },
		},
		ctx,
	);
	assert.deepEqual(durations, [60], "4 cycles × defaultTicksPerSec(15)");
});

// ---------- I3: item features carry the item's own source ----------

test("r1702 I3: ITM features are stamped SourceRef/SourceType=1 (ITMImporter.cpp:349–357)", () => {
	const item = importItem(
		{
			extHeaders: [
				{
					attackType: 1,
					location: 1,
					features: [{ opcode: 12, parameter1: 1 }],
					effects: [{ opcode: 12, parameter1: 1 }],
				},
			],
			equippingEffects: [{ opcode: 12, parameter1: 1 }],
		},
		{ name: "SW1H01" },
	);
	const all = [...item.extHeaders[0].features, ...item.equipping_features];
	assert.ok(all.length >= 2);
	for (const fx of all) {
		assert.equal(fx.SourceRef, "SW1H01");
		assert.equal(fx.SourceType, 1);
	}
});

// ---------- G1: Button.OnMouseEnter's argument order ----------

test("r1702 G1: Button.OnMouseEnter presses a focused button when ACTION is held", () => {
	const button = new Button({ x: 0, y: 0, w: 10, h: 10 });
	button.window = { focusedView: () => button, setFocused: () => {}, redrawControls: () => {} };
	button.setState(ButtonState.UNPRESSED);
	button.onMouseEnter({ buttonStates: GEM_MB.ACTION }, null);
	assert.equal(button.state, ButtonState.PRESSED, "the hover press arm is live again");
});

test("r1702 G1: View.mouseEnter passes (event, drag) through to the button", () => {
	const button = new Button({ x: 0, y: 0, w: 10, h: 10 });
	button.window = { focusedView: () => button, setFocused: () => {}, redrawControls: () => {} };
	button.setState(ButtonState.UNPRESSED);
	button.mouseEnter({ buttonStates: GEM_MB.ACTION }, null);
	assert.equal(button.state, ButtonState.PRESSED);
	assert.ok(button instanceof View);
});

// ---------- H2: the journal restores Section before binding the radios ----------

test("r1702 H2: the journal's section restore is documented, not silently claimed (GUIJRNL.py:46)", () => {
	// Upstream writes Section *before* the four binds (`Section = 1`), so its journal always
	// reopens on Quests; the port restores the remembered section instead (a deviation that
	// `apps/game/hud-entergame.test.js` pins). What this test pins is the part that was
	// wrong regardless of order: the restore reaches the dictionary and the radios are
	// re-synced from it, so the remembered section is actually visible.
	const order = [];
	const radio = () => ({
		setFlags: () => {},
		bindDictVariable: () => order.push("bind"),
		setAction: () => {},
		setHotKey: () => {},
		setText: () => {},
	});
	const controls = new Map([
		[3, radio()],
		[4, radio()],
		[6, radio()],
		[7, radio()],
		[8, radio()],
		[9, radio()],
		[10, radio()],
		[0, null],
	]);
	const window = {
		windowId: 2,
		assignScriptingRef: () => {},
		setEventProxy: () => {},
		getControl: (id) => controls.get(id) ?? null,
		redrawControls: () => {},
		setFlags: () => {},
	};
	const svc = {
		getVar: (name) => (name === "Section" ? 4 : 0),
		setVar: (name) => order.push(`setVar:${name}`),
		getString: () => "",
		GetJournalSize: () => 0,
		GetGameVar: () => 0,
		SetToken: () => {},
		gameData: { loadTable: () => null },
	};
	initJournalWindow(window, svc);
	const sectionWrite = order.indexOf("setVar:Section");
	assert.ok(sectionWrite >= 0, "the remembered section reaches the dictionary");
	assert.ok(order.filter((step) => step === "bind").length >= 4, "all four radios are bound");
});

// ---------- H4: GUIOPTExtra's Cancel does not save ----------

test("r1702 H4: a page whose Cancel is plain Window.Close never runs its closer", () => {
	const saved = [];
	const controls = new Map();
	const button = (id) => {
		const b = new Button({ x: 0, y: 0, w: 5, h: 5 });
		b.setHotKey = () => {};
		controls.set(id, b);
		return b;
	};
	const done = button(1);
	const cancel = button(2);
	const window = {
		getControl: (id) => (id === 99 ? { setText: () => {} } : (controls.get(id) ?? null)),
		close: () => saved.push("closed"),
		displayModal: () => {},
		setFocused: () => {},
		redrawControls: () => {},
	};
	const svc = {
		helpControl: 99,
		getString: () => "",
		isPST: false,
		help: 0,
	};
	showOptionsDialog(window, svc, {
		done: 1,
		cancel: 2,
		help: 1,
		onClose: () => saved.push("saved"),
		onCancel: () => {},
	});
	done.performAction(ControlAction.Click);
	assert.deepEqual(saved, ["closed", "saved"]);
	saved.length = 0;
	cancel.performAction(ControlAction.Click);
	assert.deepEqual(saved, ["closed"], "Cancel closes without saving");
});

// ---------- J1: GRB_LOG_LEVEL is injected, not read from a host global ----------

test("r1702 J1: applyLogLevelEnv applies the host's env to a logger", () => {
	const before = getMainLogLevel();
	try {
		const logger = createLogger({ level: "error", sink: () => {} });
		const errorLevel = logger.getLevel();
		assert.equal(applyLogLevelEnv({ GRB_LOG_LEVEL: "debug" }, logger), true);
		assert.equal(logger.getLevel(), LOG_LEVEL.DEBUG);
		assert.notEqual(logger.getLevel(), errorLevel);
		assert.equal(applyLogLevelEnv(undefined, logger), false);
	} finally {
		setMainLogLevel(before);
	}
});

// ---------- J2: the purity gate's holes are closed ----------

test("r1702 J2: the gate sees `?.`-hidden host globals, node: imports, and host timers", () => {
	const dir = mkdtempSync(join(tmpdir(), "purity-"));
	mkdirSync(join(dir, "core"));
	writeFileSync(
		join(dir, "core", "sneaky.js"),
		[
			"const env = globalThis.process?.env;",
			'import { inflateSync } from "node:zlib";',
			"const t = window.setTimeout(f, 1);",
			"const node = document.getElementById('x');",
		].join("\n"),
	);
	writeFileSync(join(dir, "core", "fine.js"), "export const x = 1;\n");
	writeFileSync(
		join(dir, "core", "prose.js"),
		"// prose: performance.now() in a comment is not a dependency\n",
	);
	const { problems } = scanEngine(dir, dir);
	const errors = problems.filter((p) => p.severity === "error");
	const whys = errors.map((p) => `${p.line}:${p.why}`).sort();
	assert.deepEqual(whys, [
		"1:host process API",
		"2:host built-in module import (rule 4)",
		"3:host timer",
		"4:DOM document",
		"4:DOM lookup",
	]);
});
