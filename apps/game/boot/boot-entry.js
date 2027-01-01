// SPDX-License-Identifier: GPL-2.0-or-later
// Which entry a boot takes. Opening a game folder is the ordinary entry: the engine armed
// its first GUI script at Init (`SetNextScript("Start")`, Interface.cpp:408) and the host
// runs the pre-game loop, so the game's own start flow — logo movie, campaign chooser or
// main menu, then chargen or a load — decides everything. The host never picks a campaign,
// an area or a party for the player; the explicit dev entries below are the only ways to
// skip that phase, and each one is a URL param the caller wrote on purpose.

/**
 * @param {{ saveSlot?: string|null, params: URLSearchParams, rollsHeroes: boolean }} entry
 * @returns {{ debugMode: boolean, randomHero: boolean, provisional: boolean, pregame: boolean }}
 *   `pregame` — run the engine's start flow; `randomHero` — the shortcut past the character creation of BG2 and the Enhanced Editions
 *   (`?hero=random`); `provisional` — the host-built diagnostic party (`?chargen=0`);
 *   `debugMode` — the debug party with an area preview (`?debug=1`). A saved game
 *   (`?save=`) enters through its GAM instead of the menus.
 */
export function bootEntry({ saveSlot = null, params, rollsHeroes = false }) {
	const debugMode = !saveSlot && params.get("debug") === "1";
	const randomHero = !saveSlot && !debugMode && rollsHeroes && params.get("hero") === "random";
	const provisional = !saveSlot && !debugMode && !randomHero && params.get("chargen") === "0";
	const pregame = !saveSlot && !debugMode && !randomHero && !provisional;
	return { debugMode, randomHero, provisional, pregame };
}
