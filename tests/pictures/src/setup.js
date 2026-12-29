// SPDX-License-Identifier: GPL-2.0-or-later
// Which scenes are drawn, in which order, and how each is made, in a form that a file can hold.

import { BG1_RECIPES, IWDEE_RECIPES, SAVE_RECIPES } from "@gemrb-js/scenarios";
import { SCENES, SHORT } from "./scenes.js";

/** The scenes named on the command line: ids, `prefix*` and names of sets. All when none is given. */
export function chooseScenes(wanted, scenes = SCENES) {
	if (!wanted.length) return [...scenes];
	const chosen = new Set();
	for (const name of wanted) {
		const found = scenes.filter(
			({ id, set }) =>
				id === name || set === name || (name.endsWith("*") && id.startsWith(name.slice(0, -1))),
		);
		if (!found.length) throw new Error(`release check: no scene or set '${name}' (try --list)`);
		for (const scene of found) chosen.add(scene);
	}
	return scenes.filter((scene) => chosen.has(scene));
}

/** Scenes that start from the same save, or from the menu of the same game, so that it is built once. */
export const bySave = (scenes) => [
	...Map.groupBy(scenes, ({ save, game }) => save ?? `the menu of ${game}`).values(),
];

/** Work for several games at once: a save with many scenes is cut up, as building it once more costs less than waiting. */
export const shares = (scenes, most = 5) =>
	bySave(scenes).flatMap((group) =>
		Array.from({ length: Math.ceil(group.length / most) }, (_, i) =>
			group.slice(i * most, (i + 1) * most),
		),
	);

/** How a scene is made, in words and values that a file can hold: what `approved/<id>.json` says. */
export function describeSetup({
	set,
	id,
	title,
	game,
	firstRun,
	expected,
	save,
	steps,
	moments,
	frame,
}) {
	const recipe = [...SAVE_RECIPES, ...BG1_RECIPES, ...IWDEE_RECIPES].find(
		(known) => known.id === save,
	);
	const plain = (step) => {
		if (!("run" in step)) return step;
		const [run, arg] = Array.isArray(step.run) ? step.run : [step.run];
		const text = run.toString().replace(/\s+/g, " ");
		return { run: text, ...(arg === undefined ? {} : { with: arg }) };
	};
	return JSON.parse(
		JSON.stringify({
			id,
			set,
			title,
			game,
			firstRun,
			expected,
			save,
			recipe,
			frame,
			steps: steps.map(plain),
			moments,
		}),
	);
}

/** JSON as the repository's formatter writes it, short lists on one line, or every redraw would show in git. */
export function pretty(value, tabs = "", room = 100) {
	if (value === null || typeof value !== "object") return JSON.stringify(value);
	const inner = `${tabs}\t`;
	if (!Array.isArray(value)) {
		const rows = Object.entries(value).filter(([, v]) => v !== undefined);
		if (!rows.length) return "{}";
		const row = ([k, v], i) => {
			const name = `${inner}${JSON.stringify(k)}: `;
			const end = i < rows.length - 1 ? "," : "";
			return (
				name +
				pretty(v, inner, 100 - 2 * inner.length - (name.length - inner.length) - end.length) +
				end
			);
		};
		return `{\n${rows.map(row).join("\n")}\n${tabs}}`;
	}
	if (!value.length) return "[]";
	const flat = `[${value.map((v) => pretty(v, "", Number.POSITIVE_INFINITY)).join(", ")}]`;
	if (!flat.includes("\n") && flat.length <= room) return flat;
	const rows = value.map((v, i) => {
		const end = i < value.length - 1 ? 1 : 0;
		return inner + pretty(v, inner, 100 - 2 * inner.length - end) + (end ? "," : "");
	});
	return `[\n${rows.join("\n")}\n${tabs}]`;
}
