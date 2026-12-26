// "Prepare finer pictures" on an opened game: which pictures there are, by the engine's own loaders, and who enlarges them
// (packages/finer-pictures/docs/how-it-works.md § Prepared before the game).
// SPDX-License-Identifier: GPL-2.0-or-later
import {
	getPaperdollImages,
	mainLogger,
	parseBamSync,
	parseChu,
	parseMosSync,
	SClassID,
} from "@gemrb-js/engine";
import { densePixelsOf } from "@gemrb-js/sdl";
import { requestFor, toRGBA } from "../drawing/fine-frames.js";
import { createIconShadows } from "../drawing/icon-shadow.js";
import { createPicturePool } from "../drawing/picture-cache.js";
import { contentName, LARGEST } from "../drawing/window-art.js";
import { createScaleClient, createWorkerScale } from "../making/scale-client.js";
import { figures } from "./prepare-figures.js";
import { icons, preparePictures, windowArt } from "./prepare-pictures.js";

const {
	IE_BAM_CLASS_ID: BAM,
	IE_CHU_CLASS_ID: CHU,
	IE_ITM_CLASS_ID: ITM,
	IE_SPL_CLASS_ID: SPL,
} = SClassID;
/**
 * Windows not worth it: those between chapters show once each, and those for several players, for tests and for
 * films do not open.
 */
const RARE = new Set([
	"GUICHAP",
	"GUICONN",
	"GUIMP",
	"GUIPARTY",
	"GUITEST",
	"GUIMOVIE",
	"SPECIAL",
	"WORLD",
]);
/**
 * Art that the game's scripts name, not its window files: side buttons, the clock's parts and cursors; empty slots and
 * formations. The dial is a picture on a small button, so it counts as an icon.
 */
const BUTTONS = /^(GUI|CURSORS$|CPEN$|CGEAR$|CDIAL$)/i;
/** Backgrounds that they name: the boxes of numbers in the inventory, the page of keys, and the sizes of the message window. */
const BACKGROUNDS = /^(INVSTATS|GKEYMAP|GUI?WBTP\d+|GUIWDMB\d?)$/i;
export const SLOTS = /^(STON|FORM\d+$|CGEAR$|CDIAL$)/i;
/** Files read past the engine's loaders and kept for the next question about them. */
const ARTS_AT_HAND = 16;
/** For the icons at hand; the game's own pool keeps 512 MB. */
const POOL_BYTES = 32_000_000;
/** With the slower network: enough for two sheets (sheets.js of the upscalers), one under way and one that fills. */
const SUPER_AT_ONCE = { pictures: 64, pixels: 100_000 };
/** Workers that look for the shadows of icons, at most: one takes about 20 ms for each of 1,900. */
const FINDERS = 4;
/** No picture is drawn meanwhile, so none has to be spared. */
const unhurried = { allows: () => true, run: (work) => work() };

/** @returns {{ id: string, title: string, text: string, entries: object[] }[]} */
export function picturesOf(
	{ key, scheduler, gameData, getString, dictionary, guiScript },
	{ fit, compression },
) {
	const names = (wanted) =>
		[...key.resources.values()].filter(({ type }) => type === wanted).map(({ resRef }) => resRef);
	// Icons and backgrounds go past the engine's loaders, which keep all they have read.
	const arts = new Map();
	const artOf = (ref) => {
		if (!arts.has(ref)) {
			if (arts.size >= ARTS_AT_HAND) arts.clear();
			const bytes = scheduler.getBytesSync(ref, BAM);
			const bam = bytes && parseBamSync({ name: ref, bytes }, { compression, scheduler });
			arts.set(ref, bam?.getAnimationFactory({ logger: mainLogger }) ?? null);
		}
		return arts.get(ref);
	};
	const frame = (ref, n) => artOf(ref)?.getFrameWithoutCycle(n) ?? null;
	const titleOf = (strref) => getString(strref)?.trim() || null;
	const getItem = (ref) => gameData.getItem(ref, true);
	const freeItem = (item, ref) => gameData.freeItem(item, ref, true);
	const pictures = new Set(names(BAM).map((name) => name.toUpperCase()));
	const frames = (ref) => gameData.getFactoryResource(ref, BAM, true)?.frames ?? [];
	return [
		{
			id: "windows",
			title: "Windows and buttons",
			text: "Frames, backgrounds and controls",
			entries: windowArt({
				buttons: names(BAM).filter((name) => BUTTONS.test(name)),
				backgrounds: names(SClassID.IE_MOS_CLASS_ID).filter((name) => BACKGROUNDS.test(name)),
				packs: names(CHU).filter((name) => !RARE.has(name.toUpperCase())),
				readChu(ref) {
					const bytes = scheduler.getBytesSync(ref, CHU);
					return bytes ? parseChu(bytes, ref) : null;
				},
				background(ref) {
					const bytes = scheduler.getBytesSync(ref, SClassID.IE_MOS_CLASS_ID);
					return (
						bytes && parseMosSync({ name: ref, bytes }, { compression, scheduler }).getSprite2D()
					);
				},
				frames,
			}),
		},
		{
			id: "icons",
			title: "Item and spell icons",
			text: "In slots, books and descriptions",
			entries: icons({
				slots: names(BAM).filter((name) => SLOTS.test(name)),
				items: names(ITM),
				spells: names(SPL),
				getItem,
				freeItem,
				getSpell: (ref) => gameData.getSpell(ref, true),
				freeSpell: (spell, ref) => gameData.freeSpell(spell, ref, true),
				titleOf,
				frame,
				fit,
				frames,
			}),
		},
		{
			id: "figures",
			title: "Weapons, shields and helmets",
			text: "On the figure in the inventory. Its body, and clothes in its own colors, are made when first seen",
			entries: figures({
				items: names(ITM),
				getItem,
				freeItem,
				titleOf: (item) => titleOf(item.getItemName(true)),
				has: (ref) => pictures.has(ref.toUpperCase()),
				halves: (ref, colors, type) =>
					getPaperdollImages(
						artOf(ref),
						colors,
						type,
						guiScript.getPalette16,
						dictionary.get("Translucent Shadows") ?? 0,
						ref,
					),
			}),
		},
	];
}

/** What the game will ask the worker for when it draws `sprite` (window-art.js, `twinOf` and `blitSprite`). */
export function createAsk(video, find = null) {
	const pool = createPicturePool(POOL_BYTES);
	const shadows = createIconShadows(video, contentName, pool, unhurried, find);
	/** An icon in a slot of this size, made as the engine makes it. */
	const fit = (sprite, size) => {
		const fitted = video.spriteFit(sprite, size, size);
		if (fitted !== sprite) shadows.note(fitted, sprite);
		return fitted;
	};
	/** Done when it is known where the shadow of an icon is. */
	const ready = async (sprite) => {
		// bound: the worker answers each picture, also when it stops
		while (sprite?.pixels && shadows.of(sprite) === undefined)
			await new Promise((resolve) => setTimeout(resolve, 2));
	};
	const ask = (sprite, icon) => {
		if (!sprite?.pixels || (!icon && sprite.Frame.w * sprite.Frame.h > LARGEST)) return null;
		const drawn = (icon && shadows.of(sprite)?.clean) || sprite;
		return requestFor(drawn, drawn.getPalette?.(), shadows.originalOf(drawn));
	};
	/** The soft shadow of a picture just asked for, as the game draws it: at twice the size, `rim` pixels wider on each side. */
	const shadowOf = (sprite) => {
		const soft = shadows.of(sprite)?.soft;
		const rgba = densePixelsOf(soft?.pixels)?.pixels;
		if (!rgba) return null;
		const { x, w, h } = soft.Frame;
		return { rgba, w: 2 * w, h: 2 * h, rim: 2 * (x - sprite.Frame.x) };
	};
	/** What the game shows without the finer pictures. */
	const beforeOf = (sprite) => {
		const rgba = toRGBA(sprite, sprite.getPalette?.());
		return rgba && { rgba, w: sprite.Frame.w, h: sprite.Frame.h };
	};
	return { ask, beforeOf, fit, ready, shadowOf };
}

/**
 * The kinds to choose from, and `run` to enlarge those chosen.
 * @param {object} eng an opened game
 * @param {object} video its driver
 * @param {{compression: object}} platform unpacks the game's files
 */
export function prepareGame(eng, video, { compression }) {
	const log = (why) => mainLogger.warning("Prepare", "{}", why);
	let finders = []; // workers of their own while it runs, asked in turn
	let turn = 0;
	const find = (...icon) => finders[turn++ % finders.length].find(...icon);
	const { ask, beforeOf, fit, ready, shadowOf } = createAsk(video, find);
	return {
		kinds: picturesOf(eng, { fit, compression }),
		/** @param {{quality?: "fast"|"super"}} how of all but the windows */
		async run(kinds, { signal, changed, quality }) {
			// without this the browser may clear the pictures when the disk is nearly full
			const lasting = await navigator.storage
				?.persist?.()
				.catch((error) => log(`lasting storage: ${error.message}`));
			mainLogger.message(
				"Prepare",
				"The browser keeps the pictures {}",
				lasting ? "for good" : "as long as it has room",
			);
			// the game asks for the parts of a figure as for icons (window-art.js, twinOf)
			const scales = new Map(
				["windows", "icons"].map((name) => [name, createWorkerScale(name, log)]),
			);
			// half of the machine at most; the worker that enlarges needs its own time
			const many = Math.max(1, Math.min(FINDERS, (navigator.hardwareConcurrency ?? 2) >> 1));
			finders = Array.from({ length: many }, () => {
				const client = createScaleClient();
				return { find: client("shadows", log), close: client.close };
			});
			const work = preparePictures(kinds, {
				ask,
				ready,
				shadowOf,
				beforeOf,
				keep: (kind, request, how) =>
					kind === "windows"
						? scales.get(kind).keep(how, ...request)
						: scales.get("icons").keep({ ...how, quality }, ...request),
				atOnce: (kind) => (kind !== "windows" && quality === "super" ? SUPER_AT_ONCE : undefined),
				rest: () => new Promise((resolve) => setTimeout(resolve)),
				changed,
				log,
				signal,
				quality,
			});
			return work.finally(() => {
				for (const { close } of finders) close();
			});
		},
	};
}
