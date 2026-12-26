// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-04 — the stealth toggle plays its sound on CHAN_HITS (W18-S6-04).
//
// ActionsWindow.py:825 is the one modal press that names a channel:
// `GemRB.PlaySound ("act_07", CHAN_HITS)`, with CHAN_HITS = "HITS" (ie_sounds.py:47). The bard
// song (:792, act_01) and turn undead (:840, act_06) pass none, and search/dance play nothing.
// The port's modal helper forwarded only the resref, so the facade's `playSound(ref, channel, …)`
// (GUIScript.cpp:3715–3790) received `null` and the host fell back to its default preset — which
// for a stealth toggle is the wrong voice pool (AudioSettings' channel table maps "HITS").

import assert from "node:assert/strict";
import { test } from "node:test";
import { Modal } from "../src/core/Scriptable/Actor.js";
// The module-level keymap entries (unhardcoded/shared/keymap.2da rows
// ActionsWindow.Action*Pressed); index.js exposes the window binder, not these.
import {
	actionBardSongPressed,
	actionStealthPressed,
	actionTurnPressed,
} from "../src/GUIScripts/ActionsWindow.js";
import {
	bindActionsWindow,
	bootEngine,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "../src/index.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

async function bootBar() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	// a thief: the standard row only wires Stealth on a class that can use it
	const pc = eng.createPartyMember({ classId: 4, level: 5, name: "THIEF" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);
	let chu = null;
	for (const name of ["GUIW13", "GUIW10", "GUIW"]) {
		const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
		if (bytes) {
			chu = parseChu(bytes, name);
			break;
		}
	}
	assert.ok(chu, "the BG2:EE action-bar CHU resolves");
	const win = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 3),
		{
			windowManager: new WindowManager(),
			getString: eng.getString,
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
		},
	);
	const sounds = [];
	bindActionsWindow(win, {
		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		getFont: eng.cache.peekBamFont,
		gc: eng.control,
		vars: eng.dictionary,
		getSpell: (ref) => eng.gameData.getSpell(ref, true),
		SetPlayerStat: (actor, stat, value) => setPlayerStat(eng, actor, stat, value),
		spellCast: (actor, type, spell) => eng.spellCast(actor, type, spell),
		UseItem: () => {},
		playSound: (ref, channel) => sounds.push([ref, channel ?? null]),
		// The bar dispatches modals through the binding (ActionsWindow.py:791–879, r2208), so the
		// fake carries the engine's own so the test pins production behaviour.
		SetModalState: (...args) => eng.guiScriptSvc().SetModalState(...args),
		ClearActions: (...args) => eng.guiScriptSvc().ClearActions(...args),
	});
	return { eng, pc, sounds };
}

async function setPlayerStat(eng, actor, stat, value) {
	return eng.guiScript.setPlayerStat?.(actor, stat, value) ?? null;
}

test("W18-S6-04: the stealth toggle plays act_07 on CHAN_HITS (ActionsWindow.py:825)", async () => {
	const { pc, sounds } = await bootBar();
	actionStealthPressed();
	assert.equal(pc.Modal.State, Modal.Stealth, "the modal state toggled");
	assert.deepEqual(sounds, [["act_07", "HITS"]], "the channel is ie_sounds.py:47's CHAN_HITS");
});

test("W18-S6-04: the other two modal presses keep their null channel (:792, :840)", async () => {
	const { pc, sounds } = await bootBar();
	actionBardSongPressed();
	assert.equal(pc.Modal.State, Modal.BattleSong);
	actionTurnPressed();
	assert.equal(pc.Modal.State, Modal.TurnUndead);
	assert.deepEqual(
		sounds,
		[
			["act_01", null],
			["act_06", null],
		],
		"no channel upstream, so none here",
	);
});
