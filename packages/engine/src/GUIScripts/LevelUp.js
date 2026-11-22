// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/LevelUp.py
// Purpose: Level-up information window (GUIREC 3).
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { IE } from "../includes/ie_stats.js";
import { getActorClassTitle } from "./GUICommon.js";

/** GetLevelUpNews (LevelUp.py:319–440) — the stat improvements gained on level up.
 * The port covers HP, saving throws, THAC0 and lore; the spell-slot, proficiency,
 * skill, backstab and lay-on-hands limbs arrive with their selection sub-windows. */
export function getLevelUpNews(pc, old, getString, profPoints = 0) {
	let news = `${getString(5259)}\n\n`;
	if (profPoints > 0) news += `${getString(5271)}: ${profPoints}\n\n`;
	const saveRefs = [5277, 5278, 5279, 5282, 5292];
	let changed = false;
	for (let i = 0; i < 5; i++) {
		const cur = pc.getStat(IE.IE_SAVEVSDEATH + i);
		if (cur < old.saves[i]) {
			news += `${getString(saveRefs[i])}: ${old.saves[i] - cur}\n`;
			changed = true;
		}
	}
	if (changed) news += "\n";
	const thaco = pc.getStat(IE.IE_TOHIT);
	if (thaco < old.thaco) news += `${getString(5305)}: ${old.thaco - thaco}\n\n`;
	const hp = pc.getStat(IE.IE_MAXHITPOINTS);
	if (hp !== old.hp) news += `${getString(5293)}: ${hp - old.hp}\n`;
	const lore = pc.getStat(IE.IE_LORE);
	if (lore > old.lore) news += `${getString(5377)}: ${lore - old.lore}\n\n`;
	return news;
}

/** OpenLevelUpWindow (LevelUp.py:52–277) — first slice: apply the engine level-up
 * (atomic, maximum HP) and show the resulting news. Deviation: the proficiency /
 * skill / spell selection sub-windows are pending, so their buttons stay disabled
 * and Done is enabled immediately (the engine auto-assigns them); the level-up is
 * applied on open, mirroring the irreversible setup phase upstream. */
export async function openLevelUpWindow(pc, services) {
	const { loadWindow, getString, gameData, levelUp } = services;
	const window = loadWindow(3);
	if (!window) return;
	// hide the "Character Generation" title (LevelUp.py:60–62, BG2/EE)
	window.getControl(0x1000007e)?.removeFromSuperview();
	const old = {
		hp: pc.getStat(IE.IE_MAXHITPOINTS),
		thaco: pc.getStat(IE.IE_TOHIT),
		lore: pc.getStat(IE.IE_LORE),
		saves: [0, 1, 2, 3, 4].map((i) => pc.getStat(IE.IE_SAVEVSDEATH + i)),
	};
	const result = await levelUp?.(pc);
	const news = getLevelUpNews(pc, old, getString, result?.profPoints ?? 0);

	// name and class title (LevelUp.py:73–82)
	window.getControl(0x10000000 + 90)?.setText(pc.getScriptName?.() ?? pc.name ?? "");
	window.getControl(0x10000000 + 106)?.setText(getActorClassTitle(pc, gameData, getString));

	const area = window.getControl(110);
	area?.setText(news);
	// Info button (125) alternates news / stat overview (LevelUpInfoPress); the
	// overview limb is pending, so it keeps the news for now.
	const info = window.getControl(125);
	info?.setText(getString(13707));
	info?.setAction(ControlAction.Click, () => area?.setText(news));

	const done = window.getControl(0);
	done?.setText(getString(11962));
	done?.setAction(ControlAction.Click, () => window.close());
	done?.setState(ButtonState.UNPRESSED);

	// Proficiency / skill / spell selection buttons await their sub-windows.
	for (const id of [
		1, 2, 3, 4, 5, 6, 17, 18, 19, 20, 21, 22, 23, 24, 112, 113, 114, 115, 116, 117, 118, 120, 121,
		122, 123, 126,
	]) {
		window.getControl(id)?.setState(ButtonState.DISABLED);
	}
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
}
