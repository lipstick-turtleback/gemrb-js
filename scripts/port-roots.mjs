// SPDX-License-Identifier: GPL-2.0-or-later
// Where the port of GemRB lives. It has two folders since the readers of game files are a package of their own; both
// keep upstream's tree below `src/`, so a path such as `core/Map.js` is in one of them only.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** From the repository's root. A new module goes to the first one. */
export const PORT_ROOTS = ["packages/engine/src", "packages/formats/src"];

/** "packages/formats/src/core/RNG.js" → "core/RNG.js"; any other path stays as it is. */
export function insidePort(file) {
	const folder = PORT_ROOTS.find((candidate) => file.startsWith(`${candidate}/`));
	return folder ? file.slice(folder.length + 1) : file;
}

/** "core/RNG.js" → "packages/formats/src/core/RNG.js". A path that neither folder has is one of the engine. */
export function portFile(path, root = ROOT) {
	const folder = PORT_ROOTS.find((candidate) => existsSync(join(root, candidate, path)));
	return `${folder ?? PORT_ROOTS[0]}/${path}`;
}

/** Every module of the port, from the repository's root, in order. */
export function portFiles(root = ROOT) {
	return PORT_ROOTS.filter((folder) => existsSync(join(root, folder))).flatMap((folder) =>
		readdirSync(join(root, folder), { recursive: true })
			.map((path) => `${folder}/${path.replaceAll("\\", "/")}`)
			.filter((path) => path.endsWith(".js"))
			.sort(),
	);
}
