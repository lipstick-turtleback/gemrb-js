// SPDX-License-Identifier: GPL-2.0-or-later

import { IE } from "../includes/ie_stats.js";

function findUnsignedRow(table, column, value, start = 0) {
	if (!table) return -1;
	const index = table.getColumnIndex(column);
	if (index < 0) return -1;
	for (let row = start; row < table.getRowCount(); row++) {
		if (table.queryFieldUnsigned(row, index) === value) return row;
	}
	return -1;
}

/**
 * GetWindowPack (GUICommon.py:21–71) — pick the GUIW* CHU window pack by screen
 * size and resource presence. GemRB reads SV_WIDTH/SV_HEIGHT from the video
 * driver (GUIScript.cpp:7481–7494 → VideoDriver::GetWidth/Height); our engine
 * has no video driver, so the host passes its screen dimensions through the
 * `width`/`height` params (port seam, docs/engine/decisions.md). `hasChu` is
 * the HasResource("GUIW##", RES_CHU, 1) seam — GameData::exists silent
 * (ResourceManager.cpp:120–163). PST/BG1 (GUICommon.py:25–28) and the
 * widescreen-mod branch (:42–46) are ported but boot only supports BG2, so
 * the game checks arrive as flags the host derives from the game type.
 */
export function getWindowPack({
	width,
	height,
	isPST = false,
	isBG1 = false,
	isAnyEE = false,
	hasWideScreenMod = false,
	hasChu,
}) {
	const defaultPack = isPST ? "GUIWORLD" : "GUIW"; // GUICommon.py:25–28
	// GUICommon.py:42–46: the widescreen mod only ever modifies guiw08/guiw10.
	if (hasWideScreenMod) {
		if (isBG1 || isPST) return defaultPack;
		return "GUIW10";
	}
	if (isAnyEE) {
		// GUICommon.py:48–71. guiw12/16/20-variants aside, the EE chain is
		// 20 → 19 → 13 → 10; the commented-out 09/08/12/16 bands are dead
		// upstream code ("misaligned message window", "very incomplete").
		if (height >= 1500 && hasChu("GUIW20")) return "GUIW20";
		if (height >= 768 && width >= 1920 && hasChu("GUIW19")) return "GUIW19";
		if (height >= 768 && width > 1200 && hasChu("GUIW13")) return "GUIW13";
		return "GUIW10";
	}
	if (height >= 768 && hasChu("GUIW10")) return "GUIW10"; // GUICommon.py:62–63
	if (height >= 600 && hasChu("GUIW08")) return "GUIW08"; // GUICommon.py:64–65
	// fallback to the smallest resolution (GUICommon.py:68)
	return defaultPack;
}

/** GetActorClassTitle (GUICommon.py:263–303) for the BG2 class tables. */
export function getActorClassTitle(actor, gameData, getString) {
	const title = actor.getStat(IE.IE_TITLE1);
	if (title) return getString(title);

	const classText = gameData.loadTable("clastext", true);
	const classes = gameData.loadTable("classes", true);
	const kits = gameData.loadTable("kitlist", true);
	const classRow = (id) => classText?.findTableValue("CLASSID", id) ?? -1;
	const mixedTitle = (row) =>
		getString(classText?.queryFieldSigned(row, classText.getColumnIndex("MIXED")));
	const row = classRow(actor.getStat(IE.IE_CLASS));
	const multi = classes?.queryFieldUnsigned(classText?.getRowName(row) ?? "", "MULTI") ?? 0;
	const flags = actor.getStat(IE.IE_MC_FLAGS);

	// GUICommon.py:305–325 accepts both the indexed and usability flag encodings.
	const kit = actor.getStat(IE.IE_KIT) >>> 0;
	let kitRow = (kit & 0xc000) === 0x4000 ? kit & 0xfff : 0;
	if (!kitRow && kit !== 0x4000) kitRow = Math.max(0, findUnsignedRow(kits, "UNUSABLE", kit, 1));
	const kitTitle = () => getString(kits?.queryFieldSigned(kitRow, kits.getColumnIndex("MIXED")));

	if (multi) {
		// GUICommon.py:371–431 uses MC_WAS_ID for the previous class, and the
		// other bit of the class combination for the new class.
		const previous = flags & IE.MC_WAS_ANY;
		if (previous) {
			const oldName = classes.getRowName(findUnsignedRow(classes, "MC_WAS_ID", previous));
			const oldRow = classText?.getRowIndex(oldName) ?? -1;
			const kitted = kitRow
				? classRow(kits?.queryFieldUnsigned(kitRow, kits.getColumnIndex("CLASS")))
				: -1;
			for (let id = 1; id < 16; id++) {
				if (!(multi & (1 << (id - 1)))) continue;
				const next = classRow(id);
				if (next === oldRow || next < 0) continue;
				return [
					kitted === oldRow && kitRow ? kitTitle() : mixedTitle(oldRow),
					kitted === next ? kitTitle() : mixedTitle(next),
				].join(" / ");
			}
		}
		return mixedTitle(row);
	}

	if (flags & IE.MC_FALLEN_PALADIN) return getString(10371);
	if (flags & IE.MC_FALLEN_RANGER) return getString(10369);
	return kitRow ? getString(kits?.queryFieldSigned(kitRow, 2)) : mixedTitle(row);
}

/** SetCurrentDateTokens / SetFullDateTokens (GUICommon.py:682–722). */
export function setCurrentDateTokens(stats, game, time, getString) {
	// GUIScript.cpp:4775–4781 converts the game clock to seconds.
	const seconds = Math.floor(game.gameTime / time.defaultTicksPerSec);
	const partyTime = seconds - Math.floor((stats.JoinDate - stats.AwayTime) / 15);
	const days = Math.floor(partyTime / 7200);
	const hours = Math.floor((partyTime - days * 7200) / 300);
	const tokens = game.services.getTokenDictionary();
	tokens.set("GAMEDAYS", String(days));
	tokens.set("HOUR", String(hours));
	const hourText = getString(hours === 1 ? 10701 : 10700);
	if (!days) return hourText;
	return [getString(days === 1 ? 10698 : 10697), getString(10699), hourText].join(" ");
}
