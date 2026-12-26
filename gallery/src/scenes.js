// SPDX-License-Identifier: GPL-2.0-or-later
// The scene list of the gallery (../scenes.json, described in ../README.md), and the page that is written from it.

import { fileURLToPath } from "node:url";

export const GALLERY = fileURLToPath(new URL("..", import.meta.url));
export const STEPS = new Set(
	"act center click close explore hush reveal hold key mouse pause press select set shoot wait".split(
		" ",
	),
);

/** The scenes with the file's defaults filled in. Throws on anything the runner cannot do. */
export function readScenes(text) {
	const { defaults = {}, scenes, films = [] } = JSON.parse(text);
	const ids = new Set();
	return [...scenes, ...films].map((raw) => {
		const scene = { steps: [], ...defaults, ...raw };
		if (scene.film && !(scene.film.seconds > 0 && scene.film.seconds <= 30))
			throw new Error(`gallery: ${scene.id} films for ${scene.film.seconds} seconds, not 1 to 30`);
		if (!/^[a-z0-9-]+$/.test(scene.id ?? ""))
			throw new Error(`gallery: bad scene id '${scene.id}'`);
		if (ids.has(scene.id)) throw new Error(`gallery: scene '${scene.id}' is listed twice`);
		ids.add(scene.id);
		for (const key of ["group", "title", "scenario", "shader"])
			if (typeof scene[key] !== "string") throw new Error(`gallery: ${scene.id} has no ${key}`);
		if (scene.window?.length !== 2) throw new Error(`gallery: ${scene.id} has no window`);
		scene.shots ??= [];
		for (const { id, title } of scene.shots) {
			if (!/^[a-z0-9-]+$/.test(id ?? "")) throw new Error(`gallery: bad shot id '${id}'`);
			if (ids.has(id)) throw new Error(`gallery: scene '${id}' is listed twice`);
			ids.add(id);
			if (typeof title !== "string") throw new Error(`gallery: ${id} has no title`);
			if (!scene.steps.some((step) => step.shoot === id))
				throw new Error(`gallery: ${scene.id} never shoots '${id}'`);
		}
		for (const step of [...scene.steps, ...(scene.film?.steps ?? [])]) {
			const [verb, ...more] = Object.keys(step);
			if (more.length || !STEPS.has(verb))
				throw new Error(`gallery: ${scene.id} has an unknown step ${JSON.stringify(step)}`);
			if (verb === "shoot" && !scene.shots.some(({ id }) => id === step.shoot))
				throw new Error(`gallery: ${scene.id} has no shot '${step.shoot}'`);
		}
		return scene;
	});
}

/** Every picture of the scenes: the shots on the way, then the scene itself. */
export const picturesOf = (scenes) =>
	scenes.flatMap((scene) => [
		...scene.shots.map((shot) => ({ ...shot, group: scene.group })),
		scene,
	]);

/** The README with its picture lists written from the scenes. */
export function writePictures(readme, scenes) {
	const groups = Map.groupBy(picturesOf(scenes), (picture) => picture.group);
	const lists = [...groups].map(
		([group, members]) =>
			`### ${group}\n\n${members.map((s) => `**${s.title}**\n\n![${s.title}](pictures/${s.id}.webp)\n`).join("\n")}`,
	);
	const [before, rest] = readme.split("<!-- pictures -->");
	const after = rest?.split("<!-- /pictures -->")[1];
	if (after === undefined) throw new Error("gallery: the README has lost its picture markers");
	return `${before}<!-- pictures -->\n\n${lists.join("\n")}\n<!-- /pictures -->${after}`;
}
