// SPDX-License-Identifier: GPL-2.0-or-later
// The scenes of the gallery (../scenes/, a file for each game, described in ../README.md), and the page that is written
// from them.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const GALLERY = fileURLToPath(new URL("..", import.meta.url));
/** The files of the scenes, in the order of the page, and the folders of their pictures. */
export const GAMES = ["bg2ee", "bg1ee", "iwdee", "iwd2"];
export const STEPS = new Set(
	"act center click close explore hush reveal hold key mouse pause press select set shoot wait".split(
		" ",
	),
);

/**
 * The scenes of one game, with the file's defaults and the folder of its game filled in. Throws on anything the runner cannot do.
 * @param {string} text
 * @param {Set<string>} [ids] the names other files have taken
 * @param {string} [folder] where the pictures of this game are
 */
export function readScenes(text, ids = new Set(), folder = "") {
	const { game, defaults = {}, scenes, films = [] } = JSON.parse(text);
	if (typeof game !== "string") throw new Error("gallery: a file of scenes names no game");
	return [...scenes, ...films].map((raw) => {
		const scene = { steps: [], ...defaults, ...raw, game, folder };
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

/** The scenes of all games. */
export function readGallery() {
	const ids = new Set();
	return GAMES.flatMap((name) =>
		readScenes(readFileSync(join(GALLERY, "scenes", `${name}.json`), "utf8"), ids, name),
	);
}

/** Every picture of the scenes: the shots on the way, then the scene itself. */
export const picturesOf = (scenes) =>
	scenes.flatMap((scene) => [
		...scene.shots.map((shot) => ({ ...shot, group: scene.group, folder: scene.folder })),
		scene,
	]);

/** The file of a picture, in the folder of its game. */
export const pictureFile = ({ folder, id }) => `${folder}/${id}.webp`;

/** The README with its picture lists written from the scenes. */
export function writePictures(readme, scenes) {
	const groups = Map.groupBy(picturesOf(scenes), (picture) => picture.group);
	const lists = [...groups].map(
		([group, members]) =>
			`### ${group}\n\n${members.map((s) => `**${s.title}**\n\n![${s.title}](pictures/${pictureFile(s)})\n`).join("\n")}`,
	);
	const [before, rest] = readme.split("<!-- pictures -->");
	const after = rest?.split("<!-- /pictures -->")[1];
	if (after === undefined) throw new Error("gallery: the README has lost its picture markers");
	return `${before}<!-- pictures -->\n\n${lists.join("\n")}\n<!-- /pictures -->${after}`;
}
