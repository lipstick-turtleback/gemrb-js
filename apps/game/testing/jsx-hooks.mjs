// Lets a test import the page's .jsx files: esbuild turns them into plain modules, as in the build (apps/game/build/build-page.mjs).
//   import "../../scripts/jsx-hooks.mjs"; const { Wizard } = await import("../../../scripts/prepare-wizard.jsx");
// SPDX-License-Identifier: GPL-2.0-or-later
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const options = { loader: "jsx", jsx: "automatic", jsxImportSource: "preact", format: "esm" };

registerHooks({
	load(url, context, next) {
		if (!url.endsWith(".jsx")) return next(url, context);
		const source = transformSync(readFileSync(fileURLToPath(url), "utf8"), options).code;
		return { format: "module", source, shortCircuit: true };
	},
});
