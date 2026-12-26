// SPDX-License-Identifier: GPL-2.0-or-later
// The finer pictures on the page: the wizard that makes them ahead, and the viewer of those that this browser keeps.
import { mainLogger } from "@gemrb-js/engine";
import { prepareGame } from "@gemrb-js/finer-pictures";
import { webCompression } from "@gemrb-js/platform-web/compression";
import { startOver } from "../boot/session.js";
import { setStatus } from "../chrome/page-chrome.js";
import { openShelf, qualityOf, totals } from "./picture-shelf.js";
import { openPictureViewer } from "./picture-viewer.jsx";
import { count, megabytes } from "./prepare-dialog.js";
import { openPrepareWizard } from "./prepare-wizard.jsx";

const byId = (id) => document.getElementById(id);

/** What the browser keeps already; null when it refuses. */
const shelfOfPictures = () =>
	openShelf().catch((error) => {
		mainLogger.warning("Pictures", "The kept pictures cannot be read: {}", error?.message ?? error);
		return null;
	});

async function showPictures() {
	const shelf = await shelfOfPictures();
	if (shelf) openPictureViewer(byId("pictures-dialog"), shelf);
	else setStatus("The kept pictures cannot be read.");
}

/** Makes the pictures of a whole game ahead, in place of playing it. */
export async function preparePictures(eng, video, label, source) {
	const { kinds, run } = prepareGame(eng, video, { compression: webCompression });
	const entries = (await shelfOfPictures())?.entries ?? [];
	const kept = totals(entries);
	const wizard = openPrepareWizard(
		byId("prepare-dialog"),
		kinds.map((kind) => ({ ...kind, ready: kept.get(kind.id) })),
		{
			close: (play) => startOver(play ? "game" : "welcome", source, { label, quit: !play }),
			look: showPictures,
		},
		{ quality: qualityOf(entries) },
	);
	const { end } = await run(await wizard.chosen, wizard).catch((error) => {
		mainLogger.error("Prepare", "Preparing pictures failed: {}", error?.stack ?? error);
		return { end: "failed" };
	});
	wizard.end(end);
}

/** The button of the welcome screen that shows them, once there are any. */
export async function offerPictures() {
	const button = byId("pictures");
	button.onclick = showPictures;
	const entries = (await shelfOfPictures())?.entries ?? [];
	if (!entries.length) return;
	const bytes = entries.reduce((sum, { size }) => sum + size, 0);
	button.querySelector("small").textContent =
		`${count(entries.length)} windows, icons and other art, ${megabytes(bytes)} in this browser`;
	button.hidden = false;
}
