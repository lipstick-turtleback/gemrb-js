// SPDX-License-Identifier: GPL-2.0-or-later
// The op 146 / 148 laws of docs/engine/mechanics/magic/spell-cast-opcode.md, driven through the
// real handlers. The names→numbers come from the vendored BG2:EE effects.ids, so the page's
// 0x92/0x93/0x94 are pinned from data, not from the test's own table:
//  - op 146 refuses on a dead caster (FXOpcodes.cpp:4745–4750);
//  - Parameter2 == 0 (or a container/door/infopoint at fx.Pos with no actor target) queues
//    `ForceSpellRES("<Resource>",[-1],<Parameter1>)` in **front** of the caster's queue and fires
//    ImmediateEvent (:4761–4770); modes 1 and 2 cast instantly at CasterLevel / Parameter1 and
//    restore the caster's SpellResRef (:4771–4780); every path returns FX_NOT_APPLIED (:4783);
//  - op 148 has no dead gate, queues `ForceSpellPointRES("<Resource>",[x.y],<Parameter1>)`
//    through GenerateAction (not Direct, no target) and mirrors the two instant modes (4798–4828).
import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import {
	EFFECT_FLAGS,
	Effect,
	FX_RESULT,
	OpcodeRegistry,
	Point,
	ScriptableType,
} from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

const IDS = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids");

/** A registry whose three names are bound to the numbers the effects.ids file gives them. */
function registry() {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init(
		Object.fromEntries(
			["Spell:Cast", "Spell:Learn", "Spell:CastPoint"].map((name) => [IDS.valueOf(name), name]),
		),
	);
	return reg;
}

/**
 * A stand-in for the effect owner. It records *which* queue method was used, the generated
 * action text, the direct casts and the SpellResRef hand-off (a real cast overwrites the ref,
 * so the handler's save/restore is observable).
 */
function owner({ dead = false, area = null, resref = "SPWI999" } = {}) {
	const o = {
		Type: ScriptableType.ST_ACTOR,
		validTarget: () => !dead,
		getCurrentArea: () => area,
		services: { scriptRuntime: null },
		SpellResRef: resref,
		calls: [],
		casts: [],
		events: 0,
		addActionInFront(action) {
			o.calls.push(["front", action.text]);
		},
		addAction(action) {
			o.calls.push(["back", action.text]);
		},
		immediateEvent() {
			o.events++;
		},
		directlyCastSpell(target, res, level, instant, deplete) {
			o.casts.push({ kind: "actor", res, level, instant, deplete });
			o.SpellResRef = res; // what the real cast does
		},
		directlyCastSpellPoint(pos, res, level, instant, deplete) {
			o.casts.push({ kind: "point", res, level, x: pos.x, y: pos.y, instant, deplete });
			o.SpellResRef = res;
		},
		setSpellResRef(ref) {
			o.SpellResRef = ref;
		},
	};
	return o;
}

const fx = (o) => Object.assign(new Effect(), o);
const fn = (reg, opcode) => {
	const desc = reg.getOpcodeDesc(opcode);
	assert.ok(desc, `opcode ${opcode} must be registered`);
	return desc.fn;
};

test("the three opcode numbers and the two registration flags", () => {
	// the page's numbers, as literals, against the effects.ids data
	assert.equal(IDS.valueOf("Spell:Cast"), 146, "0x92");
	assert.equal(IDS.valueOf("Spell:Learn"), 147, "0x93");
	assert.equal(IDS.valueOf("Spell:CastPoint"), 148, "0x94");
	const reg = registry();
	assert.equal(reg.getOpcodeDesc(146).name, "Spell:Cast");
	assert.equal(reg.getOpcodeDesc(148).name, "Spell:CastPoint");
	// FXOpcodes.cpp:4741/4798 — only op 146 carries EFFECT_NO_ACTOR
	assert.ok(reg.getOpcodeDesc(146).flags & EFFECT_FLAGS.NO_ACTOR, "op 146 is EFFECT_NO_ACTOR");
	assert.equal(reg.getOpcodeDesc(148).flags & EFFECT_FLAGS.NO_ACTOR, 0, "op 148 is not");
	assert.equal(reg.getOpcodeDesc(147).flags & EFFECT_FLAGS.NO_ACTOR, 0, "op 147 is not");
});

test("op 146: a dead caster vetoes every mode (FXOpcodes.cpp:4745–4750)", () => {
	const cast = fn(registry(), 146);
	for (const Parameter2 of [0, 1, 2]) {
		const dead = owner({ dead: true });
		dead.services.scriptRuntime = { generateActionDirect: (text) => ({ text }) };
		assert.equal(cast(dead, dead, fx({ Resource: "SPWI112", Parameter2 })), FX_RESULT.NOT_APPLIED);
		assert.equal(dead.calls.length, 0, "no action queued");
		assert.equal(dead.casts.length, 0, "no direct cast");
		assert.equal(dead.events, 0);
	}
});

test("op 146 mode 0 queues ForceSpellRES in front and fires ImmediateEvent", () => {
	const cast = fn(registry(), 146);
	const o = owner();
	const seen = [];
	o.services.scriptRuntime = {
		generateActionDirect: (text, target) => {
			seen.push([text, target]);
			return { text };
		},
	};
	const self = o;
	assert.equal(
		cast(o, self, fx({ Resource: "SPWI112", Parameter2: 0, Parameter1: 5 })),
		FX_RESULT.NOT_APPLIED,
		":4783 — instant, never applied",
	);
	assert.deepEqual(
		seen,
		[['ForceSpellRES("SPWI112",[-1],5)', self]],
		"exact action text and target",
	);
	assert.deepEqual(
		o.calls,
		[["front", 'ForceSpellRES("SPWI112",[-1],5)']],
		"in front, not appended",
	);
	assert.equal(o.events, 1, "ImmediateEvent once (:4770)");
	assert.equal(o.casts.length, 0, "mode 0 does not cast directly");
});

test("op 146 with no actor target: a container at fx.Pos is refetched as the target", () => {
	const cast = fn(registry(), 146);
	const door = { kind: "container" };
	const area = {
		tileMap: {
			getContainerByPosition: () => door,
			getDoorByPosition: () => null,
			getInfoPoint: () => null,
		},
		getScriptable: (pos, flags) => ({ kind: "scriptable", x: pos.x, y: pos.y, flags }),
	};
	const o = owner({ area });
	const seen = [];
	o.services.scriptRuntime = {
		generateActionDirect: (text, target) => {
			seen.push([text, target]);
			return { text };
		},
	};
	cast(o, null, fx({ Resource: "SPWI112", Parameter2: 3, Parameter1: 1, Pos: new Point(7, 8) }));
	assert.equal(seen.length, 1);
	assert.equal(
		seen[0][0],
		'ForceSpellRES("SPWI112",[-1],1)',
		"the non-actor arm uses the same text",
	);
	assert.equal(seen[0][1]?.kind, "scriptable", "GetScriptable(fx.Pos, 0), not the null target");
	// and with nothing at the point and no target, there is nothing to queue
	const bare = owner({
		area: {
			tileMap: {
				getContainerByPosition: () => null,
				getDoorByPosition: () => null,
				getInfoPoint: () => null,
			},
		},
	});
	bare.services.scriptRuntime = { generateActionDirect: () => ({ text: "x" }) };
	assert.equal(
		cast(bare, null, fx({ Resource: "SPWI112", Parameter2: 0, Pos: new Point(1, 1) })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(bare.calls.length, 0, "`if (!target2) return FX_NOT_APPLIED` (:4767)");
	assert.equal(bare.events, 0);
});

test("the non-actor probe only runs with no actor target, so mode 1 stays instant (FXOpcodes.cpp:4753)", () => {
	// `bool allowsNATarget = !target && map;` — the container/door/infopoint scan is skipped
	// whenever a Target exists, even if one sits exactly on fx.Pos.
	const door = { kind: "container" };
	const area = {
		tileMap: {
			getContainerByPosition: () => door,
			getDoorByPosition: () => null,
			getInfoPoint: () => null,
		},
		getScriptable: () => ({ kind: "scriptable" }),
	};
	const queued = [];
	const runtime = {
		generateActionDirect: (text) => {
			queued.push(text);
			return { text };
		},
		generateAction: (text) => {
			queued.push(text);
			return { text };
		},
	};
	const cast = fn(registry(), 146);

	// a target is present -> the probe never sets nonActor -> Parameter2 == 1 casts instantly
	const targeted = owner({ area });
	targeted.services.scriptRuntime = runtime;
	const actorTarget = { kind: "actor" };
	assert.equal(
		cast(targeted, actorTarget, fx({ Resource: "SPWI112", Parameter2: 1, Pos: new Point(7, 8) })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(queued, [], "no action is generated when a target exists");
	assert.equal(targeted.casts.length, 1, "DirectlyCastSpell(target, …, CasterLevel, instant)");
	assert.equal(targeted.casts[0].kind, "actor");

	// the same scene with no target at all -> the container forces the queued arm (:4761)
	const pointwise = owner({ area });
	pointwise.services.scriptRuntime = runtime;
	cast(pointwise, null, fx({ Resource: "SPWI112", Parameter2: 1, Pos: new Point(7, 8) }));
	assert.deepEqual(queued, ['ForceSpellRES("SPWI112",[-1],0)'], "the non-actor arm wins");
	assert.equal(pointwise.casts.length, 0);
});

test("op 146 modes 1 and 2 cast instantly and restore the caster's SpellResRef", () => {
	const cast = fn(registry(), 146);
	const mode1 = owner();
	cast(mode1, mode1, fx({ Resource: "SPWI112", Parameter2: 1, CasterLevel: 7, Parameter1: 99 }));
	assert.deepEqual(
		mode1.casts,
		[{ kind: "actor", res: "SPWI112", level: 7, instant: true, deplete: false }],
		"mode 1 uses fx.CasterLevel, no deplete",
	);
	assert.equal(mode1.SpellResRef, "SPWI999", "the saved ref is restored (:4774–4775)");
	assert.equal(mode1.events, 0, "instant casts do not queue an action");

	const mode2 = owner();
	cast(mode2, mode2, fx({ Resource: "SPWI112", Parameter2: 2, CasterLevel: 7, Parameter1: 3 }));
	assert.deepEqual(
		mode2.casts,
		[{ kind: "actor", res: "SPWI112", level: 3, instant: true, deplete: false }],
		"mode 2 (the EEs' addition) uses Parameter1",
	);
	assert.equal(mode2.SpellResRef, "SPWI999");

	// the `else` arm is any other value, not only 2 — the page says "== 2 (EE)"
	const mode9 = owner();
	cast(mode9, mode9, fx({ Resource: "SPWI112", Parameter2: 9, Parameter1: 4 }));
	assert.equal(mode9.casts.at(-1).level, 4, "everything above 1 falls into the provided-level arm");
});

test("op 148: no dead gate, point text, and the two instant modes (FXOpcodes.cpp:4798–4828)", () => {
	const cast = fn(registry(), 148);
	const dead = owner({ dead: true });
	dead.services.scriptRuntime = { generateAction: (text) => ({ text }) };
	assert.equal(
		cast(
			dead,
			null,
			fx({ Resource: "SPWI112", Parameter2: 0, Parameter1: 2, Pos: new Point(3, 4) }),
		),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(
		dead.calls,
		[["front", 'ForceSpellPointRES("SPWI112",[3.4],2)']],
		"no dead veto",
	);
	assert.equal(dead.events, 1);

	const direct = owner({ dead: true });
	cast(
		direct,
		null,
		fx({ Resource: "SPWI112", Parameter2: 1, CasterLevel: 9, Pos: new Point(3, 4) }),
	);
	assert.deepEqual(
		direct.casts,
		[{ kind: "point", res: "SPWI112", level: 9, x: 3, y: 4, instant: true, deplete: false }],
		"mode 1 at fx.CasterLevel, on a dead caster",
	);
	assert.equal(direct.SpellResRef, "SPWI999", "SpellResRef restored");
	cast(
		direct,
		null,
		fx({ Resource: "SPWI112", Parameter2: 2, Parameter1: 6, Pos: new Point(3, 4) }),
	);
	assert.equal(direct.casts.at(-1).level, 6, "mode 2 at Parameter1");
	// `GenerateAction` (no target), not `GenerateActionDirect`
	assert.equal(direct.calls.length, 0, "instant arms queue nothing");
});
