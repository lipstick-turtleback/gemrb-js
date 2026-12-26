// SPDX-License-Identifier: GPL-2.0-or-later
// A ResourceBytes facade over a ResourceManager whose search path is one CachedDirectoryImporter
// per given directory (highest priority first), on a MemoryFilesystem — the GemRB read path in
// miniature for tests (ResourceManager.cpp:72–183, DirectoryImporter.cpp).

import { ResourceManager } from "@gemrb-js/formats/core/ResourceManager.js";
import { setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { CachedDirectoryImporter } from "@gemrb-js/formats/plugins/DirectoryImporter/DirectoryImporter.js";
import { ResourceBytes } from "../../src/core/Resources/game-sources.js";

/**
 * @param {import("@gemrb-js/formats/core/System/VFS.js").Filesystem} fs the MemoryFilesystem under test
 * @param {string[]} [dirs] source directories, highest priority first
 * @param {{debug?: Function, warning?: Function, message?: Function, error?: Function}} [logger]
 *   optional log sink. r1693 (W10-SVC-20): the helper used to drop its own `logger` argument on
 *   the floor and build a hook-less ResourceManager, so the rule-12 refusals under test
 *   ("Invalid path given", "Empty directory given") and the facade's read misses could not be
 *   exercised. Both now receive the sink — the ResourceManager in GemRB's `(LEVEL, owner, msg)`
 *   shape, the facade in its own logger shape.
 * @returns {ResourceBytes}
 */
export function directoryBytes(fs, dirs = ["override"], logger = undefined) {
	setPlatformFilesystem(fs);
	const log = logger
		? (level, owner, msg) => {
				const levelName = String(level ?? "WARNING").toUpperCase();
				const sink =
					levelName === "ERROR" || levelName === "FATAL"
						? (logger.error ?? logger.warning ?? logger.debug)
						: levelName === "WARNING"
							? (logger.warning ?? logger.debug)
							: levelName === "MESSAGE"
								? (logger.message ?? logger.debug)
								: logger.debug;
				sink?.call(logger, `${owner}: ${msg}`);
			}
		: null;
	const rm = new ResourceManager({ log });
	for (const dir of dirs) rm.addSource(dir, dir, () => new CachedDirectoryImporter());
	// ResourceBytes logs misses through `.debug`; a partial sink would throw on the first miss.
	const facadeLogger = typeof logger?.debug === "function" ? logger : undefined;
	return new ResourceBytes(rm, facadeLogger);
}
