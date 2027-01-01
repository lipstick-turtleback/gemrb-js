/** What the training says while it runs: a few facts, then a line every half minute. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { styleText } from "node:util";
import { countRounds } from "./pace.js";

/** In color on a terminal, plain in a file. */
const paint = (style, text) => styleText(style, text, { stream: process.stdout });
const number = (value) => value.toLocaleString("en-US");

export const title = (text) => paint("bold", `\n${text}`);
export const fact = (name, text) => `  ${paint("dim", name.padEnd(12))} ${text}`;

/** 5 h 59 min, 12 min, 40 s. */
export function duration(ms) {
	const seconds = Math.max(0, Math.round(ms / 1000));
	if (seconds < 60) return `${seconds} s`;
	const minutes = Math.round(seconds / 60);
	return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const timeText = (minutes, rounds = countRounds(minutes)) => {
	const all = duration(minutes * 60_000);
	return rounds > 1 ? `${all} in ${rounds} cosine cycles` : `${all} with cosine decay`;
};

export const startLines = (
	{
		device,
		numbers,
		learnsFrom,
		testedOn,
		best,
		distinct = 0,
		heldPlain = 0,
		batch = 16,
		only,
		glyphs,
	},
	minutes,
	restarts,
) =>
	[
		fact("network", `${number(numbers)} numbers, on ${device}`),
		...(learnsFrom
			? [
					fact(
						"game art",
						`${number(learnsFrom + distinct)} sources (${number(learnsFrom)} items + ${number(distinct)} shadow-free pictures)`,
					),
					fact("held out", `${number(testedOn)} items + ${number(heldPlain)} shadow-free pictures`),
				]
			: []),
		...(only === "real"
			? []
			: [fact("generated", glyphs ? "procedural drawings and emoji" : "procedural drawings")]),
		fact("examples", `${batch} per step, made on demand. Fresh excludes replays.`),
		fact("score", best ? `${best.toFixed(4)} to beat; 1 is perfect` : "none yet; 1 is perfect"),
		fact("time", timeText(minutes, restarts) + (restarts > 1 ? ", restarting from best" : "")),
		fact("stop", "Ctrl+C keeps saved weights. Omit --new to resume."),
		"",
		paint("dim", "       time        left     steps       fresh    loss   score    than best"),
	].join("\n");

export function scoreLine({ step, fresh, loss, score, before, took, left }) {
	const facts = [
		duration(took).padStart(11),
		duration(left).padStart(12),
		number(step).padStart(10),
		number(fresh).padStart(12),
		loss.toFixed(3).padStart(8),
	].join("");
	const change = score - before;
	const than = `${change < 0 ? "-" : "+"}${Math.abs(change).toFixed(4)}`.padStart(13);
	const mark = score.toFixed(4).padStart(8);
	return change > 0
		? `${paint("dim", facts)}${paint(["bold", "green"], `${mark}${than}  ✔ saved`)}`
		: `${paint("dim", facts)}${mark}${paint("dim", than)}`;
}

/** @param {{how: string, best: number, isSaved: boolean, options: string}} end `options` name the network in the next command */
export const endLines = ({ how, best, isSaved, options }) =>
	[
		title(isSaved ? `${how} A better network is saved, with ${best.toFixed(4)}.` : how),
		isSaved
			? fact("measure it", `npm run measure${options && ` -- ${options}`}`)
			: fact("saved", "nothing: none was better than the one it started from"),
		fact("go on", "repeat the training command without --new"),
		"",
	].join("\n");
