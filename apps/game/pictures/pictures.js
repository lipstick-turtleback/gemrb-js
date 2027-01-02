// SPDX-License-Identifier: GPL-2.0-or-later
// The finer pictures on the page: the wizard that makes them ahead, and the viewer of those that this browser keeps.
import { mainLogger } from "@gemrb-js/engine";
import { asShown, prepareGame } from "@gemrb-js/finer-pictures";
import { webCompression } from "@gemrb-js/platform-web/compression";
import { startOver } from "../boot/session.js";
import { gameOnScreen, setStatus } from "../chrome/page-chrome.js";
import { openLibrary, titleOf } from "../library/library.js";
import { ofGame, openShelf, qualityOf, samplesOf, totals } from "./picture-shelf.js";
import { openPictureViewer } from "./picture-viewer.jsx";
import { count, megabytes } from "./prepare-dialog.js";
import { openPrepareWizard, SAMPLES } from "./prepare-wizard.jsx";

const byId = (id) => document.getElementById(id);

/** What the browser keeps already; null when it refuses. */
const shelfOfPictures = () =>
	openShelf().catch((error) => {
		mainLogger.warning("Pictures", "The kept pictures cannot be read: {}", error?.message ?? error);
		return null;
	});

/** @param {{id: string, title: string}} [game] only those of one game at first */
export async function showPictures(game) {
	const shelf = await shelfOfPictures();
	if (shelf)
		openPictureViewer(byId("pictures-dialog"), shelf, {
			games: (await openLibrary().list())
				.filter(({ id }) => ofGame(shelf.entries, id || "none").length)
				.map((one) => ({ id: one.id, title: titleOf(one) })),
			game: game?.id ?? "",
			closed: () => {
				if (gameOnScreen()) byId("view").focus({ preventScroll: true });
			},
		});
	else setStatus("The kept pictures cannot be read.");
}

/** Some of those that are there already, as the wizard shows them. */
async function readSamples(shelf, entries, kind) {
	const read = async (entry) => {
		const picture = await shelf.read(entry);
		return picture && asShown({ ...picture, icon: kind === "icons", shadow: null });
	};
	const made = await Promise.all(samplesOf(entries, kind, SAMPLES).map(read)).catch((error) => {
		mainLogger.warning("Pictures", "No samples of {}: {}", kind, error?.message ?? error);
		return [];
	});
	return made.filter(Boolean);
}

/** Makes the pictures of a whole game ahead, in place of playing it. */
export async function preparePictures(eng, video, label, source, id) {
	const { kinds, run } = prepareGame(eng, video, { compression: webCompression });
	const shelf = await shelfOfPictures();
	const entries = ofGame(shelf?.entries ?? [], id);
	const kept = totals(entries);
	const samples = await Promise.all(
		kinds.map((kind) => (shelf ? readSamples(shelf, entries, kind.id) : [])),
	);
	const wizard = openPrepareWizard(
		byId("prepare-dialog"),
		kinds.map((kind, i) => ({ ...kind, ready: kept.get(kind.id), samples: samples[i] })),
		{
			close: (play) => startOver(play ? "game" : "welcome", source, { label, quit: !play }),
			look: () => showPictures({ id }),
		},
		{ quality: qualityOf(entries) },
	);
	const { end } = await run(await wizard.chosen, wizard).catch((error) => {
		mainLogger.error("Prepare", "Preparing pictures failed: {}", error?.stack ?? error);
		return { end: "failed" };
	});
	wizard.end(end);
}

/** The buttons that show them: in Settings always, on the welcome screen once there are any. */
export async function offerPictures() {
	const button = byId("pictures");
	button.onclick = () => showPictures();
	byId("open-pictures").onclick = () => showPictures();
	const entries = (await shelfOfPictures())?.entries ?? [];
	if (!entries.length) return;
	const bytes = entries.reduce((sum, { size }) => sum + size, 0);
	button.querySelector("small").textContent =
		`${count(entries.length)} windows, icons and other art, ${megabytes(bytes)} in this browser`;
	button.hidden = false;
}
