// SPDX-License-Identifier: GPL-2.0-or-later
// Reads ahead what a game will need: the art of its windows, and the figures, spells and words of those who are near.
import { mainLogger, parseChu, SClassID, talkBackgroundNames } from "@gemrb-js/engine";
import { webCompression } from "@gemrb-js/platform-web/compression";
import {
	bringer,
	FIRST_MOVES,
	fightersNear,
	LAST_MOVES,
	movesOf,
	NEXT_MOVES,
	othersNear,
	warmFights,
} from "./creature-warmup.js";
import { createFightFiles, talkFiles } from "./fight-files.js";
import { artOfParty, artOfWindow, warmWindows } from "./window-warmup.js";

const LONGEST_WAIT = 700; // ms that the files of a fight may hold up entering a place
const TALK_WINDOW = 9; // GUIWORLD.js, continueWindow

const here = (eng) => eng.game.getCurrentArea()?.actors ?? [];
/** Whether somebody near the party is an enemy. */
export const enemiesNear = (eng) =>
	fightersNear(eng.game.pcs, here(eng)).length > eng.game.pcs.length;

/**
 * @param {object} eng boot result
 * @param {string} pack the game's windows
 */
export function warmUp(eng, pack) {
	const fighters = () => fightersNear(eng.game.pcs, here(eng));
	// a browser without idle callbacks (Safari) loads all this when it is needed
	const idle = window.requestIdleCallback?.bind(window) ?? (() => {});
	const later = (callback, ms) => setTimeout(callback, ms);
	const read = (ref, type) => eng.scheduler.getBytesSync(ref, type);
	const readChu = (ref) => {
		const bytes = read(ref, SClassID.IE_CHU_CLASS_ID);
		return bytes ? parseChu(bytes, ref) : null;
	};
	const art = {
		loadBackground: eng.cache.peekMosSprite,
		loadButton: eng.cache.peekBamFactory,
	};
	const stopWindows = warmWindows({
		readChu,
		...art,
		partyArt: () => {
			const { gameData } = eng;
			const slots = eng.game.slotTable.slots.map(({ resref }) => resref);
			const found = artOfParty(slots, eng.game.pcs, (ref) => {
				const item = gameData.getItem(ref, true);
				if (item) gameData.freeItem(item, ref);
				return item?.ItemIcon;
			});
			if (eng.isEE) found.backgrounds.push("INVSTATS"); // StatDetails.js puts it over the window
			return found;
		},
		idle,
		later,
		log: (text) => mainLogger.warning("GUI", "Window art not ready ahead: {}", text),
	});
	const loadMove = (ref) => eng.gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true);
	const files = createFightFiles({
		gameData: eng.gameData,
		projectile: (index) => eng.projectileServer.getProjectileByIndex(index),
		read,
	});
	const talk = {
		backgrounds: talkBackgroundNames(pack, eng.isEE),
		window: () => artOfWindow(readChu(pack), TALK_WINDOW).buttons,
		has: (ref, type) => eng.gameData.exists(ref, type, true),
		read,
		...art,
	};
	const others = (actor) => !actor.InParty;
	const fights = warmFights({
		plans: [
			() => talkFiles({ people: othersNear(eng.game.pcs, here(eng)), ...talk }),
			() => movesOf(fighters(), loadMove, FIRST_MOVES),
			() => fighters().flatMap(files.blows),
			() => fighters().flatMap(files.steps),
			// the others cast by themselves; what the party casts waits for a click
			() => fighters().filter(others).flatMap(files.spells),
			() => movesOf(fighters(), loadMove, NEXT_MOVES),
			() => eng.game.pcs.flatMap(files.spells),
			() => movesOf(fighters(), loadMove, LAST_MOVES),
		],
		willNeed: bringer({
			willNeed: (ref, type) => eng.scheduler.willNeed(ref, type),
			loaded: (ref, type) => eng.gameData.factory.isLoaded(ref, type) !== -1,
			read,
			unpackAhead: webCompression.unpackAhead,
		}),
		area: () => eng.game.getCurrentArea(),
		idle,
		later,
		log: (text) => mainLogger.warning("FightWarmup", "Not ready ahead: {}", text),
	});
	return {
		/** The first moments of a fight, while the clock stands still. A place without enemies is read in idle moments alone. */
		async readyFight() {
			if (enemiesNear(eng)) await fights.hurry(LONGEST_WAIT);
		},
		stop() {
			stopWindows();
			fights.stop();
		},
	};
}
