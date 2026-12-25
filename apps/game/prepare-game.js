// "Prepare pictures" on an opened game: which pictures there are, by the engine's own loaders, and who enlarges them
// (docs/engine/mechanics/presentation/rendering.md § Prepared before the game).
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger, parseBamSync, parseChu, parseMosSync, SClassID } from "@grb/engine";
import { webCompression } from "@grb/platform-web/compression";
import { densePixelsOf } from "@grb/sdl";
import { requestFor } from "./fine-frames.js";
import { createIconShadows } from "./icon-shadow.js";
import { createPicturePool } from "./picture-cache.js";
import { icons, preparePictures, windowArt } from "./prepare-pictures.js";
import { createWorkerScale } from "./scale-client.js";
import { contentName, LARGEST } from "./window-art.js";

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
const SLOTS = /^(STON|FORM\d+$|CGEAR$|CDIAL$)/i;
/** For the icons at hand; the game's own pool keeps 512 MB. */
const POOL_BYTES = 8_000_000;
/** No picture is drawn meanwhile, so none has to be spared. */
const unhurried = { allows: () => true, run: (work) => work() };

/** @returns {{ id: string, title: string, entries: object[] }[]} */
export function picturesOf({ key, scheduler, gameData }, fit) {
	const names = (wanted) =>
		[...key.resources.values()].filter(({ type }) => type === wanted).map(({ resRef }) => resRef);
	// Icons and backgrounds go past the engine's loaders, which keep all they have read.
	let last = { ref: null, art: null };
	const frame = (ref, n) => {
		if (last.ref !== ref) {
			const bytes = scheduler.getBytesSync(ref, BAM);
			const bam =
				bytes && parseBamSync({ name: ref, bytes }, { compression: webCompression, scheduler });
			last = { ref, art: bam?.getAnimationFactory({ logger: mainLogger }) ?? null };
		}
		return last.art?.getFrameWithoutCycle(n) ?? null;
	};
	const frames = (ref) => gameData.getFactoryResource(ref, BAM, true)?.frames ?? [];
	return [
		{
			id: "windows",
			title: "Windows and buttons",
			entries: windowArt({
				buttons: names(BAM).filter((name) => BUTTONS.test(name)),
				packs: names(CHU).filter((name) => !RARE.has(name.toUpperCase())),
				readChu(ref) {
					const bytes = scheduler.getBytesSync(ref, CHU);
					return bytes ? parseChu(bytes, ref) : null;
				},
				background(ref) {
					const bytes = scheduler.getBytesSync(ref, SClassID.IE_MOS_CLASS_ID);
					return (
						bytes &&
						parseMosSync(
							{ name: ref, bytes },
							{ compression: webCompression, scheduler },
						).getSprite2D()
					);
				},
				frames,
			}),
		},
		{
			id: "icons",
			title: "Item and spell icons",
			entries: icons({
				slots: names(BAM).filter((name) => SLOTS.test(name)),
				items: names(ITM),
				spells: names(SPL),
				getItem: (ref) => gameData.getItem(ref, true),
				freeItem: (item, ref) => gameData.freeItem(item, ref, true),
				getSpell: (ref) => gameData.getSpell(ref, true),
				freeSpell: (spell, ref) => gameData.freeSpell(spell, ref, true),
				frame,
				fit,
				frames,
			}),
		},
	];
}

/** What the game will ask the worker for when it draws `sprite` (window-art.js, `twinOf` and `blitSprite`). */
export function createAsk(video) {
	const shadows = createIconShadows(video, contentName, createPicturePool(POOL_BYTES), unhurried);
	/** An icon in a slot of this size, made as the engine makes it. */
	const fit = (sprite, size) => {
		const fitted = video.spriteFit(sprite, size, size);
		if (fitted !== sprite) shadows.note(fitted, sprite);
		return fitted;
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
	return { ask, fit, shadowOf };
}

export async function prepareGame(eng, video, { signal, changed }) {
	const log = (why) => mainLogger.warning("Prepare", "{}", why);
	// without this the browser may clear the pictures when the disk is nearly full
	const lasting = await navigator.storage
		?.persist?.()
		.catch((error) => log(`lasting storage: ${error.message}`));
	mainLogger.message(
		"Prepare",
		"The browser keeps the pictures {}",
		lasting ? "for good" : "as long as it has room",
	);
	const scales = new Map(["windows", "icons"].map((kind) => [kind, createWorkerScale(kind, log)]));
	const { ask, fit, shadowOf } = createAsk(video);
	return preparePictures(picturesOf(eng, fit), {
		ask,
		shadowOf,
		keep: (kind, request, show) => scales.get(kind).keep(show, ...request),
		rest: () => new Promise((resolve) => setTimeout(resolve)),
		changed,
		log,
		signal,
	});
}
