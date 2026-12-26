// The log itself, in Debug tools › Log: the last messages of the engine and the page, live. What is logged at all is chosen by
// the filter below it (log-console.js); the box and the list here only sift what is there.
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL } from "@gemrb-js/engine";

/** Lines on the page. The logger keeps the last 500 itself. */
export const LINES = 300;
/** Many lines may come in one frame of the game; the list takes them together. */
const PAUSE_MS = 200;
const MOST_DATA = 4000; // letters of what belongs to a line
const UP_TO = { error: LOG_LEVEL.ERROR, warning: LOG_LEVEL.WARNING, debug: LOG_LEVEL.DEBUG };

const byId = (id) => document.getElementById(id);
const clock = (time) => new Date(time).toLocaleTimeString("en-GB");

function make(tag, props, ...inside) {
	const node = Object.assign(document.createElement(tag), props);
	node.append(...inside);
	return node;
}

function lineOf({ time, levelName, category, owner, message, data }) {
	const line = make(
		"li",
		{ title: category },
		make("time", {}, clock(time)),
		make("b", {}, owner),
		make("span", {}, message),
	);
	line.dataset.level = levelName;
	if (data !== undefined) {
		const text = make("pre", {});
		const more = make("details", {}, make("summary", {}, "Details"), text);
		// written out only for those who look
		more.addEventListener("toggle", () => {
			text.textContent ||= JSON.stringify(data, null, 2).slice(0, MOST_DATA);
		});
		line.append(more);
	}
	return line;
}

/** @param {ReturnType<typeof import("@gemrb-js/engine").createLogger>} logger @param {(work: () => void, ms: number) => void} [later] */
export function mountLogView(logger, later = setTimeout) {
	const [pane, list, box, level] = ["pane-log", "log-list", "log-search", "log-level"].map(byId);
	let cleared = 0;
	/** @type {object[]} at most `LINES` */
	let coming = [];
	let waiting = false;

	const sift = (entries) => {
		const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
		return entries.filter(({ time, text }) => {
			const line = text.toLowerCase();
			return time > cleared && words.every((word) => line.includes(word));
		});
	};
	/** New lines at the end; the list follows them unless somebody reads further up. */
	const add = (entries) => {
		const following = !(list.scrollHeight - list.scrollTop - list.clientHeight > 40);
		list.append(...sift(entries).map(lineOf));
		const extra = Math.max(0, list.children.length - LINES);
		for (const old of [...list.children].slice(0, extra)) old.remove();
		if (following) list.scrollTop = list.scrollHeight;
		byId("log-empty").hidden = list.children.length > 0;
	};
	const rewrite = () => {
		coming = [];
		list.replaceChildren();
		list.scrollTop = 0;
		add(logger.recent({ level: UP_TO[level.value] }));
	};
	const catchUp = () => {
		waiting = false;
		const entries = coming;
		coming = [];
		if (!pane.hidden && !byId("debug-drawer").hidden) add(entries);
	};
	logger.subscribe((entry) => {
		if (pane.hidden || byId("debug-drawer").hidden) return; // it is written anew when it opens
		if (entry.level > UP_TO[level.value]) return;
		coming.push(entry);
		if (coming.length > LINES) coming.shift();
		if (!waiting) later(catchUp, PAUSE_MS);
		waiting = true;
	});
	pane.addEventListener("shown", rewrite);
	box.addEventListener("input", rewrite);
	level.addEventListener("change", rewrite);
	byId("log-clear").addEventListener("click", () => {
		cleared = Date.now();
		rewrite();
	});
}
