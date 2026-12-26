// The page around the game: which phase it is in, the status line, menus and the debug drawer.
// Host chrome only. It shows what the host tells it and never touches engine state (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@gemrb-js/engine";

const byId = (id) => document.getElementById(id);

/** The phases of the page. `style.css` decides what each one shows (`body[data-phase]`). */
export const PHASES = ["welcome", "loading", "menu", "playing", "error"];
const REFUSAL_SHOWN_MS = 12_000;
const currentPhase = () => document.body.dataset.phase;
/** Is there a game on screen, so that a refused folder must not take it away? */
export const gameOnScreen = () => currentPhase() === "menu" || currentPhase() === "playing";

/** @param {"welcome"|"loading"|"menu"|"playing"|"error"} phase */
export function setPhase(phase) {
	if (!PHASES.includes(phase)) throw new Error(`unknown page phase ${phase}`);
	document.body.dataset.phase = phase;
	byId("empty").hidden = gameOnScreen();
}

/** "info", "busy" (still going, or counted) or "error": the colour of the status dot. */
export function statusTone(message, progress = null) {
	if (/\b(fail|failed|error|unavailable|could not|cannot)\b/i.test(message)) return "error";
	return progress !== null || /…$/.test(message) ? "busy" : "info";
}

/**
 * The status line, and the step under the title of the loading screen.
 * @param {string} message
 * @param {{progress?: number|null, tone?: string, title?: string}} [options] progress runs from
 *   0 to 1; `title` is shown on hover, or else the message, which the bar may cut off
 */
export function setStatus(
	message,
	{ progress = null, tone = statusTone(message, progress), title = message } = {},
) {
	const status = byId("status");
	status.textContent = message;
	status.title = title;
	status.dataset.tone = tone;
	status.dataset.long = String(message.length > 90);
	byId("loading-step").textContent = message;
	const bar = byId("task-progress");
	bar.hidden = progress === null;
	if (progress !== null) bar.value = progress;
}

/** What the status line says while playing: the place for a player, its code as well for a tester. */
export const placeStatus = ({ place, area, label, debug = false }) =>
	debug ? [label, place, area].filter(Boolean).join(" · ") : place || label;

/** A folder or address names the game; a path such as "/game" does not. */
export const gameName = (label) => (/^(\/|https?:)/.test(label) || !label ? "your game" : label);

/** Show the loading screen for a game. */
export function showLoading(label) {
	byId("loading-title").textContent = `Opening ${gameName(label)}`;
	setPhase("loading");
}

/** Refused before a running game was closed: `code` picks the words in `explainFailure`. */
export function openRefusal(code, message) {
	return Object.assign(new Error(message), { code, refused: true });
}

/**
 * What went wrong in the player's words. The engine's own message is kept as the detail.
 * `retry`: whether opening the same place again can help.
 * @param {any} error
 * @param {string} [label] the folder or address that was opened
 */
export function explainFailure(error, label = "") {
	const place = gameName(label) === "your game" ? "that location" : `“${label}”`;
	if (error?.code === "NO_GAME_KEY")
		return {
			title: "That isn’t a game folder",
			text: `There is no chitin.key in ${place}. Choose the folder the game was installed to. The file sits directly inside it, next to the data folder.`,
			retry: false,
		};
	if (error?.code === "NO_PERMISSION")
		return {
			title: "The browser needs your permission",
			text: `Allow this page to read ${place}, then try again. It only reads the files; nothing is uploaded.`,
			retry: true,
		};
	if (error?.name === "NotFoundError")
		return {
			title: "The folder has moved",
			text: `${place} is not where it was. Choose its new location.`,
			retry: false,
		};
	return {
		title: "The game didn’t start",
		text: "The files were found, but the engine stopped while opening them. Try again, or check that the installation is complete.",
		retry: true,
	};
}

/** Why the game cannot be saved now, by the engine's reasons (canSave, SaveGameIterator.js). */
const SAVE_REFUSALS = Object.freeze({
	1: "Finish this scene or leave the shop, then save.",
	2: "Finish the conversation, then save.",
	3: "You can’t save during a fight.",
	4: "The game doesn’t allow saving here.",
	5: "You can’t save while a party member is dead, helpless or out of control.",
	6: "Bring the whole party together, then save.",
	7: "You can’t save with enemies nearby.",
	8: "Finish the conversation, then save.",
	9: "The game doesn’t allow saving right now.",
	10: "Wait for the spell on the ground to end, then save.",
});
/** @param {number} result what the engine answered @param {string} [other] for a reason without words */
export const explainSaveRefusal = (result, other = "The game can’t be saved right now.") =>
	SAVE_REFUSALS[result] ?? other;

/** The refusal on show, and the line it covers. */
let refusal = null;
/** Show a refusal in the status line for a while; the line before it comes back. */
export function showRefusal(text) {
	const now = byId("status").textContent;
	const covers = refusal?.text === now ? refusal.covers : now;
	const mine = { text, covers };
	refusal = mine;
	setStatus(text, { tone: "error" });
	setTimeout(() => {
		if (refusal === mine && byId("status").textContent === text) setStatus(covers);
	}, REFUSAL_SHOWN_MS);
}

/** Log a failed open and tell the player. A refusal leaves a running game on screen. */
export function reportBootFailure(error, label) {
	const message = error?.message ?? String(error);
	mainLogger.event(LOG_LEVEL.ERROR, "Boot", { stack: error?.stack }, "boot failed: {}", message);
	const { title, text, retry } = explainFailure(error, label);
	const shown = error?.refused ? `${title}. ${text}` : `${title}: ${message}`;
	// The game goes on, so its own line comes back once the refusal has been read.
	if (error?.refused && gameOnScreen()) return showRefusal(shown);
	setStatus(shown, { tone: "error" });
	byId("failure-title").textContent = title;
	byId("failure-text").textContent = text;
	byId("failure-detail").textContent = message;
	// Without a folder picker, trying again is the only thing left to offer.
	byId("retry").hidden = !retry && "showDirectoryPicker" in window;
	setPhase("error");
}

/** The keys go back to the game: Space would press the button again instead of pausing. */
function backToGame(button) {
	(gameOnScreen() ? byId("view") : button).focus({ preventScroll: true });
}

/** A button and its popover. Closes on Escape, focus leaving, an outside click or a second press. */
export function mountPopover(toggleId, menuId) {
	const menu = byId(menuId);
	const toggle = byId(toggleId);
	if (!menu || !toggle) {
		mainLogger.warning("Host", "popover markup missing (#{} / #{})", menuId, toggleId);
		return;
	}
	const setOpen = (open) => {
		menu.hidden = !open;
		toggle.setAttribute("aria-expanded", String(open));
	};
	toggle.addEventListener("click", () => {
		setOpen(menu.hidden);
		if (menu.hidden) backToGame(toggle);
	});
	menu.addEventListener("click", (e) => {
		if (e.target.closest("button")) setOpen(false); // a command was chosen
	});
	document.addEventListener("pointerdown", (e) => {
		if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
	});
	toggle.parentElement.addEventListener("focusout", (e) => {
		if (e.relatedTarget && !toggle.parentElement.contains(e.relatedTarget)) setOpen(false);
	});
	toggle.parentElement.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && !menu.hidden) {
			setOpen(false);
			backToGame(toggle);
		}
		e.stopPropagation(); // keep game hotkeys out of the popover's controls
	});
}

/** Live "%" readouts next to range inputs (`<output for=…>`). */
export function mountRangeReadouts() {
	for (const out of document.querySelectorAll("output[for]")) {
		const input = byId(out.htmlFor.value);
		if (!input) continue;
		const sync = () => {
			out.textContent = `${input.value}%`;
		};
		input.addEventListener("input", sync);
		sync();
	}
}

/**
 * A switch whose choice is kept in this browser. Until there is one, it stands as the page has it.
 * @param {(on: boolean) => void} apply called now, and again after each click
 * @param {string|null} [forced] "1" or "0" from the page's address: wins, and is not kept
 */
export function bindSwitch(id, key, apply, forced = null) {
	const el = byId(id);
	if (!el) {
		mainLogger.error("Host", "The page has no #{} switch", id);
		return;
	}
	try {
		const choice = forced ?? localStorage.getItem(key);
		if (choice !== null) el.checked = choice === "1";
	} catch (error) {
		mainLogger.warning("Host", "Could not read {}: {}", key, error.message);
	}
	apply(el.checked);
	el.addEventListener("change", () => {
		apply(el.checked);
		try {
			localStorage.setItem(key, el.checked ? "1" : "0");
		} catch (error) {
			mainLogger.warning("Host", "Could not save {}: {}", key, error.message);
		}
	});
}

/** Debug drawer (index.html #debug-drawer): toggle button + ` key, tabs. The button, the key and the
 * drawer are there only while "Debug tools" is on in Settings. All of it is kept per browser.
 * Host chrome only — every control inside keeps its own id binding. */
export function mountDebugDrawer() {
	const drawer = byId("debug-drawer");
	const toggle = byId("debug-toggle");
	const tools = byId("debug-tools");
	if (!drawer || !toggle || !tools) {
		mainLogger.warning("Host", "debug markup missing (#debug-drawer, #debug-toggle, #debug-tools)");
		return;
	}
	const KEY = "grb.ui.debugDrawer";
	const tabs = [...drawer.querySelectorAll("[data-dtab]")];
	let st = { tools: false, open: false, tab: "world" };
	try {
		st = { ...st, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
	} catch (err) {
		// rule 12: a corrupt/unavailable drawer state resets to the defaults.
		mainLogger.event(
			LOG_LEVEL.DEBUG,
			"Host",
			{ error: String(err?.message ?? err) },
			"debug drawer state unreadable; using defaults",
		);
	}
	const apply = () => {
		if (!st.tools) st.open = false;
		tools.checked = st.tools;
		toggle.hidden = !st.tools;
		drawer.hidden = !st.open;
		toggle.setAttribute("aria-expanded", String(st.open));
		for (const b of tabs) {
			const on = b.dataset.dtab === st.tab;
			b.classList.toggle("on", on);
			b.setAttribute("aria-selected", String(on));
			b.tabIndex = on ? 0 : -1;
		}
		for (const p of drawer.querySelectorAll("[data-dpane]")) p.hidden = p.dataset.dpane !== st.tab;
		try {
			localStorage.setItem(KEY, JSON.stringify(st));
		} catch (err) {
			// rule 12: the drawer still works, the preference just does not survive a reload.
			mainLogger.event(
				LOG_LEVEL.DEBUG,
				"Host",
				{ error: String(err?.message ?? err) },
				"debug drawer state not persisted",
			);
		}
	};
	const set = (patch) => {
		st = { ...st, ...patch };
		apply();
	};
	tools.addEventListener("change", () => set({ tools: tools.checked }));
	toggle.addEventListener("click", () => {
		set({ open: !st.open });
		backToGame(toggle);
	});
	byId("debug-close")?.addEventListener("click", () => {
		set({ open: false });
		backToGame(toggle);
	});
	// A switch ticked with the mouse gives the keys back too; ticked with the keyboard it keeps them.
	drawer.addEventListener("click", (e) => {
		if (e.detail > 0 && e.target.type === "checkbox") backToGame(e.target);
	});
	for (const [i, b] of tabs.entries()) {
		b.addEventListener("click", () => set({ tab: b.dataset.dtab }));
		b.addEventListener("keydown", (e) => {
			const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
			if (!step) return;
			e.stopPropagation(); // the arrows scroll the game map
			const next = tabs[(i + step + tabs.length) % tabs.length];
			set({ tab: next.dataset.dtab });
			next.focus();
		});
	}
	window.addEventListener("keydown", (e) => {
		if (!st.tools || e.code !== "Backquote" || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
		e.preventDefault();
		set({ open: !st.open });
	});
	// keep game hotkeys from firing while typing in the drawer's fields
	drawer.addEventListener("keydown", (e) => {
		if (e.target.closest("input, select, textarea")) e.stopPropagation();
	});
	apply();
}
