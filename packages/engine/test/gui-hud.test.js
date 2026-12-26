// SPDX-License-Identifier: GPL-2.0-or-later
// GUIW main-screen panes: menu (0), portraits (1), action bar (3) and the
// message window (12) — MenuWindow.py, PortraitWindow.py, ActionsWindow.py,
// MessageWindow.py. Data-gated on the mounted BG2 demo / BG2:EE packs.

import assert from "node:assert/strict";
import test from "node:test";
import {
	aiPress,
	ButtonFlags,
	ButtonState,
	bindActionsWindow,
	bindMenuWindow,
	bindMessageWindow,
	bindPortraitWindow,
	bootEngine,
	ColorRed,
	ControlAction,
	consumeControlFlag,
	createWindowFromChu,
	EventFlags,
	EventMgr,
	extToType,
	GA,
	GEM_KEY,
	GS,
	IE,
	Modal,
	parseChu,
	restPress,
	SELECT_REPLACE,
	TargetMode,
	TextArea,
	TextAreaFlags,
	toggleMenuWindow,
	ViewFlags,
	WindowManager,
} from "@gemrb-js/engine";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { BitOp } from "../src/core/globals.js";
import { getGuiScriptEngine, updateTimers } from "../src/core/Interface.js";
import { Point, Region } from "../src/core/Region.js";
import { setSelectionChangeHandler } from "../src/GUIScripts/GUICommonWindows.js";
import * as MessageWindow from "../src/GUIScripts/MessageWindow.js";

test("TextArea appends, autoscrolls to the bottom and trims history past 100 lines", () => {
	const font = new Font(null, 10, 8);
	for (let c = 32; c < 127; c++) {
		font.createGlyphForCharSprite(c, { Frame: { w: 5, h: 8, y: 8 } });
	}
	const area = new TextArea(new Region(0, 0, 60, 30), font);
	area.setFlags(TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory, BitOp.OR);
	area.appendText("first\n");
	assert.equal(area.text, "first\n");
	assert.equal(area.scrollview.scrollOffset().y, 0, "short content does not scroll");
	for (let i = 0; i < 40; i++) area.appendText(`line ${i}\n`);
	assert.ok(area.text.endsWith("line 39\n"));
	assert.ok(area.scrollview.scrollOffset().y < 0, "autoscroll pins the bottom");
	const before = area.contentHeight();
	assert.ok(before > 10 * font.LineHeight);
	for (let i = 40; i < 200; i++) area.appendText(`line ${i}\n`);
	// The 100-line trim is deferred through Interface::SetTimer (:449–462); the
	// main-loop sweep runs it 500ms later.
	updateTimers(Date.now() + 500);
	updateTimers(Date.now() + 501);
	assert.ok(area.contentHeight() <= 101 * font.LineHeight, "history stays near 100 lines");
	assert.ok(!area.text.includes("first\n"), "the oldest lines were trimmed");
	assert.ok(area.text.endsWith("line 199\n"));
});

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

for (const [edition, install, env, packs] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA", ["GUIW08", "GUIW"]],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE", ["GUIW13", "GUIW10", "GUIW"]],
]) {
	test(`BG2 ${edition} GUIW menu and portrait panes bind, dispatch and refresh`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		let pack = null;
		let chu = null;
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (!bytes) continue;
			pack = name;
			chu = parseChu(bytes, name);
			break;
		}
		assert.ok(chu, "a GUIW pack is mounted");
		const manager = new WindowManager();
		// WindowManager::eventMgr (WindowManager.h:76) — global button hotkeys
		// (SetHotKey(key, 0, true)) ride the EventMgr's hotkey table.
		const events = new EventMgr({ getMilliseconds: () => 0 });
		manager.setEventMgr(events);
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		const menu = loadWindow(0);
		const portraits = loadWindow(1);

		const invoked = [];
		const picked = [];
		const selected = new Set();
		const active = null;
		const paused = false;
		let hours = 0;
		let single = null;
		let target = null;
		const swaps = [];
		const drops = [];
		// GUICommon.SelectAllOnPress = GemRB.GameSelectPC(0, 1) → Game.selectActor(null, true).
		const selectAlls = [];
		const realSelectActor = eng.game.selectActor.bind(eng.game);
		eng.game.selectActor = (actor, select, mode) => {
			selectAlls.push([actor, select]);
			return realSelectActor(actor, select, mode);
		};
		const svc = {
			gs: eng.guiScript,
			game: eng.game,
			// GameCheck reads svc.gameType, as the live host passes it (gui-window.js:497).
			gameType: eng.gameType,
			isBG2OrEE: true,
			isIWD1: false,
			isEE: eng.isEE,
			// MenuWindow.py:81 — `Gears` is SetupMenuWindowControls' own parameter; the
			// ported script must not read a facade member of that name any more (r2099).
			get gears() {
				throw new Error("SetupMenuWindowControls reads its Gears parameter, not svc.gears");
			},
			getFont: eng.cache.peekBamFont,
			getAnimation: eng.cache.peekBamFactory,
			getHours: () => hours,
			GetGameTime: () => hours * 300,
			isPaused: () => paused,
			getView: (name) => (name === "OPTWIN" ? menu : name === "PORTWIN" ? portraits : null),
			isRevealingDetails: () => false,
			getPartySize: () => eng.game.getPartySize(false),
			invoke: (a) => invoked.push(a),
			getActive: () => active,
			actions: new Set([
				"game",
				"inventory",
				"record",
				"options",
				"wizard",
				"priest",
				"pause",
				"rest",
			]),
			getTarget: () => target,
			GameGetSelectedPCSingle: () => single,
			// GUICommonWindows.py:331–359 seams (PortraitButtonOnPress/OnShiftPress):
			// Game::SelectActor by party slot + Game::IsPCSelected.
			gameSelectPC: (pcID, select, mode) => {
				if (select) selected.add(pcID);
				else selected.delete(pcID);
				picked.push([pcID, select, mode]);
			},
			gameIsPCSelected: (pcID) => selected.has(pcID),
			getTargetMode: () => target ?? 0,
			actOnPC: (pcID) => picked.push(["act", pcID]),
			swapPortraits: (from, to) => swaps.push([from, to]),
			dropItemToPC: (pcID) => drops.push(pcID),
			// the shared module-level DragButton handlers (GUICommonWindows.py:303–329)
			// read these names
			gameSwapPCs: (from, to) => swaps.push([from, to]),
			onDropItemToPC: (pcID) => drops.push(pcID),

			setVar: () => {},
			setGUIFlags: (value, mode) => eng.game.setControlStatus(value, mode),
			getGUIFlags: () => eng.game.controlStatus,
			gameControlSetScreenFlags: (flag, mode) => eng.control.setScreenFlags(flag, mode),
		};
		// Interface::RunFunction is the port's sys.path resolution (the boot's GUI script
		// engine); record what the script bodies dispatch through it.
		const runCalls = [];
		const guiEngine = getGuiScriptEngine();
		const realRunFunction = guiEngine.runFunction.bind(guiEngine);
		guiEngine.runFunction = (mod, fn, params) => {
			runCalls.push([mod, fn]);
			return realRunFunction(mod, fn, params);
		};
		// The keymap rows the authored buttons/hotkeys resolve (keymap.2da): the
		// host's RunFunction seam maps them onto its window actions.
		const keymapActions = {
			"GUICommonWindows.CloseTopWindow": "game",
			"GUIMA.ToggleMapWindow": "map",
			"GUIJRNL.ToggleJournalWindow": "journal",
			"GUIINV.ToggleInventoryWindow": "inventory",
			"GUIREC.ToggleRecordsWindow": "record",
			"GUIOPT.ToggleOptionsWindow": "options",
			"GUIMG.ToggleSpellWindow": "wizard",
			"GUIPR.TogglePriestWindow": "priest",
		};
		eng.guiHooks.runKeymapFunction = (moduleName, functionName) => {
			const row = `${moduleName}.${functionName}`;
			// MenuWindow rows run the ported GUIScript functions (as the host does).
			// A hook that RAN the row must report it handled (return true): a falsy
			// result means "unhandled" and boot falls through to the engine dispatch,
			// which would run the row a second time (r1632).
			if (row === "MenuWindow.AIPress") {
				aiPress(1, svc);
				return true;
			}
			if (row === "MenuWindow.RestPress") {
				restPress(svc);
				return true;
			}
			const action = keymapActions[row];
			if (!action) return false;
			svc.invoke(action);
			return true;
		};
		const menuBinding = bindMenuWindow(menu, svc);
		const portraitBinding = bindPortraitWindow(portraits, svc);

		// MenuWindow.py:128–133 — the party button is disabled and imageless.
		assert.equal(menu.getControl(8).state, ButtonState.DISABLED);
		assert.ok(menu.getControl(8).flags & ButtonFlags.NO_IMAGE);
		// InitOptionButton gives every option its tooltip and the OPT_BTN value
		// (MenuWindow.py:65–79); the pressed state is the refresh loop's job.
		assert.equal(menu.getControl(3).tooltip, eng.getString(16307)); // inventory
		assert.equal(menu.getControl(1).tooltip, eng.getString(16310)); // map
		assert.equal(menu.getControl(2).tooltip, eng.getString(16308)); // journal
		assert.equal(menu.getControl(3).value, 3); // OPT_BTN = OptionControl['Inventory']
		// clicking an option button runs its keymap row (SetHotKey(name, True))
		menu.getControl(3).performAction(ControlAction.Click);
		menu.getControl(0).performAction(ControlAction.Click);
		assert.deepEqual(invoked, ["inventory", "game"]);

		// The option presses above ran their keymap rows; the pressed state itself
		// belongs to the top-window law (GUICommonWindows.CreateTopWinLoader and
		// TopWindowClosed drive OPTBTN + button states), not to this binder.
		// Clock.py:30–52 — UpdateClock repaints the (hour+12)%24 dial frame when the
		// game hour changes; the host refresh hook reports a changed face.
		assert.equal(menuBinding.refresh(), true, "the first refresh paints the dial");
		assert.equal(menuBinding.refresh(), false, "no hour change, no repaint");
		hours = 5;
		assert.equal(menuBinding.refresh(), true);
		const dial = eng.cache.peekBamFactory("CDIAL");
		if (dial) {
			assert.ok(menu.getControl(9).picture, "the clock button shows a dial frame");
		}

		// PortraitWindow.py:287–301 — AI toggle and select-all
		const ai = portraits.getControl(6);
		// View::SetTooltip trims (View.cpp:661), so a trailing space in the StrRef is dropped
		assert.equal(ai.tooltip, eng.getString(15917).trim()); // enable AI
		ai.performAction(ControlAction.Click);
		assert.ok(eng.game.controlStatus & 1, "party AI on");
		portraitBinding.refresh();
		assert.equal(ai.state, ButtonState.SELECTED);
		assert.equal(ai.tooltip, eng.getString(15918).trim()); // deactivate AI
		ai.performAction(ControlAction.Click);
		assert.equal(eng.game.controlStatus & 1, 0);
		portraits.getControl(7).performAction(ControlAction.Click);
		assert.deepEqual(selectAlls.at(-1), [null, true], "GameSelectPC(0, 1)");
		assert.equal(portraits.getControl(7).tooltip, eng.getString(10485));

		// GUICommonWindows.py:302–313 ButtonDragDestHandler: a portrait-to-portrait
		// drag swaps party slots; with no DragButton (an inventory item drag) the
		// portrait under the pointer receives the item via OnDropItemToPC.
		const p1 = portraits.getControl(0);
		const p2 = portraits.getControl(1);
		const p3 = portraits.getControl(2);
		assert.equal(p1.varName, "portrait"); // PortraitWindow.py:187 bindDictVariable
		p1.performAction(ControlAction.DragDropSource); // sets the shared DragButton
		p2.performAction(ControlAction.DragDropDest);
		assert.deepEqual(
			swaps,
			[[p1.value, p2.value]],
			"portrait drag swaps slots (GUICommonWindows.py:304–309)",
		);
		p3.performAction(ControlAction.DragDropDest); // DragButton was cleared by the p2 drop
		assert.deepEqual(drops, [p3.value], "item drag drops onto the PC under the pointer (:310–313)");

		// PortraitWindow.py:222–230 AddStatusFlagLabel + :325–351 SetIcons: the flag
		// label carries the dialog icon (154), then the level-up icon (255) padded
		// with the BG2/EE blank (238).
		// A synthetic party makes the portraits visible (UpdatePortraitWindow :376–388).
		const fakePC = (pcID) => ({
			InParty: pcID,
			getName: () => `PC${pcID}`,
			getStat: () => 10,
			SmallPortrait: "PORTSM",
			copyPortrait: () => null,
			PCStats: { getStateString: () => "" },
		});
		svc.getPartySize = () => 3;
		svc.game = { findPC: (id) => fakePC(id) };
		assert.equal(portraits.getControl(199 + p1.value)?.text, "", "label starts empty");
		svc.getVar = (name) => (name === "DLG_SPEAKER" ? p1.value : 0);
		svc.canLevelUp = () => false;
		portraitBinding.refresh();
		assert.equal(
			portraits.getControl(199 + p1.value)?.text,
			String.fromCharCode(154, 238, 238),
			"dialog icon padded with the BG2/EE blanks",
		);

		// BARTER_PC (Interface.cpp:3534) with no WIN_INV open: shopping icon 155.
		svc.getVar = (name) => (name === "BARTER_PC" ? p1.value : 0);
		portraitBinding.refresh();
		assert.equal(
			portraits.getControl(199 + p1.value)?.text,
			String.fromCharCode(155, 238, 238),
			"shopping icon when the PC is bartering (:335)",
		);
		svc.getVar = () => 0;
		svc.canLevelUp = () => true;
		portraitBinding.refresh();
		assert.equal(
			portraits.getControl(199 + p1.value)?.text,
			svc.isEE ? String.fromCharCode(238, 238) : String.fromCharCode(238, 238, 255),
			"level-up icon after the two blanks (BG2)",
		);
		if (svc.isEE) {
			// PORTRAITFLAG-1: its own place at the top right edge, beside the hit points.
			const points = portraits.getControl(99 + p1.value);
			const { levelUp } = points;
			assert.equal(levelUp.text, String.fromCharCode(255));
			assert.ok(points.frame.x + points.frame.w <= levelUp.frame.x, "clear of the digits");
			assert.ok(points.frame.w >= svc.getFont("NORMAL").stringSizeWidth("129/129"), "all fit");
			assert.ok(p1.frame.w - (levelUp.frame.x + levelUp.frame.w) <= 3, "at the right edge");
			assert.ok(levelUp.frame.y <= 4, "at the top");
			svc.canLevelUp = () => false;
			portraitBinding.refresh();
			assert.equal(levelUp.text, "");
			assert.equal(points.frame.w, 59, "the hit points are centred again");
			svc.canLevelUp = () => true;
			portraitBinding.refresh();
		}

		// SetupDamageInfo (PortraitWindow.py:25–81) — the blood overlay law:
		// clipping = HP ratio, animated 0x70→0xf7 red band, and a full grey
		// overlay for a dead portrait (:40–42, :61–64).
		const dmgPC = (pcID) => ({
			InParty: pcID,
			getName: () => `PC${pcID}`,
			getStat: (stat) =>
				stat === IE.IE_HITPOINTS
					? pcID === 1
						? 28
						: pcID === 2
							? 0
							: 10
					: stat === IE.IE_MAXHITPOINTS
						? 56
						: 0,
			SmallPortrait: "PORTSM",
			copyPortrait: () => null,
			PCStats: { getStateString: () => "" },
		});
		svc.game = { findPC: (id) => dmgPC(id) };
		portraitBinding.refresh();
		assert.equal(p1.clipping, 28 / 56, "blood overlay clips at the HP ratio (:31–38)");
		assert.ok(p1.overlayAnim.isPlaying(), "the blood overlay animates (Button.cpp:669–677)");
		assert.equal(p1.overlayAnim.begin.r, 0x70, "blood overlay starts at 0x70 (:62)");
		assert.equal(p1.tooltip, "PC1\n28/56", "tooltip carries name + ratio (:73–75)");
		assert.equal(p2.clipping, 0, "dead portrait gets the full grey overlay (:40–42)");
		assert.equal(p2.overlayAnim.begin.r, 64, "grey overlay colour is 64,64,64 (:41)");

		// Portrait HP text (control 99 + pcID). Upstream creates that label for
		// IWD1/IWD2 only (PortraitWindow.py:210–215, :77–81); the EE family prints
		// the same hp/maxhp law, so the port creates it for EE too (port addition).
		const hpLabel = portraits.getControl(99 + p1.value);
		if (svc.isEE) {
			assert.ok(hpLabel, "BG2:EE portrait carries the hp/max label");
			assert.equal(hpLabel.text, "28/56", "hp/max text (:80)");
			assert.equal(hpLabel.textColor.g, 255, "28/56 is the yellow band (:52)");
			assert.equal(hpLabel.textColor.r, 255);
			assert.equal(hpLabel.font, svc.getFont("NORMAL"), "EE has no NUMFONT row");
			assert.ok(hpLabel.frame.h >= 10, "the frame is one font line tall");
			const flags = portraits.getControl(199 + p1.value).frame;
			assert.ok(flags.y >= hpLabel.frame.y + hpLabel.frame.h, "icons under it (PORTRAITFLAG-1)");
			assert.ok(flags.y + flags.h <= p1.frame.h, "and still on the portrait");
		} else {
			assert.equal(hpLabel, null, "classic BG2 keeps the IWD-only label law");
		}

		// The AI control keeps the authored art on the EE family: upstream's
		// `SetSprites('GUIBTACT', 0, 46..49)` is the classic GUI-bug fix and the EE
		// packs author the icon themselves (port addition, see bindPortraitWindow).
		const guibtact = eng.cache.peekBamFactory("GUIBTACT");
		const paneRec = chu.windows.find((w) => w.windowId === 1);
		const authoredAi = chu.controls
			.slice(paneRec.firstControlIndex, paneRec.firstControlIndex + paneRec.controlCount)
			.find((c) => c.controlId === 6 && c.image && c.type === 0);
		if (guibtact && authoredAi) {
			const classicIcon = guibtact.getFrame(46, 0);
			const authoredIcon = eng.cache
				.peekBamFactory(authoredAi.image)
				.getFrame(authoredAi.frameUnpressed, authoredAi.cycle);
			if (svc.isEE) {
				assert.equal(ai.buttonImages?.[0], authoredIcon, "EE keeps GUILS10 cycle 10");
				assert.notEqual(ai.buttonImages?.[0], classicIcon, "no GUIBTACT override on EE");
			} else {
				assert.equal(ai.buttonImages?.[0], classicIcon, "classic keeps the GUIBTACT fix");
			}
		}

		// Restore the empty-party view for the assertions below.
		svc.game = eng.game;
		svc.getPartySize = () => eng.game.getPartySize(false);
		delete svc.getVar;
		delete svc.canLevelUp;

		// empty party: every portrait hidden (UpdatePortraitWindow)
		portraitBinding.refresh();
		for (let i = 0; i < 6; i++) assert.equal(portraits.getControl(i).isVisible(), false);

		const pc1 = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
		const pc2 = eng.createPartyMember({ classId: 1, level: 5, name: "MAGE" });
		eng.game.joinParty(pc1);
		eng.game.joinParty(pc2);
		assert.equal(portraitBinding.refresh(), true);
		assert.equal(portraits.getControl(0).isVisible(), true);
		assert.equal(portraits.getControl(1).isVisible(), true);
		assert.equal(portraits.getControl(2).isVisible(), false);
		const b0 = portraits.getControl(0);
		assert.equal(b0.value, 1);
		assert.equal(b0.state, ButtonState.LOCKED);
		assert.equal(b0.portrait.actor, pc1);
		// the demo disc lacks NOPORTSM, so the fallback picture may be absent
		if (eng.guiScript.gameData.getAnySprite("NOPORTSM", 0, 0, true)) {
			assert.ok(b0.flags & ButtonFlags.PICTURE);
			assert.ok(b0.picture, "the portrait picture is set");
		}
		const hp = pc1.getStat(IE.IE_HITPOINTS);
		const maxHP = pc1.getStat(IE.IE_MAXHITPOINTS);
		assert.equal(b0.tooltip, `${pc1.getName()}\n${hp}/${maxHP}`);

		// clicks: select (SELECT_REPLACE), shift deselects, control re-selects;
		// right-click with needControls opens the inventory page
		// (PortraitWindow.py:198–199 → OpenInventoryWindowClick, GUICommonWindows.py:306–309).
		b0.performAction(ControlAction.Click);
		b0.performAction(ControlAction.ShiftClick);
		b0.performAction(ControlAction.ControlClick);
		b0.performAction(ControlAction.RightClick);
		assert.deepEqual(picked, [
			[1, true, SELECT_REPLACE],
			[1, false, undefined],
			[1, true, undefined],
			[1, true, SELECT_REPLACE],
		]);
		// GUICommonWindows.py:288–291 is `import GUIINV; GUIINV.OpenInventoryWindow ()` — the
		// game's own module, resolved the way Python's sys.path resolves it, i.e. through
		// RunFunction (Interface.cpp:1959–1967); there is no facade member behind it.
		assert.deepEqual(
			runCalls.filter(([mod, fn]) => mod === "GUIINV" && fn === "OpenInventoryWindow"),
			[["GUIINV", "OpenInventoryWindow"]],
			"the right-click dispatched GUIINV.OpenInventoryWindow",
		);

		// PortraitWindow.py:218–220 — the global digit hotkeys select the PC
		// (GetPortraitButtons :92 + the per-PC binding share 0x31+slot upstream).
		assert.equal(events.dispatchEvent(EventMgr.createKeyEvent(0x31, true)), true);
		assert.equal(events.dispatchEvent(EventMgr.createKeyEvent(0x32, true)), true);
		assert.deepEqual(picked.slice(-2), [
			[1, true, SELECT_REPLACE],
			[2, true, SELECT_REPLACE],
		]);

		// selection and target borders, damage and death overlays.
		// EnablePortrait (:386–391): without a SelectionChangeHandler the frame
		// follows GemRB.GameIsPCSelected, i.e. EVERY selected PC carries it.
		single = pc1;
		target = pc2;
		svc.gameSelectPC(1, true);
		svc.gameSelectPC(2, true);
		portraitBinding.refresh();
		assert.equal(b0.portrait.selected, true);
		assert.equal(
			portraits.getControl(1).portrait.selected,
			true,
			"a second selected PC is marked too",
		);
		// The target frame is authored but never enabled: EnablePortrait sets border 0 only, and the
		// C++ enables border 0 for the hover pulse (GameControl.cpp:1317) — nothing in GemRB ever
		// lights border 1 (PW-4, r1877). The port used to, for the current target.
		assert.equal(b0.borders[0].enabled, true);
		assert.equal(b0.borders[1].enabled, false);
		assert.equal(
			[0, 1, 2, 3, 4, 5].some((i) => portraits.getControl(i)?.borders?.[1]?.enabled),
			false,
			"no portrait ever shows the yellow target frame",
		);
		assert.equal(
			portraits.getControl(1).borders[0].enabled,
			true,
			"the green frame is per PC, not per single selection",
		);
		assert.equal(portraits.getControl(2).borders[0].enabled, false, "unselected PCs stay unmarked");
		// A top window's handler narrows the frame to the single selection (:387).
		setSelectionChangeHandler(() => {}, svc);
		portraitBinding.refresh();
		assert.equal(b0.borders[0].enabled, true, "the single selection keeps the frame");
		assert.equal(
			portraits.getControl(1).borders[0].enabled,
			false,
			"no frame while a top window owns the selection",
		);
		setSelectionChangeHandler(null, svc);
		svc.gameSelectPC(2, false);
		portraitBinding.refresh();
		pc1.damage(3, 0, null, 0, 0, 0);
		portraitBinding.refresh();
		assert.equal(b0.portrait.hp, hp - 3);
		assert.equal(b0.portrait.dead, false);
		pc1.damage(hp, 0, null, 0, 0, 0);
		// STATE_DEAD itself lands in CheckOnDeath when the death animation ends
		// (Actor.cpp:5839); set it directly like a finished death.
		pc1.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
		portraitBinding.refresh();
		assert.equal(b0.portrait.dead, true);

		// state icons row packing (PortraitWindow.py:346–365): 3 cols classic, 4 EE
		pc2.PCStats.enableState(0);
		pc2.PCStats.enableState(1);
		pc2.PCStats.enableState(2);
		pc2.PCStats.enableState(3);
		pc2.PCStats.enableState(4);
		portraitBinding.refresh();
		// SetIcons (:352–362) prints the effect glyphs as the button label rows.
		const rows = portraits.getControl(1).text.split("\n");
		const cols = eng.isEE ? 4 : 3;
		assert.equal(rows.length, Math.ceil(5 / cols));
		assert.equal(rows[0].length, 5 % cols);

		// GemRB.RestParty (GUIScript.cpp:11597–11635): the {Error, ErrorMsg,
		// Cutscene} dict RealRestPress consumes. Without an area the check is
		// refused with the MayNotRest StrRef.
		const refused2 = eng.guiScript.restParty(15, 0, 1);
		assert.equal(refused2.Error, true);
		assert.equal(refused2.Cutscene, false);
		assert.equal(typeof refused2.ErrorMsg, "number");
		assert.ok(refused2.ErrorMsg > 0, "strings.2da resolves the refusal StrRef");
		// GemRB.DisplayString (GUIScript.cpp:12052–12067) → the feedback sink
		const shown = [];
		eng.onDisplayString = (text) => shown.push(text);
		eng.guiScript.displayString(refused2.ErrorMsg, ColorRed);
		assert.deepEqual(shown, [eng.getString(refused2.ErrorMsg)]);
		eng.onDisplayString = null;
		// a runnable rest uses only Area|NoRepeats and advances the clock
		const t0 = eng.game.gameTime;
		const rested = eng.guiScript.restParty(0, 0, 1);
		assert.equal(rested.Error, false);
		assert.equal(rested.ErrorMsg, -1);
		// Cutscene is Game::RestParty's return (drmtxt/player1d on this install)
		assert.equal(typeof rested.Cutscene, "boolean");
		assert.ok(eng.game.gameTime > t0, "the rest advanced the game time");
	});

	test(`BG2 ${edition} GUIW action bar binds the class row and dispatches actions`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		let chu = null;
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu);
		const manager = new WindowManager();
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
		const opened = [];
		const sounds = [];
		const pauseRequests = [];
		const binding = bindActionsWindow(win, {
			gs: eng.guiScript,
			game: eng.game,
			gameType: eng.gameType, // as the live host passes it (gui-window.js:707)
			isEE: eng.isEE,
			getFont: eng.cache.peekBamFont,
			gc: eng.control,
			spellCast: (actor, type, spell) => eng.spellCast(actor, type, spell),
			useItem: (actor, slot, header, force) => eng.useItem(actor, slot, header, force),
			openSpellbook: (type) => opened.push(["spells", type]),
			openEquipment: () => opened.push(["equipment"]),
			playSound: (ref) => sounds.push(ref),
			// The bar dispatches a modal press through GemRB.SetModalState (ActionsWindow.py:791–879,
			// r2208), so the fake carries the engine's own binding.
			SetModalState: (...args) => eng.guiScriptSvc().SetModalState(...args),
			ClearActions: (...args) => eng.guiScriptSvc().ClearActions(...args),
			getView: (name) => (name === "ACTWIN" ? win : null),
			gamePause: (mode, flags) => pauseRequests.push([mode, flags]),
			isBG2OrEE: true,
			isIWD1: false,
		});
		const clock = win.getControl(62);
		if (clock) {
			assert.ok(clock.animation, "the authored clock has its CGEAR animation");
			clock.performAction(ControlAction.Click);
			assert.deepEqual(pauseRequests, [[2, 0]]);
		}

		// no selection: the bar is hidden (EmptyControls)
		for (let i = 0; i < 12; i++) assert.equal(win.getControl(i).isVisible(), false);

		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 1 /* SELECT_REPLACE */);
		assert.equal(binding.refresh(), true);
		const row = pc.getActionButtonRow(new Array(12));
		// the talk button leads the BG2 row and sets the talk target mode
		assert.equal(row[0], 7 /* ACT_TALK */);
		assert.equal(win.getControl(0).tooltip, eng.getString(4933));
		const actionArt = eng.cache.peekBamFactory("GUIBTACT");
		const cursors = eng.cache.peekBamFactory("CURSORS");
		assert.equal(Boolean(win.getControl(63)?.supportsAction(ControlAction.Click)), eng.isEE);
		// ActionsWindow.py:1322–1325 gives the loot toggle OnPress only — no
		// tooltip — so the port carries no invented "Quick loot" literal (rule 13).
		if (eng.isEE) assert.equal(win.getControl(63).tooltip, "");
		for (const [state, frame] of [
			[ButtonState.UNPRESSED, 4],
			[ButtonState.PRESSED, 5],
			[ButtonState.SELECTED, 6],
			[ButtonState.DISABLED, 7],
		]) {
			assert.equal(win.getControl(0).getStateImage(state), actionArt.getFrame(frame));
		}
		win.getControl(0).performAction(ControlAction.Click);
		assert.equal(eng.control.getTargetMode(), TargetMode.Talk);
		// SetTargetMode installs the talk cursor on PORTWIN as a sprite
		// (GameControl.cpp:1256–1282 → :2650–2658); drawing it is
		// WindowManager::DrawCursor's job (:499–529), pinned in the interaction chapter.
		assert.equal(eng.control.getTargetActionCursor(TargetMode.Talk), cursors.getFrame(0, 18));
		// attack button (row slot 1 is a weapon for the default row; find ACT_ATTACK)
		const attackIdx = row.indexOf(15);
		if (attackIdx >= 0) {
			win.getControl(attackIdx).performAction(ControlAction.Click);
			assert.equal(eng.control.getTargetMode(), TargetMode.Attack);
		}
		// a fighter has no thief levels: stealth/thieving/search are disabled
		for (const act of [0, 1, 22]) {
			const idx = row.indexOf(act);
			if (idx >= 0) {
				const btn = win.getControl(idx);
				assert.equal(btn.state, ButtonState.DISABLED);
				// the BG2 disabled overlay (border 1) is enabled on disabled buttons
				assert.equal(btn.borders[1]?.enabled, true);
				assert.equal(btn.borders[1]?.filled, true);
			}
		}
		// an enabled action button keeps the overlay off
		assert.equal(win.getControl(0).borders[1]?.enabled, false);
		// cast opens the spellbook seam (a fighter has no spells: cast is absent/disabled)
		const castIdx = row.indexOf(2);
		if (castIdx >= 0 && win.getControl(castIdx).state !== ButtonState.DISABLED) {
			win.getControl(castIdx).performAction(ControlAction.Click);
			assert.deepEqual(opened.at(-1), ["spells", null]);
		}

		// equip a sword: the weapon button shows its icon; an amulet's equipment
		// ability (Location 3, amulet slot effects != 0) enables Use — a plain
		// sword header is Location 1 and backpack slots have effects 0.
		const { IE_INV_ITEM, Inventory } = await import("../src/core/Inventory.js");
		pc.inventory.addSlotItemRes("SW1H01", Inventory.getWeaponSlot(), 0, 0, 0);
		pc.inventory.addSlotItemRes("AMUL01", 0 /* amulet slot */, 0, 0, 0);
		// AMUL01's restored LoreToID keeps it unidentified until the player identifies it.
		pc.inventory.getSlotItem(0).Flags |= IE_INV_ITEM.IDENTIFIED;
		pc.PCStats.QuickWeaponSlots[0] = Inventory.getWeaponSlot();
		binding.refresh();
		const wIdx = row.indexOf(16 /* ACT_WEAPON1 */);
		assert.ok(wIdx >= 0, "the fighter row carries a weapon slot");
		assert.ok(win.getControl(wIdx).picture, "the weapon icon is set");
		const useIdx = row.indexOf(8);
		if (useIdx >= 0) {
			assert.notEqual(
				win.getControl(useIdx).state,
				ButtonState.DISABLED,
				"equipped ability enables Use",
			);
			win.getControl(useIdx).performAction(ControlAction.Click);
			// Use now opens the authored equipment sub-row (an ability icon button)
			const equipBtn = [...Array(12).keys()]
				.map((i) => win.getControl(i))
				.find((b) => b.picture && b.supportsAction(ControlAction.Click));
			assert.ok(equipBtn, "Use opens the equipment sub-row");
			equipBtn.performAction(ControlAction.Click); // uses item, returns to standard
		}

		// stop clears the actor's action queue
		pc.addAction?.("Wait(1)");
		const stopIdx = row.indexOf(21);
		if (stopIdx >= 0) {
			win.getControl(stopIdx).performAction(ControlAction.Click);
			assert.equal(pc.getNextAction(), null);
		}

		// a thief gets stealth, and pressing it toggles the modal state
		const thief = eng.createPartyMember({ classId: 4, level: 5, name: "THIEF" });
		eng.game.joinParty(thief);
		eng.game.selectActor(thief, true, 1);
		binding.refresh();
		const trow = thief.getActionButtonRow(new Array(12));
		const stealthIdx = trow.indexOf(0);
		const thievingIdx = trow.indexOf(1);
		assert.ok(thievingIdx >= 0);
		const thieving = win.getControl(thievingIdx);
		const tooltipRef = eng.gameData.loadTable("guibtact").queryFieldAsStrRef(1, 4);
		assert.equal(thieving.tooltip, eng.getString(tooltipRef).trim());
		assert.ok(binding.pressButton(thievingIdx));
		// ActionsWindow.py:1514–1517 — ACT_THIEVING has no SELECTED arm; the pick mode
		// is shown via the cursor, not the button state
		assert.equal(thieving.state, ButtonState.UNPRESSED);
		assert.equal(eng.control.getTargetMode(), TargetMode.Pick);
		assert.equal(eng.control.targetTypes, GA.NO_DEAD | GA.NO_SELF | GA.NO_ENEMY | GA.NO_HIDDEN);
		eng.control.resetTargetMode();
		binding.refresh();
		assert.equal(thieving.state, ButtonState.UNPRESSED);
		assert.ok(stealthIdx >= 0, "the thief row carries stealth");
		assert.notEqual(win.getControl(stealthIdx).state, ButtonState.DISABLED);
		thief.luckyRoll = () => 2; // hiding can fail, also in the dark (HIDEDARK-1)
		win.getControl(stealthIdx).performAction(ControlAction.Click);
		assert.equal(thief.Modal.State, Modal.Stealth);
		assert.deepEqual(sounds.at(-1), "act_07");
		binding.refresh();
		assert.equal(win.getControl(stealthIdx).state, ButtonState.SELECTED);
		win.getControl(stealthIdx).performAction(ControlAction.Click);
		assert.equal(thief.Modal.State, Modal.None);

		// group selection: talk/attack/stop + five formation presets
		eng.game.selectActor(pc, true, 0 /* SELECT_NORMAL */);
		binding.refresh();
		assert.equal(eng.game.selected.length, 2);
		assert.equal(win.getControl(0).tooltip, eng.getString(4933)); // talk
		assert.equal(win.getControl(2).tooltip, eng.getString(15924)); // stop
		assert.equal(win.getControl(1).getStateImage(), actionArt.getFrame(14), "group Attack art");
		assert.equal(win.getControl(3).supportsAction(ControlAction.Click), false);
		assert.equal(win.getControl(3).borders[1].enabled, false);
		for (let i = 0; i < 5; i++) {
			assert.ok(win.getControl(7 + i).flags & ButtonFlags.RADIOBUTTON);
			assert.equal(win.getControl(7 + i).tooltip, eng.getString(4935));
		}
		win.getControl(9).performAction(ControlAction.Click);
		assert.equal(eng.game.whichFormation, 2);
		binding.refresh();
		assert.equal(win.getControl(9).state, ButtonState.SELECTED);
		win.getControl(9).performAction(ControlAction.RightClick);
		assert.equal(win.getControl(10).picture, eng.cache.peekBamFactory("FORMA").getFrame(0, 0));
		win.getControl(10).performAction(ControlAction.Click);
		assert.equal(eng.game.formations[2], 10);
		assert.equal(eng.game.whichFormation, 2);
		assert.equal(
			win.getControl(0).tooltip,
			eng.getString(4933),
			"preset selection returns to the group row",
		);
	});

	test(`BG2 ${edition} GUIW message window appends, resizes and minimizes panes`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		let pack = null;
		let chu = null;
		for (const name of packs) {
			const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
			if (bytes) {
				pack = name;
				chu = parseChu(bytes, name);
				break;
			}
		}
		assert.ok(chu);
		const manager = new WindowManager();
		// MessageWindow.py:185,193 — the expand/contract buttons own global
		// PGUP/PGDOWN hotkeys (Button.cpp:690–724), registered on the EventMgr.
		const events = new EventMgr({ getMilliseconds: () => 0 });
		manager.setEventMgr(events);
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		const msg = loadWindow(12);
		const options = loadWindow(0);
		const portraits = loadWindow(1);
		const actions = loadWindow(3);
		const authoredWidth = msg.frame.w;
		const contractX = msg.getControl(3).frame.x;
		eng.game.setControlStatus(GS.DIALOGMASK, BitOp.NAND);
		// MWinBG's two GemRB calls come from the real facade: HasResource(bg, RES_MOS)
		// (MessageWindow.py:108) and GetSprite(bg, -1, 0, 0, 1) (":118) — the size flag is
		// part of the binding, so a fake returning a sprite would report no height at all.
		const facade = eng.guiScriptSvc();
		const binding = bindMessageWindow(
			msg,
			{
				game: eng.game,
				getWindowPack: () => pack, // GUICommon.GetWindowPack() for this harness
				hasResource: facade.hasResource,
				getImage: facade.getImage,
				getSprite: (...args) => facade.getSprite(...args),
				isAnyEE: edition === "EE",
			},
			// The panes MessageWindow.py:44–63 creates; the harness mounts them and hands
			// them in (the interim-UI deviation, decisions.md r2082).
			{ options, portrait: portraits, actions },
		);
		const area = msg.getControl(1);
		assert.ok(area.flags & TextAreaFlags.AutoScroll);
		assert.ok(area.flags & TextAreaFlags.ClearHistory);

		binding.append("Imoen: Ready for anything.");
		assert.ok(area.text.includes("Imoen: Ready for anything.\n"));

		// A new game starts at the compact size. SetMWSize (MessageWindow.py:154–174) changes
		// only y/h: the authored width and the authored button x stay as they are.
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.SMALLDIALOG);
		assert.equal(msg.frame.w, authoredWidth);
		assert.equal(msg.getControl(0).frame.x, contractX);
		assert.equal(msg.getControl(3).frame.x, contractX);
		assert.deepEqual(
			msg.scrollOffset(),
			new Point(),
			"window chrome stays fixed while its history scrolls",
		);
		// Init re-arms both buttons (MessageWindow.py:187,192 NAND-clear) and only
		// a non-init call at SMALL hides the contract (MessageWindow.py:241–242).
		assert.equal(msg.getControl(3).isVisible(), true, "init leaves the collapse button armed");
		const compactH = msg.frame.h;
		assert.ok(msg.getControl(0).frame.y >= 0 && msg.getControl(0).frame.y < compactH);
		// expand: compact -> medium -> large; the bottom edge stays fixed
		const bottom = msg.frame.y + msg.frame.h;
		msg.getControl(0).performAction(ControlAction.Click);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG);
		const mediumH = msg.frame.h;
		assert.ok(mediumH > compactH);
		msg.getControl(0).performAction(ControlAction.Click);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.LARGEDIALOG);
		assert.equal(msg.frame.y + msg.frame.h, bottom);
		assert.ok(msg.frame.h > mediumH);
		// The next EF_CONTROL tick disables expand at the maximum size
		// (MessageWindow.py:228–231).
		MessageWindow.updateControlStatus();
		assert.equal(msg.getControl(0).isDisabled(), true, "expand disabled at large");
		// contract: large -> medium -> small
		msg.getControl(3).performAction(ControlAction.Click);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG);
		msg.getControl(3).performAction(ControlAction.Click);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.SMALLDIALOG);
		assert.equal(msg.frame.h, compactH);
		MessageWindow.updateControlStatus();
		assert.equal(msg.getControl(3).isVisible(), false, "no collapse button at compact size");
		assert.equal(msg.getControl(0).isDisabled(), false, "expand re-armed below the maximum");

		// UpdateControlStatus binds PGUP/PGDOWN as global button hotkeys
		// (MessageWindow.py:185,193): size up/down without clicking the chrome.
		// The EF_CONTROL tick after each press re-arms the other button.
		assert.equal(events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.PGUP, true)), true);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG);
		MessageWindow.updateControlStatus();
		assert.equal(events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.PGDOWN, true)), true);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.SMALLDIALOG);

		// A dialogue forces LARGE and remembers the pre-dialogue size
		// (MessageWindow.py:218–239). The contract stays clickable: a click
		// shrinks for one tick, the next UpdateControlStatus re-expands and the
		// clicked size becomes the restore target (upstream quirk).
		eng.game.setControlStatus(GS.DIALOG, BitOp.OR);
		assert.equal(binding.refresh(), true);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.LARGEDIALOG);
		assert.equal(msg.getControl(3).performAction(ControlAction.Click), true);
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG);
		MessageWindow.updateControlStatus();
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.LARGEDIALOG);
		eng.game.setControlStatus(GS.DIALOG, BitOp.NAND);
		assert.equal(binding.refresh(), true);
		assert.equal(
			eng.game.controlStatus & GS.DIALOGMASK,
			GS.MEDIUMDIALOG,
			"restores the clicked pre-dialogue size",
		);
		MessageWindow.updateControlStatus();
		assert.equal(eng.game.controlStatus & GS.DIALOGMASK, GS.MEDIUMDIALOG, "no re-expansion");

		// the side-pane minimize buttons (MessageWindow.py:66–78)
		const optH = options.frame.h;
		options.getControl(10).performAction(ControlAction.Click);
		assert.equal(options.frame.h, 5);
		assert.ok(eng.game.controlStatus & GS.OPTIONPANE);
		options.getControl(10).performAction(ControlAction.Click);
		assert.equal(options.frame.h, optH);
		assert.equal(eng.game.controlStatus & GS.OPTIONPANE, 0);
		portraits.getControl(8).performAction(ControlAction.Click);
		assert.equal(portraits.frame.h, 5);
		assert.ok(eng.game.controlStatus & GS.PORTRAITPANE);

		// ToggleMenuWindow (MessageWindow.py:81–82) — the Left_Interface keymap row.
		toggleMenuWindow();
		assert.equal(options.frame.h, 5);
		assert.ok(eng.game.controlStatus & GS.OPTIONPANE);
		toggleMenuWindow();
		assert.equal(options.frame.h, optH);
		assert.equal(eng.game.controlStatus & GS.OPTIONPANE, 0);

		// EF_CONTROL (Interface.cpp:746–755): CS_HIDEGUI mirrors the HIDE_CUT
		// group's Invisible flag, then MessageWindow.UpdateControlStatus re-arms
		// the pane. The loop flag is a boot-closure property, faked here.
		const hudWins = [msg, options, portraits, actions];
		const flags = { eventFlag: 0 };
		// boot.js's GUI_SCRIPT_MODULES map, reduced to the one loop-driven row.
		const runGUIScript = (moduleName, fnName) =>
			moduleName === "MessageWindow" && fnName === "UpdateControlStatus"
				? MessageWindow.updateControlStatus()
				: null;
		eng.game.setControlStatus(GS.HIDEGUI, BitOp.OR);
		flags.eventFlag |= EventFlags.CONTROL;
		assert.equal(consumeControlFlag(eng.game, flags, runGUIScript), true);
		assert.equal(flags.eventFlag & EventFlags.CONTROL, 0, "flag cleared after the toggle");
		for (const win of hudWins) assert.ok(win.flags & ViewFlags.Invisible, "HIDE_CUT hidden");
		eng.game.setControlStatus(GS.HIDEGUI, BitOp.NAND);
		flags.eventFlag |= EventFlags.CONTROL;
		assert.equal(consumeControlFlag(eng.game, flags, runGUIScript), true);
		for (const win of hudWins) assert.equal(win.flags & ViewFlags.Invisible, 0, "HIDE_CUT shown");
	});
}
