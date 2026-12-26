// SPDX-License-Identifier: GPL-2.0-or-later
// Where the player's own games are: `_blobs_/` at the root of the repository, or the folder in GRB_GAMES.
// Game files never enter git (AGENTS.md rule 2), so a test asks first whether its game is there.

import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GAMES = process.env.GRB_GAMES
	? resolve(process.env.GRB_GAMES)
	: fileURLToPath(new URL("../../../_blobs_", import.meta.url));

/**
 * @param {string} name such as "Baldur's Gate II Enhanced Edition/", or a path below it
 * @returns {string} the whole path; a slash at the end stays
 */
export const gameFolder = (name = "") => join(GAMES, name);
