// DisplayStringName has two overloads upstream, and the difference is the argument KIND:
// the `ieStrRef` one resolves the string through core->GetString, the `String` one takes
// text that is already resolved.
// SPDX-License-Identifier: GPL-2.0-or-later
//
//	DisplayMessage.cpp:343–348  DisplayStringName(ieStrRef str, color, speaker, STRING_FLAGS)
//	DisplayMessage.cpp:350–372  DisplayStringName(String text, color, speaker)
//
// The port kept both (displayStringNameRef / displayStringName) but four call sites reached the
// text seam with a **strref**: `Actor::SetModal`'s leaving/entering/failed notices (strrefs from
// PersonalizePSTString, Actor.cpp:6597, 8046, 8051) and `Projectile::Setup`'s PEF_TEXT line
// (Projectile.cpp:222). The boot seams behind them were `(strref, actor) => emitString(
// getString(strref), actor)` / `(text, actor) => emitString(text, actor)`, so the strref was
// handed to the host as a number — no colour, no speaker, and a number where the message window
// expects text. The damage line (Actor.cpp:4648) and the IWD turning notices
// (IWDOpcodes.cpp:1604/1611/1625) also lost their colour and speaker to the same seams.

import assert from "node:assert/strict";
import test from "node:test";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { ScriptableType } from "../src/core/Core.js";
import { DisplayMessage, GUIColors } from "../src/core/DisplayMessage.js";
import { PEF, Projectile } from "../src/core/Projectile.js";
import { Actor, Modal } from "../src/core/Scriptable/Actor.js";

const STRREF = 30000;

// --- Actor::SetModal passes a strref to the ieStrRef overload (Actor.cpp:6597) ----------

function modalCtx({ state = Modal.Stealth, leaving = STRREF } = {}) {
	const shown = [];
	const modalStates = [];
	modalStates[state] = { leaving_str: leaving };
	const ctx = {
		Modal: { State: state, FirstApply: false, LingeringCount: 0, LingeringSpell: "" },
		BardSong: "",
		fxqueue: { hasEffect: () => null, removeAllEffects: () => {} },
		isSelected: () => true,
		hasFeat: () => false,
		services: {
			modalStates,
			hasFeature: () => false, // BG2: no PST_STATE_FLAGS, so PersonalizePSTString is identity
			hasFeedback: () => true,
			setEventFlag: () => {},
			displaymsg: { displayStringNameRef: (...a) => shown.push(a), displayStringName: () => {} },
		},
	};
	return { ctx, shown };
}

test("SetModal's leaving notice uses the ieStrRef overload with SOUND|SPEECH (Actor.cpp:6597)", () => {
	const { ctx, shown } = modalCtx();
	Actor.prototype.setModal.call(ctx, Modal.None);
	assert.equal(shown.length, 1);
	const [ref, color, speaker, flags] = shown[0];
	assert.equal(ref, STRREF, "the strref itself, not a resolved string");
	assert.equal(color, GUIColors.WHITE);
	assert.equal(speaker, ctx);
	assert.equal(flags, STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH);
	assert.equal(ctx.Modal.State, Modal.None, "the state still turns off");
});

// --- the two overloads behave differently on the same number ---------------------------

function messageSink() {
	const markup = [];
	const dm = new DisplayMessage({
		getString: (ref) => (ref === STRREF ? "Detecting traps: off" : ""),
		displayMarkup: (text) => markup.push(text),
		getPalette16: () => null,
	});
	const speaker = {
		Type: ScriptableType.ST_ACTOR,
		getDefaultName: () => "Minsc",
		getBase: () => 0,
	};
	return { dm, markup, speaker };
}

test("displayStringNameRef resolves the strref; the text overload drops a number", () => {
	const a = messageSink();
	a.dm.displayStringNameRef(STRREF, GUIColors.WHITE, a.speaker, STRING_FLAGS.NONE);
	assert.equal(a.markup.length, 1);
	assert.ok(
		a.markup[0].includes("Detecting traps: off"),
		"the strref was resolved through getString",
	);
	assert.ok(a.markup[0].includes("Minsc - "), "and attributed to the speaker");

	// DisplayStringName(String, …) takes text: a strref has no `.length`, so upstream's
	// `if (!text.length …) return` swallows it (:352–353) — the message disappears entirely.
	const b = messageSink();
	b.dm.displayStringName(STRREF, GUIColors.WHITE, b.speaker);
	assert.deepEqual(b.markup, [], "the text overload cannot display a strref");

	const c = messageSink();
	c.dm.displayStringName("Detecting traps: off", GUIColors.WHITE, c.speaker);
	assert.equal(c.markup.length, 1, "but it does display text it is given");
	assert.ok(c.markup[0].includes("Detecting traps: off"));
});

// --- Projectile::Setup's PEF_TEXT line is the ref overload (Projectile.cpp:222) --------

test("Projectile::Setup reports StrRef through the ieStrRef overload in LIGHTGREY (Projectile.cpp:222)", () => {
	const shown = [];
	const act = { getGlobalID: () => 5 };
	const pro = Object.create(Projectile.prototype);
	Object.assign(pro, {
		services: {
			colorGray: null,
			getMilliseconds: () => 0,
			displaymsg: { displayStringNameRef: (...a) => shown.push(a) },
			displayStringName: () => assert.fail("the text overload would print the strref"),
		},
		ExtFlags: PEF.TEXT,
		StrRef: STRREF,
		Caster: 5,
		Pos: { x: 0, y: 0, z: 0 },
		Destination: { x: 0, y: 0, z: 0 },
		area: { getActorByGlobalID: (id) => (id === 5 ? act : null) },
		setupZPos: () => {},
		createAnimations: () => [],
		missileSound: () => {},
		travelData: { flags: 0, anim: [] },
		Gradients: [],
		PaletteRes: "",
	});
	pro.setup();
	assert.equal(shown.length, 1);
	const [ref, color, speaker, flags] = shown[0];
	assert.equal(ref, STRREF);
	assert.equal(color, GUIColors.LIGHTGREY);
	assert.equal(speaker, act, "the casting actor speaks the line");
	assert.equal(flags, STRING_FLAGS.NONE);
});
