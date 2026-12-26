// SPDX-License-Identifier: GPL-2.0-or-later
// r2208 — the store panes and the action bar must call the bindings that exist
// (R20-S3-01/-02/-03 and R20-S5-01, audit: docs/engine/archive/audits/audit-review-2026-12-08/).
//
// GUISTORE.py:1935–1963 asks for the rest through `GemRB.RestParty (18, 1, healFor)`, and
// :1024/:1127 for rumours through `GemRB.GetRumour`. The port called `svcInner.restParty` and
// `svcInner.getRumour` — camelCase names the GUIScript service object does not carry, behind `?.`,
// so a rented room charged the tier price and never rested, and no drink or donation ever produced
// a rumour. The bindings on that object are `RestParty` and `GetRumour` (GUIScript.js:4352, :4387).
//
// ActionsWindow.py:791–879 reads `GemRB.SetModalState (pc, MS_x)`; calling `Actor::SetModal` directly
// left `Modal.Spell` empty and skipped the skill check, so Search, Turn Undead, Bard Song, Dance and
// Stealth did nothing from the bar.

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

async function bootEE() {
	const { bootEngine } = await import("../src/boot.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const GAME = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: quiet,
	});
	return eng;
}

test("the GUIScript service carries RestParty and GetRumour, not the camelCase names", {
	skip,
}, async () => {
	const eng = await bootEE();
	try {
		const svc = eng.guiScriptSvc();
		assert.equal(typeof svc.RestParty, "function", "GemRB.RestParty (GUIScript.js:4387)");
		assert.equal(typeof svc.GetRumour, "function", "GemRB.GetRumour (GUIScript.js:4352)");
		// The names the port used to call. Pinning their absence keeps the fix honest: if a future
		// change re-adds a camelCase alias, this test says the two sources of truth disagree.
		assert.equal(svc.restParty, undefined, "no `restParty` on the binding object");
		assert.equal(svc.getRumour, undefined, "no `getRumour` on the binding object");
		// GetRumour is the percent gate then a per-store dialog state: -1 when the roll misses or the
		// dialog has no eligible state, a StrRef otherwise — never undefined (which is what the
		// camelCase miss produced, and what GUISTORE turned into the blank error text).
		const rumour = svc.GetRumour(100, "BIMOEN10");
		assert.equal(typeof rumour, "number", "GetRumour answers a StrRef or -1");
		// STORE-RUMOUR-1: the binding had no dialog loader, so no drink ever bought a rumour. The
		// Copper Coronet's own dialog answers with a line for a party that has just arrived.
		eng.createPartyMember({ classId: 2, level: 7, name: "TEST" });
		const heard = svc.GetRumour(100, "RUMORA");
		assert.ok(heard > 0 && svc.getString(heard).length > 0, `a rumour, not ${heard}`);
		// RestParty's dict is what RentConfirm reads (`info.Error`/`info.ErrorMsg`/`info.Cutscene`).
		const rest = svc.RestParty(18, 1, 1);
		assert.ok(rest && typeof rest === "object", "RestParty answers its dict");
		assert.ok("Error" in rest, "the dict carries Error (GUIScript.cpp:11597–11635)");
	} finally {
		eng.cache?.dispose?.();
	}
});

test("the action bar's modal buttons go through SetModalState and Stop through ClearActions", {
	skip,
}, async () => {
	const eng = await bootEE();
	try {
		const { bindActionsWindow } = await import("../src/GUIScripts/ActionsWindow.js");
		const { createWindowFromChu, parseChu } = await import(
			"../src/plugins/CHUImporter/CHUImporter.js"
		);
		const { WindowManager } = await import("../src/core/GUI/WindowManager.js");
		const { ACT, ControlAction, extToType, Modal } = await import("../src/index.js");
		await eng.loadCampaignTemplate();
		const pc = eng.createPartyMember({ classId: 4, level: 7, name: "THIEF" });
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 1);
		let chu = null;
		for (const name of ["GUIW", "GUIWL"]) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu, "the install ships GUIW.chu");
		const manager = new WindowManager({ getScreenSize: () => ({ w: 1024, h: 768 }) });
		const win = createWindowFromChu(
			chu,
			chu.windows.findIndex((w) => w.windowId === 3),
			{
				windowManager: manager,
				getString: eng.getString,
				getFont: eng.cache.peekBamFont,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
			},
		);
		const calls = [];
		let directSetModal = 0;
		const originalSetModal = pc.setModal.bind(pc);
		pc.setModal = (...args) => {
			directSetModal++;
			return originalSetModal(...args);
		};
		bindActionsWindow(win, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			getFont: eng.cache.peekBamFont,
			gc: eng.control,
			vars: eng.dictionary,
			playSound: () => {},
			SetModalState: (actor, state) => {
				calls.push(["SetModalState", actor === pc, state]);
				originalSetModal(state, false);
				actor.setModalSpell?.(state, "");
			},
			ClearActions: (actor) => calls.push(["ClearActions", actor === pc]),
			spellCast: () => {},
			UseItem: () => {},
		});
		const row = pc.getActionButtonRow(new Array(12));
		const stealthIdx = row.indexOf(ACT.STEALTH);
		assert.ok(stealthIdx >= 0, "the thief row carries Stealth");
		win.getControl(stealthIdx).performAction(ControlAction.Click);
		assert.deepEqual(
			calls[0],
			["SetModalState", true, Modal.Stealth],
			"ActionsWindow.py:816 → MS_STEALTH",
		);
		assert.equal(
			directSetModal,
			0,
			"the bar never calls Actor::SetModal directly (only the binding does)",
		);
		const stopIdx = row.indexOf(ACT.STOP);
		if (stopIdx >= 0) {
			win.getControl(stopIdx).performAction(ControlAction.Click);
			assert.ok(
				calls.some(([name, sameActor]) => name === "ClearActions" && sameActor),
				"ActionsWindow.py:1231–1233 → GemRB.ClearActions",
			);
		}
	} finally {
		eng.cache?.dispose?.();
	}
});
