// DisplayStringCore / DisplayStringCoreVC canonical law (GSUtils.cpp:468–557,
// 434–466): subtitles console echo, PST onscreen-text suppression, console
// colour by party, head/area limbs on overHead, voice channel + wait/circle
// from the audio length. All through seams — the engine never touches audio.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { displayStringCore, displayStringCoreVC } from "../src/core/GameScript/GSUtils.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { GFFlags } from "../src/core/globals.js";
import { IE, ScriptableType } from "../src/index.js";

function senderStub({ type = ScriptableType.ST_ACTOR, inParty = 0, ea = 50, area = true } = {}) {
	const head = [];
	const waits = [];
	const sender = {
		Type: type,
		InParty: inParty,
		Pos: { x: 30, y: 40 },
		getCurrentArea: () => (area ? { isVisible: (p) => p.x === 30 } : null),
		getScriptName: () => "dlgscr",
		getStat: (which) => (which === IE.IE_EA ? ea : 0),
		overHead: {
			setText: (text, disp, append) => head.push({ text, disp, append }),
			fixPos: (p) => head.push({ fixed: { x: p.x, y: p.y } }),
		},
		setWait: (t) => waits.push(t),
		setAnimatedTalking: (ms) => waits.push(`talk:${ms}`),
	};
	return { sender, head, waits };
}

function svc({ subtitles = 0, onscreen = false, sound = "", text = "hello", length = 0 } = {}) {
	const played = [];
	return {
		services: {
			dictionary: { get: (name, def = 0) => (name === "Subtitles" ? subtitles : def) },
			hasFeature: (flag) => flag === GFFlags.ONSCREEN_TEXT && onscreen,
			isVisible: (pos) => pos.x === 30,
			getStringBlock: () => ({ text, sound }),
			displaymsg: {
				strings: [],
				displayString(t) {
					this.strings.push(t);
				},
				displayStringNameRef(ref, color, sp) {
					this.strings.push([ref, color]);
				},
			},
			audio: {
				settings: null,
				playback: {
					play: (path, config) => {
						played.push({ path, config, mode: "play" });
						return { getLengthMs: () => length };
					},
					playSpeech: (path, config, queued) => {
						played.push({ path, config, mode: "speech", queued });
						return length;
					},
				},
			},
			time: { defaultTicksPerSec: 15 },
			inCutScene: () => false,
			inDialog: () => false,
		},
		played,
	};
}

test("head limb mirrors the string block into overHead (:512–517)", () => {
	const { sender, head } = senderStub();
	displayStringCore(sender, 5, DSF.HEAD, null, svc().services);
	assert.deepEqual(head, [{ text: "hello", disp: true, append: false }]);
	// :514 append and :516 area fix-up
	displayStringCore(sender, 5, DSF.HEAD | DSF.APPEND | DSF.AREA, null, svc().services);
	assert.deepEqual(head[1], { text: "hello", disp: true, append: true });
	assert.deepEqual(head[2], { fixed: sender.Pos });
});

test("subtitles echo to the console, only while visible (:472–479)", () => {
	const { services } = svc({ subtitles: 1 });
	const { sender } = senderStub(); // Pos.x 30 → visible
	displayStringCore(sender, 5, DSF.HEAD, null, services);
	// head text is on-screen → DS_CONSOLE added (:478), name limb fires (:508)
	assert.deepEqual(services.displaymsg.strings, [[5, GUIColors.MSG]]);

	// off-screen head text skips the console echo (:476)
	const hidden = senderStub();
	hidden.sender.Pos = { x: 99 };
	const svc2 = svc({ subtitles: 1 });
	displayStringCore(hidden.sender, 5, DSF.HEAD, null, svc2.services);
	assert.equal(svc2.services.displaymsg.strings.length, 0);

	// NONAME takes the plain text limb (:503)
	const svc3 = svc({ subtitles: 1 });
	displayStringCore(sender, 5, DSF.HEAD | DSF.NONAME, null, svc3.services);
	assert.deepEqual(svc3.services.displaymsg.strings, ["hello"]);
});

test("PST onscreen-text never console-echoes (:484–487)", () => {
	const { services } = svc({ subtitles: 1, onscreen: true });
	const { sender } = senderStub();
	displayStringCore(sender, 5, DSF.HEAD, null, services);
	assert.equal(services.displaymsg.strings.length, 0);
});

test("an actor's string without subtitles is speech-only (:486)", () => {
	const { services } = svc({ subtitles: 0 });
	const { sender } = senderStub();
	displayStringCore(sender, 5, DSF.CONSOLE, null, services);
	assert.equal(services.displaymsg.strings.length, 0);
});

test("party speakers get MSGPARTY (:506–509)", () => {
	const { services } = svc({ subtitles: 1 });
	const { sender } = senderStub({ inParty: 2 });
	displayStringCore(sender, 5, DSF.CONSOLE, null, services);
	assert.deepEqual(services.displaymsg.strings, [[5, GUIColors.MSGPARTY]]);
});

test("voice limb: channel, spatial config, wait and talking (:521–555)", () => {
	const { services, played } = svc({ length: 1000 }); // 1000ms → 15 ticks
	const { sender, waits } = senderStub({ inParty: 2 });
	displayStringCore(
		sender,
		5,
		DSF.CONST | DSF.SPEECH | DSF.WAIT | DSF.CIRCLE,
		"vo01.wav",
		services,
	);
	assert.deepEqual(played, [{ path: "vo01.wav", config: undefined, mode: "speech", queued: true }]);
	assert.deepEqual(waits, ["talk:1000", 15]); // :549–555
	// non-party monster gets DS_QUEUE off, and silent skips playback (:521)
	const s2 = svc({ length: 0 });
	const { sender: monster } = senderStub({ inParty: 0, ea: IE.EA_EVILCUTOFF });
	displayStringCore(monster, 5, DSF.CONST | DSF.SILENT, "vo02.wav", s2.services);
	assert.equal(s2.played.length, 0, "DS_SILENT (:521)");
});

test("invalid strref without a sound shows nothing (:469)", () => {
	const { services } = svc();
	const { sender, head } = senderStub();
	displayStringCore(sender, 0xffffffff, DSF.HEAD, null, services); // ieStrRef.INVALID
	assert.equal(head.length, 0);
});

test("VC: strref wins, soundset WAV only when there is no text (:453–465)", () => {
	const actor = senderStub();
	actor.sender.getVerbalConstant = (vc) => (vc === 7 ? 42 : -1); // 0xffffffff-ish invalid → -1 here
	const svcA = svc({ subtitles: 0 });
	displayStringCoreVC(actor.sender, 7, DSF.HEAD, svcA.services);
	assert.deepEqual(actor.head, [{ text: "hello", disp: true, append: false }]);
	assert.equal(svcA.played.length, 0);

	// no strref and no soundset ref: nothing plays (:469 via :453–465)
	const svcB = svc({ length: 500 });
	displayStringCoreVC(actor.sender, 9, 0, svcB.services);
	assert.equal(svcB.played.length, 0);

	// MC_EXPORTABLE forces the soundset path (:453–454)
	const svcC = svc({ length: 200 });
	actor.sender.getStat = (which) =>
		which === IE.IE_MC_FLAGS ? IE.MC_EXPORTABLE : which === IE.IE_EA ? 50 : 0;
	actor.sender.getVerbalConstantSound = (out, _vc, resolved) => {
		out.ref = resolved ? "vo99r.wav" : "vo99.wav";
	};
	displayStringCoreVC(actor.sender, 9, DSF.RESOLVED, svcC.services);
	assert.deepEqual(svcC.played, [{ path: "vo99r.wav", config: undefined, mode: "play" }]);

	// a PC's soundset folder prefixes the ref (:460–464)
	const svcD = svc({ length: 1 });
	actor.sender.PCStats = { SoundFolder: "pc-sounds" };
	displayStringCoreVC(actor.sender, 9, 0, svcD.services);
	assert.equal(svcD.played[0].path, "pc-sounds/vo99.wav");
	actor.sender.PCStats = null;

	// Limbo: no area → nothing (:436–439)
	const limbo = senderStub({ area: false });
	const svcE = svc();
	displayStringCoreVC(limbo.sender, 7, 0, svcE.services);
	assert.equal(limbo.head.length, 0);
});

test("VC on a non-actor refuses loudly (:446–449)", () => {
	const trigger = senderStub({ type: ScriptableType.ST_TRIGGER });
	const svcA = svc();
	displayStringCoreVC(trigger.sender, 7, 0, svcA.services);
	assert.equal(trigger.head.length, 0);
});
