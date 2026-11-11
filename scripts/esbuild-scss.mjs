// esbuild plugin: compile the web host's SCSS with dart-sass and hand the
// CSS back to esbuild's css loader. Web-host only (AGENTS.md rule 3: packages
// stay bundler-agnostic ESM; esbuild is the web bundler).
// SPDX-License-Identifier: GPL-2.0-or-later

import { dirname } from "node:path";
import * as sass from "sass";

export const scssPlugin = {
	name: "grb-scss",
	setup(build) {
		build.onLoad({ filter: /\.scss$/ }, (args) => {
			const { css } = sass.compile(args.path, {
				loadPaths: [dirname(args.path)],
				style: "expanded",
			});
			return { contents: css, loader: "css", resolveDir: dirname(args.path) };
		});
	},
};
