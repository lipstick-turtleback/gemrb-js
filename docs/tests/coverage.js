// SPDX-License-Identifier: GPL-2.0-or-later
// Inventory of documentation tests, not a measure of rule or branch coverage.
import { readdirSync } from "node:fs";
import { sep } from "node:path";
import { examples, mechanics } from "./chapters.js";

function files(root, suffix) {
	return readdirSync(root, { recursive: true })
		.map((path) => path.split(sep).join("/"))
		.filter((path) => path.endsWith(suffix))
		.map((path) => path.slice(0, -suffix.length))
		.sort();
}
const pages = files(mechanics, ".md");
const tests = files(new URL("./", import.meta.url), ".test.js").filter(
	(name) => name !== "examples",
);
const chapters = new Set(tests.map((path) => path.split(".")[0]));
for (const chapter of [...chapters, ...examples]) {
	if (!pages.includes(chapter)) throw Error(`Test without a mechanics page: ${chapter}`);
}
const pending = pages.filter((page) => !chapters.has(page) && !examples.includes(page));
console.log(
	"Mechanics pages:",
	pages.length,
	"With chapter tests:",
	chapters.size,
	"With executable examples:",
	examples.length,
	"Without either:",
	pending.length,
);
for (const page of pages) {
	console.log(
		chapters.has(page) ? "test   " : examples.includes(page) ? "example" : "gap    ",
		`${page}.md`,
	);
}
