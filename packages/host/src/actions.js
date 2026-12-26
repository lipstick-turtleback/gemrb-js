// SPDX-License-Identifier: GPL-2.0-or-later
import { LOG_LEVEL, mainLogger, TargetMode } from "@gemrb-js/engine";

const SELECT_REPLACE = 1;

/**
 * What the bars around the game, its keys and the portraits do.
 * @param {object} eng boot result
 * @param {() => object | null} getWindows the windows of the game, null until they are open
 * @param {{ focus: () => void, changed: () => void }} options `changed` is called when a window may have opened or closed
 */
export function createActions(eng, getWindows, { focus, changed }) {
	const gc = eng.control;
	const hasModal = () => Boolean(getWindows()?.hasModal());
	const allowed = () => eng.canIssuePlayerCommand() && !hasModal();
	const refuse = (what, data) =>
		mainLogger.event(LOG_LEVEL.MESSAGE, "GUI", data, "{} unavailable in the current state", what);
	const toggle = (method, name) => () => {
		const windows = getWindows();
		if (windows) windows[method]();
		else mainLogger.warning("GUI", "Open{}: the windows of the game are not open yet", name);
	};

	const actions = {
		game() {
			getWindows()?.closeTop();
			focus();
		},
		inventory: toggle("toggleInventory", "InventoryWindow"),
		record: toggle("toggleRecords", "RecordsWindow"),
		options: toggle("toggleOptions", "OptionsWindow"),
		journal: toggle("toggleJournal", "JournalWindow"),
		map: toggle("toggleMap", "MapWindow"),
		wizard: toggle("toggleSpellbook", "SpellbookWindow"),
		priest: toggle("togglePriestSpellbook", "PriestSpellbookWindow"),
		// Interface::TogglePause, not forced, as every pause control does (Clock.py:20 GamePause(2, 0)); it is
		// refused in cutscenes (PAU-4)
		pause: () => eng.togglePause(),
		rest() {
			getWindows()?.closeTop();
			void eng.restParty();
		},
	};

	return {
		actions: new Set(Object.keys(actions)),
		invoke(action) {
			if (!allowed()) return refuse("Menu action", { action });
			if (!actions[action]) {
				// keymap.2da has a row for it, and there is no window yet
				mainLogger.event(LOG_LEVEL.WARNING, "GUI", { action }, "Menu action has no window yet");
				return;
			}
			actions[action]();
			changed();
		},
		getTarget: () => gc.overMe,
		/** A click on a portrait. */
		pick(pc, add) {
			if (!pc || !allowed()) return refuse("Party portrait", { pc: pc?.InParty });
			const windows = getWindows();
			const page = windows?.getTopPage();
			if (page === "inventory" || page === "records") {
				// InventoryCommon.py:161–171: what is held is given first
				if (!windows.giveItem(pc)) windows.selectPC(pc);
				changed();
			} else if (windows?.hasTopWindow()) eng.game.selectPCSingle(pc.InParty);
			else if (gc.getTargetMode() !== TargetMode.None) gc.performActionOn(pc);
			else if (add) eng.game.selectActor(pc, !eng.game.selected.includes(pc));
			else gc.selectActor(pc.InParty);
		},
		openInventory(pc) {
			if (!pc || !allowed()) return;
			const windows = getWindows();
			if (windows?.getTopPage() === "inventory") {
				windows.selectPC(pc);
				return;
			}
			eng.game.selectActor(pc, true, SELECT_REPLACE);
			actions.inventory();
			changed();
		},
		selectAll() {
			if (allowed() && !getWindows()?.hasTopWindow()) eng.game.selectActor(null, true);
		},
		/** GUICommonWindows.CloseTopWindow (GUICommonWindows.py:130–135), by the G key and by Escape. */
		closeTop() {
			const windows = getWindows();
			if (!windows?.hasTopWindow()) {
				mainLogger.event(LOG_LEVEL.DEBUG, "GUI", {}, "CloseTopWindow: no top window is open");
				return;
			}
			windows.closeTop();
			changed();
		},
	};
}
