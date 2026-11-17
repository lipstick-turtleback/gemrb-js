// Shared bootstrap for the minimal Preact test harnesses (owner: easy asset/mechanics
// testing before the real game UI). Mounts the game via ?game=<url> (dev server /game)
// and exposes a resource scheduler. View-side only — decides nothing about the engine.
// SPDX-License-Identifier: GPL-2.0-or-later

import { createGameSources } from "@grb/engine";
import { webCompression } from "@grb/platform-web/compression";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";

export const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** Mount the game root from ?game= (default /game) and return { scheduler, key }. */
export async function mountGame() {
	const params = new URLSearchParams(location.search);
	const url = params.get("game") ?? "/game";
	const { scheduler, key } = await createGameSources(
		new HttpFilesystem(url),
		{},
		{
			compression: webCompression,
			logger: quiet,
		},
	);
	return { scheduler, key, url };
}

export { webCompression };
