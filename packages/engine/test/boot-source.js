// SPDX-License-Identifier: GPL-2.0-or-later
// The text of the boot and its parts, for tests that pin what is wired to what.
import { readdirSync, readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url);
const parts = readdirSync(new URL("boot/", SRC)).sort();
export const bootSource = ["boot.js", ...parts.map((name) => `boot/${name}`)]
	.map((name) => readFileSync(new URL(name, SRC), "utf8"))
	.join("\n");
