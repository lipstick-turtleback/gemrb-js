#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// `npm run games:texts [-- <part of a file name>]`: the string numbers in the GUI scripts that are another text in
// BG1:EE than in BG2:EE, and which of them its profile already maps (BGEE-TEXT-1).
// `npm run games:texts -- --find <words>`: the numbers of a text in BG1:EE, to map one.

import { readdirSync, readFileSync } from "node:fs";
import { gameProfile } from "@gemrb-js/engine/games/index.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

/** @returns {{count: number, at: (ref: number) => string}} the texts of a file; "" for a number it does not have */
function readTexts(path) {
	const bytes = readFileSync(path);
	const count = bytes.readUInt32LE(10);
	const start = bytes.readUInt32LE(14);
	return {
		count,
		at(ref) {
			if (ref < 0 || ref >= count) return "";
			const entry = 18 + ref * 26;
			const from = start + bytes.readUInt32LE(entry + 18);
			return bytes.toString("utf8", from, from + bytes.readUInt32LE(entry + 22));
		},
	};
}

const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const SCRIPTS = new URL("../packages/engine/src/GUIScripts/", import.meta.url);
const bg1 = readTexts(gameFolder("Baldur's Gate Enhanced Edition/lang/en_US/dialog.tlk"));
const args = process.argv.slice(2);
if (args[0] === "--find") {
	const words = args.slice(1).join(" ").toLowerCase();
	for (let i = 0; i < bg1.count; i++) {
		const text = bg1.at(i);
		if (text.length < 200 && text.toLowerCase().includes(words))
			console.log(i, JSON.stringify(text));
	}
} else {
	const bg2 = readTexts(gameFolder("Baldur's Gate II Enhanced Edition/lang/en_US/dialog.tlk"));
	const { texts } = gameProfile({ gameType: "bgee" });
	const short = (text) => JSON.stringify(text.slice(0, 50));
	let open = 0;
	for (const name of readdirSync(SCRIPTS).filter(
		(n) => n.endsWith(".js") && n.includes(args[0] ?? ""),
	)) {
		readFileSync(new URL(name, SCRIPTS), "utf8")
			.split("\n")
			.forEach((line, i) => {
				const code = line.replace(/\/\/.*$|^\s*\*.*/, "").replace(/textRef\([^()]*\)/g, "");
				for (const [, digits] of code.matchAll(/(?<![\w.#-])(\d{4,6})(?![\w.])/g)) {
					const ref = Number(digits);
					if (ref >= bg2.count || !bg2.at(ref) || sameText(bg1.at(ref), bg2.at(ref))) continue;
					open++;
					const mapped = texts[ref] ? `, mapped to ${texts[ref]}` : "";
					console.log(
						`${name}:${i + 1} ${ref}${mapped} ${short(bg1.at(ref))} for ${short(bg2.at(ref))}`,
					);
				}
			});
	}
	console.log(`${open} numbers outside textRef() are another text in BG1:EE.`);
}
