// The controls that the page's menus are made of: a button with its menu, a slider's number, a switch that is kept.
// Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger } from "@gemrb-js/engine";
import { gameOnScreen } from "./page-chrome.js";

const byId = (id) => document.getElementById(id);

/** The keys go back to the game: Space would press the button again instead of pausing. */
export function backToGame(button) {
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
