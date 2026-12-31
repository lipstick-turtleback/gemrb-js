// SPDX-License-Identifier: GPL-2.0-or-later
// Booting an install on Node for a zone audit (port addition — test tooling).

import { existsSync } from "node:fs";
import { join } from "node:path";
import { bootEngine } from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { QUIET_LOGGER } from "./audit.js";

/**
 * The folder an install is in.
 *
 * A name under `_blobs_` (`"Icewind Dale Enhanced Edition"`), a bare folder, or nothing at all for
 * the folder the environment names. The name form is the one the rest of the tree uses, so the
 * command line and the tests agree on where a game is.
 *
 * @param {string|undefined} what a name, a path, or nothing
 * @returns {string|null} the folder, without a trailing slash, or null when it is not there
 */
export function resolveInstall(what) {
	const given =
		what ??
		process.env.GRB_DEV_GAME ??
		process.env.GRB_GAME_PATH ??
		(process.env.GRB_IWDEE ? gameFolder("Icewind Dale Enhanced Edition") : undefined);
	if (!given) return null;
	const named = given.includes("/") || given.includes("\\") || existsSync(given);
	const folder = (named ? given : gameFolder(given)).replace(/[/\\]+$/u, "");
	return existsSync(join(folder, "chitin.key")) ? folder : null;
}

/**
 * Boot one install and hand back the engine.
 *
 * The engine is booted once for a whole sweep: a game's KEY and its tables are the expensive part,
 * and every zone's question is asked of the same booted engine.
 *
 * @param {string} root the install's folder
 * @param {object} [options]
 * @param {object} [options.logger] where the boot's own lines go
 * @returns {Promise<object>} the engine
 */
export async function bootInstall(root, { logger = QUIET_LOGGER } = {}) {
	const gamePath = `${root}/`;
	return bootEngine({
		filesystem: new NodeFilesystem(gamePath),
		compression: nodeCompression,
		config: { gamePath },
		logger,
	});
}
