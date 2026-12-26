// r1879 — the top-window lifecycle half of GUIScripts/GUICommonWindows.py that
// the wide gui-common-windows pin does not reach: SetTopWindow (:231–268) as a
// law of its own (same-window no-op, previous-closes-first ordering, the null
// window), the initer/selection-handler ordering and the GainedFocus re-arm of
// CreateTopWinLoader (:176–229), the pause bookkeeping when a second pausing top
// window replaces the first (:203–207 vs :163–165), the IWD2 and Hide-Interface
// branches of TopWindowClosed (:137–167), the unfocused half of CloseTopWindow
// (:130–135) and the prerequisites of SnapPortraitWindow (:275–286).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { getScriptingView, viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import {
	closeTopWindow,
	createTopWinLoader,
	getSelectionChangeHandler,
	portraitButtonOnPress,
	setSelectionChangeHandler,
	setTopWindow,
	snapPortraitWindow,
	topWindowClosed,
} from "../src/GUIScripts/GUICommonWindows.js";
import { GS } from "../src/GUIScripts/MessageWindow.js";

const SELECT_REPLACE = 0x01; // GUIDefines.py:188

function makeManager() {
	return new WindowManager({
		getScreenSize: () => ({ w: 1024, h: 768 }),
		getMilliseconds: () => 0,
	});
}

/** A window registered under a scripting alias (GemRB.GetView's WIN_TOP …). */
function named(mgr, name, controlId = 0) {
	const win = mgr.makeWindow(new Region(0, 0, 40, 20));
	assert.ok(viewAddAlias(win, name, controlId), `alias ${name}`);
	return win;
}

/** The `svc` seam GUICommonWindows.py's `GemRB.*` globals arrive through. */
function makeSvc(over = {}) {
	const vars = new Map();
	const svc = {
		game: { controlStatus: 0 },
		isPST: false,
		isIWD2: false,
		getView: null,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		getSystemVariable: (id) => (id === 1 ? 1024 : 768),
		gamePause: () => 0,
		gameGetSelectedPCSingle: () => 7,
		gameGetFirstSelectedPC: () => null,
		gameSelectPCSingle: () => {},
		gameSelectPC: () => {},
		gameIsPCSelected: () => false,
		...over,
	};
	svc.getView ??= (name, id = 0) => getScriptingView(name, id);
	return svc;
}

/** Reset the module-global selection handler and drop every open window so one
 * test's WIN_TOP alias cannot answer the next test's GetView. */
function cleanup(mgr, svc) {
	setSelectionChangeHandler(null, svc);
	for (const win of mgr.windows.slice()) win.close();
	mgr.destroyClosedWindows();
}

test("SetTopWindow: the same window is a no-op (GUICommonWindows.py:232–234)", () => {
	const mgr = makeManager();
	const svc = makeSvc();
	const win = named(mgr, "WIN_TOP");
	const calls = [];
	svc.gameGetSelectedPCSingle = () => {
		calls.push("selected");
		return 7;
	};
	svc.gameSelectPCSingle = (pc) => calls.push(["single", pc]);

	setTopWindow(win, () => calls.push("handler"), svc);
	assert.equal(mgr.isOpenWindow(win), true, "the window is not closed");
	assert.equal(getScriptingView("WIN_TOP", 0), win);
	assert.deepEqual(calls, [], "the query and the re-selection are both skipped");
	cleanup(mgr, svc);
});

test("SetTopWindow: the previous window closes before the alias, and the selection is restored last", () => {
	const mgr = makeManager();
	const svc = makeSvc({ gameGetFirstSelectedPC: () => 3 });
	const prev = named(mgr, "WIN_TOP");
	const next = mgr.makeWindow(new Region(0, 0, 100, 60));
	const seen = [];
	svc.gameSelectPCSingle = (pc) => seen.push([pc, getScriptingView("WIN_TOP", 0)]);

	setTopWindow(next, () => {}, svc);
	assert.equal(mgr.isOpenWindow(prev), false, ":256 — the previous top window closes");
	assert.equal(getScriptingView("WIN_TOP", 0), next, ':259 — AddAlias("WIN_TOP")');
	assert.equal(mgr.getFocusWindow(), next, ":260 — Focus()");
	assert.deepEqual(
		seen.map(([pc]) => pc),
		[3, 7],
		":266 installs the handler (first-selected single-select), :268 restores the selection",
	);
	for (const [pc, alias] of seen)
		assert.equal(alias, next, `pc ${pc} selected only after the alias`);
	cleanup(mgr, svc);
});

test("SetTopWindow(null): closes the open top window, clears the handler, re-selects nothing", () => {
	const mgr = makeManager();
	const svc = makeSvc();
	const top = named(mgr, "WIN_TOP");
	setSelectionChangeHandler(() => {}, svc);
	assert.ok(getSelectionChangeHandler(), "a handler is installed");
	const selects = [];
	svc.gameSelectPCSingle = (pc) => selects.push(pc);

	setTopWindow(null, null, svc);
	assert.equal(getSelectionChangeHandler(), null, ":270 — SetSelectionChangeHandler(None)");
	assert.equal(mgr.isOpenWindow(top), false, ":256 — the open top window still closes");
	assert.equal(getScriptingView("WIN_TOP", 0), null, "aliases go with the closed window");
	assert.deepEqual(selects, [], ":268 — the re-selection lives in the `if window` branch");

	// Without the handler the portrait press takes the multi-select path again.
	svc.gameSelectPC = (...args) => selects.push(args);
	portraitButtonOnPress({ getValue: () => 4 }, svc);
	assert.deepEqual(selects, [[4, true, SELECT_REPLACE]], ":337–344");
	cleanup(mgr, svc);
});

test("CreateTopWinLoader: flags → initer → selection handler → SetTopWindow; GainedFocus re-arms", () => {
	const mgr = makeManager();
	const svc = makeSvc();
	const events = [];
	svc.loadWindow = () => mgr.makeWindow(new Region(0, 0, 100, 60));
	const initer = (win) =>
		events.push([
			"initer",
			getScriptingView("WIN_TOP", 0),
			(win.flags & WindowFlags.AlphaChannel) === 0,
		]);
	const handler = (win) => events.push(["sel", getScriptingView("WIN_TOP", 0), win]);

	const loader = createTopWinLoader(
		svc,
		40,
		"GUIW",
		(id, pack, pos) => svc.loadWindow(id, pack, pos),
		initer,
		handler,
		false,
	);
	const win = loader();
	assert.ok(win instanceof Window);
	assert.deepEqual(
		events.map(([kind, alias]) => [kind, alias === null ? "no alias" : "WIN_TOP"]),
		[
			["initer", "no alias"],
			["sel", "no alias"],
			["sel", "WIN_TOP"],
		],
		":186–196 — initer, then the handler, both before SetTopWindow's AddAlias; the alias is live for the handler run SetTopWindow's own Focus() triggers (:190–192, :260)",
	);
	assert.equal(
		events[0][2],
		true,
		":184 — WF_ALPHA_CHANNEL is cleared before the initer sees the flags",
	);
	for (const event of events) assert.equal(event[2] === true || event[2] === win, true);

	// :190–192 — the handler is also the window-level OnFocus response.
	const other = mgr.makeWindow(new Region(0, 0, 10, 10));
	mgr.focusWindow(other);
	mgr.focusWindow(win);
	assert.equal(
		events.filter(([kind]) => kind === "sel").length,
		3,
		"GainedFocus re-runs the handler",
	);
	assert.equal(events.at(-1)[1], win, "and it is handed the aliased window");
	cleanup(mgr, svc);
});

test("CreateTopWinLoader: a replacing pausing window restores the pause before it captures (:203–207 vs :163–165)", () => {
	const mgr = makeManager();
	const svc = makeSvc();
	svc.loadWindow = () => mgr.makeWindow(new Region(0, 0, 100, 60));
	let paused = false;
	const pauses = [];
	svc.gamePause = (mode) => {
		pauses.push(mode);
		if (mode === 3) return paused ? 1 : 0; // GamePause(3, …) is a query (GUIScript.cpp:10159)
		paused = mode === 1;
		return 0;
	};
	const pausingLoader = (id) =>
		createTopWinLoader(
			svc,
			id,
			"GUIW",
			(a, pack, pos) => svc.loadWindow(a, pack, pos),
			null,
			null,
			true,
		);

	const first = pausingLoader(41)();
	assert.deepEqual(pauses, [3, 1], ":204 query, :205 quiet+forced pause");
	assert.equal(paused, true);

	// Opening the second pauses closes the first: its TopWindowClosed restores the
	// state the FIRST window captured (unpaused) before the second queries.
	const second = pausingLoader(42)();
	assert.deepEqual(
		pauses,
		[3, 1, 0, 3, 1],
		"restore, then re-query the restored state, then pause",
	);
	assert.equal(paused, true, "the second window owns the pause now");

	second.close();
	assert.deepEqual(pauses, [3, 1, 0, 3, 1, 0], ":165 — closing it restores what it captured");
	assert.equal(paused, false);
	cleanup(mgr, svc);
});

test("TopWindowClosed: the IWD2 path swaps MsgSys back and never re-shows the hidden bars", () => {
	const mgr = makeManager();
	const svc = makeSvc({ isIWD2: true });
	const gameWin = named(mgr, "GAMEWIN");
	gameWin.setDisabled(true);
	const actWin = named(mgr, "ACTWIN");
	const msgWin = named(mgr, "MSGWIN");
	const invFeedback = named(mgr, "MsgSys", 1);
	const bigMsg = named(mgr, "MsgSys", 0);
	actWin.setVisible(false);
	msgWin.setVisible(false);
	bigMsg.setVisible(false);
	// A Window is a ScrollView: its children live in contentView (ScrollView.cpp:94),
	// so the membership check has to go through containsView.
	msgWin.addSubview(invFeedback);
	assert.equal(msgWin.containsView(invFeedback), true);

	// Force the pause bookkeeping to "nothing captured" so this case measures the
	// window switches only.
	createTopWinLoader(svc, 43, "GUIW", () => null)();
	topWindowClosed(null, svc);

	assert.equal(msgWin.containsView(invFeedback), false, ":160 — RemoveSubview(InvFeedback)");
	assert.equal(
		getScriptingView("MsgSys", 1),
		null,
		":160 — delete=True drops the MsgSys 1 alias, so the next inventory rebuilds the overlay (CHU-47)",
	);
	assert.equal(bigMsg.isVisible(), true, ":161 — the full MsgSys comes back");
	assert.equal(actWin.isVisible(), false, ":155 — IWD2/PST skip the ACTWIN/MSGWIN re-show");
	assert.equal(msgWin.isVisible(), false, "the small message window stays hidden");
	assert.equal(gameWin.isDisabled(), false, ":153 — GAMEWIN is usable again");
	cleanup(mgr, svc);
});

test("TopWindowClosed/CreateTopWinLoader: a hidden game GUI is left hidden (:155, :203)", () => {
	const mgr = makeManager();
	const svc = makeSvc();
	svc.game.controlStatus = GS.HIDEGUI;
	svc.loadWindow = () => mgr.makeWindow(new Region(0, 0, 100, 60));
	const actWin = named(mgr, "ACTWIN");
	const msgWin = named(mgr, "MSGWIN");
	assert.equal(actWin.isVisible(), true);

	const win = createTopWinLoader(svc, 44, "GUIW", (id, pack, pos) =>
		svc.loadWindow(id, pack, pos),
	)();
	assert.equal(actWin.isVisible(), true, "IsGameGUIHidden keeps the declutter from running");
	assert.equal(msgWin.isVisible(), true);

	win.close();
	assert.equal(actWin.isVisible(), true, "and the close half does not turn them on either");
	assert.equal(msgWin.isVisible(), true);
	cleanup(mgr, svc);
});

test("CloseTopWindow: the window has to be the focus one (:130–135)", () => {
	const mgr = makeManager();
	const svc = makeSvc();
	const win = named(mgr, "WIN_TOP");
	const other = mgr.makeWindow(new Region(0, 0, 10, 10));
	mgr.focusWindow(other);
	assert.equal(win.hasFocus(), false);

	closeTopWindow(svc);
	assert.equal(mgr.isOpenWindow(win), true, "`window.HasFocus == True` is a real gate");
	assert.equal(win.isVisible(), true);

	mgr.focusWindow(win);
	closeTopWindow(svc);
	assert.equal(mgr.isOpenWindow(win), false, "a focused top window closes");
	cleanup(mgr, svc);
});

// ── SnapPortraitWindow prerequisites (GUICommonWindows.py:275–286) ─────────

/** PORTWIN beside a WIN_TOP, with the control 0 the snap maths reads. */
function snapScene(mgr) {
	const port = mgr.makeWindow(new Region(600, 100, 200, 400));
	const bottom = new Button(new Region(0, 0, 100, 20));
	bottom.controlId = 0;
	port.addSubview(bottom);
	assert.equal(port.getControl(0), bottom);
	assert.ok(viewAddAlias(port, "PORTWIN"));
	const top = mgr.makeWindow(new Region(500, 40, 120, 30));
	assert.ok(viewAddAlias(top, "WIN_TOP"));
	return port;
}

/** `svc` carrying the three prerequisites plus the snap maths inputs. */
function snapSvc(over = {}) {
	return makeSvc({
		getVar: (name) => (name === "GUIEnhancements" ? 64 : 0), // GE_SNAP_PORTWIN = 64 (GUIDefines.py)
		getPartySize: () => 6,
		...over,
	});
}

test("SnapPortraitWindow: PST, IWD2, the GUIEnhancements bit and a 800-px screen all skip the snap (:277–283)", () => {
	const mgr = makeManager();
	const port = snapScene(mgr);

	// :277–278 — no vertical window on PST/IWD2.
	for (const flag of ["isPST", "isIWD2"]) {
		snapPortraitWindow(true, snapSvc({ [flag]: true }));
		assert.equal(port.frame.x, 600, `${flag} never snaps`);
	}
	// :279–280 — the GE_SNAP_PORTWIN opt-in gates snapping only.
	snapPortraitWindow(true, snapSvc({ getVar: () => 0 }));
	assert.equal(port.frame.x, 600, "GUIEnhancements & 64 == 0 and snap → return");
	snapPortraitWindow(true, snapSvc({ getVar: () => 63 }));
	assert.equal(port.frame.x, 600, "all the other enhancement bits do not count");
	// :281–283 — pointless below 800 px.
	snapPortraitWindow(true, snapSvc({ getSystemVariable: (id) => (id === 1 ? 800 : 768) }));
	assert.equal(port.frame.x, 600, "800 is not > 800");
	// :285–286 — everything cleared: PortraitWindow.SnapPortraitWindow runs.
	snapPortraitWindow(true, snapSvc());
	assert.equal(port.frame.x, 620, "topWin.x + topWin.w");
	assert.equal(port.frame.y, 40, "the space rule lifts it to the top window's line");
	cleanup(mgr, snapSvc());
});

test("SnapPortraitWindow: the unsnap is not gated by the GUIEnhancements bit (:279)", () => {
	const mgr = makeManager();
	const port = snapScene(mgr);
	snapPortraitWindow(true, snapSvc());
	assert.equal(port.frame.x, 620, "snapped first (OriginalH is now known)");

	snapPortraitWindow(false, snapSvc({ getVar: () => 0 }));
	assert.equal(port.frame.x, 1024 - 200, "screenW - width, with no GE bit set");
	assert.equal(port.frame.h, 400, "the authored height is restored");
	cleanup(mgr, snapSvc());
});

test("CreateTopWinLoader: no OPTWIN/GAMEWIN is tolerated, the window still opens", () => {
	const mgr = makeManager();
	const svc = makeSvc();
	svc.loadWindow = () => mgr.makeWindow(new Region(0, 0, 100, 60));
	const btn = new Button(new Region(0, 0, 10, 10));
	btn.controlId = 5;

	const win = createTopWinLoader(svc, 45, "GUIW", (id, pack, pos) => svc.loadWindow(id, pack, pos))(
		btn,
	);
	assert.ok(win instanceof Window);
	assert.equal(getScriptingView("WIN_TOP", 0), win);
	assert.equal(btn.state, ButtonState.UNPRESSED, "no OPTWIN → the pressed state is never set");
	assert.equal(svc.getVar("OPTBTN") ?? 0, 0);
	cleanup(mgr, svc);
});
