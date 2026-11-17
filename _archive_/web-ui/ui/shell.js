// Shell chrome (docs/web/ui-overhaul.md §4/§7): top-left status chip
// (pause always visible), the PERMANENT "Open game folder…" #pick button
// (user law 2026-11-11: the only way to start a new game, present in every
// state, never a debug control), and the Session popover holding the rest
// of the old row's player half (#areas, saves, reset layout).
// SPDX-License-Identifier: GPL-2.0-or-later

import { getVolume, isMuted, setMuted, setVolume } from "../sound.js";
import { help, prefs } from "./store.js";

export function isFieldKeyTarget(target) {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable || target.matches("input, textarea, select"))
	);
}

/** @param {{paused?: boolean, area?: string, ready?: boolean}} s */
export function setChip(s) {
	const pause = document.getElementById("pause-ind");
	if (pause) {
		if (s.ready !== undefined) pause.disabled = !s.ready;
		if (s.paused !== undefined) {
			pause.textContent = s.paused ? "⏸" : "▶";
			pause.classList.toggle("grb-paused", s.paused);
			pause.setAttribute("aria-pressed", String(s.paused));
			pause.title = s.paused ? "Paused (Space resumes)" : "Running (Space pauses)";
		}
	}
	const area = document.getElementById("area-name");
	if (area && s.area !== undefined) area.textContent = s.area;
}

export function initShell() {
	const btn = document.getElementById("session-btn");
	const pop = document.getElementById("session-pop");
	if (btn && pop) {
		btn.addEventListener("click", (e) => {
			e.stopPropagation();
			pop.hidden = !pop.hidden;
			btn.setAttribute("aria-expanded", String(!pop.hidden));
		});
		document.addEventListener("pointerdown", (e) => {
			if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) {
				pop.hidden = true;
				btn.setAttribute("aria-expanded", "false");
			}
		});
		// Capture phase: an open popover unwinds before the window Esc chain.
		window.addEventListener(
			"keydown",
			(e) => {
				if (
					e.key === "F10" &&
					!e.shiftKey &&
					!e.altKey &&
					!e.ctrlKey &&
					!e.metaKey &&
					!isFieldKeyTarget(e.target)
				) {
					e.preventDefault();
					pop.hidden = !pop.hidden;
					btn.setAttribute("aria-expanded", String(!pop.hidden));
				} else if (e.key === "Escape" && !pop.hidden) {
					pop.hidden = true;
					btn.setAttribute("aria-expanded", "false");
					e.stopPropagation();
				}
			},
			true,
		);
	}
	// Master sound control (user law: 50% default): top button mutes/unmutes
	// everything and shows state; the popover slider sets the master volume.
	const soundBtn = document.getElementById("sound-btn");
	const vol = document.getElementById("volume");
	const paintSound = () => {
		if (!soundBtn) return;
		const m = isMuted();
		soundBtn.classList.toggle("grb-muted", m);
		soundBtn.setAttribute("aria-pressed", String(m));
		soundBtn.title = m
			? "Sound muted — click to unmute"
			: `Sound ${Math.round(getVolume() * 100)}% — click to mute`;
		if (vol) vol.value = String(Math.round(getVolume() * 100));
	};
	soundBtn?.addEventListener("click", () => {
		setMuted(!isMuted());
		paintSound();
	});
	vol?.addEventListener("input", () => {
		setVolume(Number(vol.value) / 100);
		if (isMuted() && Number(vol.value) > 0) setMuted(false);
		paintSound();
	});
	paintSound();
	// Pre-boot invitation card CTA delegates to the permanent #pick (one id).
	document
		.querySelector('#empty [data-action="pick"]')
		?.addEventListener("click", () => document.getElementById("pick")?.click());
	// P8: session-menu entries for settings + help.
	document.getElementById("open-settings")?.addEventListener("click", () => {
		prefs.set({ ...prefs.get(), open: true });
		pop.hidden = true;
	});
	document.getElementById("open-help")?.addEventListener("click", () => {
		help.set({ open: true });
		pop.hidden = true;
	});
	// Reset UI Layout (spec §5.5): geometry keys only, then re-apply defaults.
	document.getElementById("reset-layout")?.addEventListener("click", () => {
		for (const k of Object.keys(localStorage)) {
			if (k.startsWith("grb-win-") || k === "grb-hud") localStorage.removeItem(k);
		}
		location.reload();
	});
}
