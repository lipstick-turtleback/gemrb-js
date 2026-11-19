// SPDX-License-Identifier: GPL-2.0-or-later
// A ResourceBytes facade over a ResourceManager whose search path is one CachedDirectoryImporter
// per given directory (highest priority first), on a MemoryFilesystem — the GemRB read path in
// miniature for tests (ResourceManager.cpp:72–183, DirectoryImporter.cpp).

import { ResourceManager } from "../../src/core/ResourceManager.js";
import { ResourceBytes } from "../../src/core/Resources/game-sources.js";
import { setPlatformFilesystem } from "../../src/core/System/VFS.js";
import { CachedDirectoryImporter } from "../../src/plugins/DirectoryImporter/DirectoryImporter.js";

export function directoryBytes(fs, dirs = ["override"], logger = undefined) {
	setPlatformFilesystem(fs);
	const rm = new ResourceManager();
	for (const dir of dirs) rm.addSource(dir, dir, () => new CachedDirectoryImporter());
	return new ResourceBytes(rm, logger);
}
