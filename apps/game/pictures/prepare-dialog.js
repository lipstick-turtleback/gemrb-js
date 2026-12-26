// What the wizard "Prepare finer pictures" says and shows; prepare-wizard.jsx draws it (owner requests 2026-12-25;
// packages/finer-pictures/docs/how-it-works.md § Prepared before the game). Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

export const count = (n) => n.toLocaleString("en-US");
export const megabytes = (bytes) => `${(bytes / 1e6).toFixed(bytes < 99.5e6 ? 1 : 0)} MB`;

/** Never "100%" before the end. */
export const percent = (part) => `${Math.floor(part * 100 + 1e-9)}%`;

/** What the player reads at the end. */
export const ENDS = {
	done: ["Your pictures are ready", "The game shows them at once from now on, on every visit."],
	stopped: ["Stopped", "What is ready stays. The next time goes on from here."],
	unable: [
		"This computer can’t enlarge pictures",
		"The browser gave no access to the graphics card. The game plays as well with the original art.",
	],
	unableSuper: [
		"Super quality does not work here",
		"The browser could not run the larger network. Fast quality works without it.",
	],
	full: [
		"The browser has no room left",
		"What is ready stays. Free some disk space, or allow this page to store files, then go on.",
	],
	failed: ["Something went wrong", "What is ready stays. The game itself is not affected."],
};

/** How far a kind is, by the time its things take (`COST` in prepare-pictures.js) where that is known. */
export const shareOf = ({ done, total, worked = done, work = total }) => (work ? worked / work : 1);

/** The words and the bar under the title while it works. */
export function summary({ kinds }) {
	const sum = (key) => kinds.reduce((all, kind) => all + kind[key], 0);
	const [total, done] = [sum("total"), sum("done")];
	return {
		// one window takes as long as a hundred icons
		part: shareOf({
			worked: kinds.reduce((all, { done, worked = done }) => all + worked, 0),
			work: kinds.reduce((all, { total: things, work = things }) => all + work, 0),
		}),
		text: `${count(done)} of ${count(total)} done, ${count(total - done)} to go · ${count(sum("pictures"))} pictures, ${megabytes(sum("bytes"))}`,
	};
}

/** What is left, in words. The first seconds say little. */
export function timeLeft(took, part) {
	if (part >= 1) return "Writing the last ones…";
	const left = (took / 1000 / part) * (1 - part);
	if (took < 4000 || !(left < 36_000)) return "Working out how long it takes…";
	if (left < 50) return `About ${Math.max(5, Math.ceil(left / 10) * 10)} seconds to go`;
	const minutes = Math.round(left / 60) || 1;
	return `About ${minutes} minute${minutes > 1 ? "s" : ""} to go`;
}
