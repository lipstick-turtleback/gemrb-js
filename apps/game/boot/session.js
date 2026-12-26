// SPDX-License-Identifier: GPL-2.0-or-later
// One engine per page (ONEENGINE-1): what ends a game replaces the page. This is the way out, and what a page knows of
// the one before.
import { mainLogger } from "@gemrb-js/engine";
import { setPhase, showLoading } from "../chrome/page-chrome.js";
import { noteRestart, opensItself, restartAddress, takeRestart } from "./restart.js";

/** What the page before left: where to go, and the opening films seen. */
const left = takeRestart();

export const session = {
	/** Whether this page goes into a game by itself, or waits on the welcome screen. */
	opens: opensItself(left, location.search),
	films: left.films,
	/** The next game that opens enlarges its pictures and does not begin. */
	preparing: false,
	/** The page has had its engine. */
	used: false,
	/** The game that is open is a copy in this browser. */
	playsCopy: false,
	/** @type {{ whenIdle(): Promise<void> } | null} */
	saves: null,
	/** Ends the game that is open. */
	close: () => {},
};
session.preparing = session.opens && new URLSearchParams(location.search).get("prepare") === "1";

/** Another moment of the game on a new page, which goes there by itself. */
export function goTo(address, how = "assign") {
	noteRestart({ to: "game" });
	location[how](address.toString());
}

let leaving = false;
/**
 * End the engine and begin again on a new page, so that nothing of it is left to act twice.
 * @param {"welcome"|"game"} to
 * @param {{game?: string, imported?: string}} source
 */
export async function startOver(to, source, { label = "", again = false, quit = false } = {}) {
	if (leaving) return;
	leaving = true;
	if (to === "welcome") setPhase("welcome");
	else showLoading(label);
	// The studio's film (1) is not shown again to somebody who quit; another game shows its own.
	const films = quit ? (window.__grbBoot?.dictionary?.get("SeenIntroVideos") ?? 0) | 1 : 0;
	try {
		await session.saves?.whenIdle(); // a save that is being written is finished first
		session.close(); // silence and stillness until the new page is there
	} catch (error) {
		mainLogger.warning("Host", "Closing the game failed: {}", error?.message ?? error);
	}
	noteRestart({ to, films });
	location.replace(restartAddress(location.href, source, again));
}
