// P8 (docs/web/ui-overhaul.md §20/§21): preferences window + help overlay.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useState } from "preact/hooks";
import { setPref } from "./prefs.js";
import { help, prefs } from "./store.js";
import { WindowPanel } from "./windows.jsx";

function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

const SCALES = [80, 90, 100, 110, 125, 150];

export function SettingsWindow() {
	const p = useStore(prefs);
	return (
		<WindowPanel
			id="settings"
			title="UI Settings"
			class="grb-settings"
			open={p.open}
			defaultGeom={{ x: 520, y: 120, w: 300, h: 300 }}
			onClose={() => setPref({ open: false })}
		>
			<label class="grb-set-row">
				UI scale
				<select
					value={String(p.scale)}
					onChange={(e) => setPref({ scale: Number(e.currentTarget.value) })}
				>
					{SCALES.map((s) => (
						<option key={s} value={s}>
							{s}%
						</option>
					))}
				</select>
			</label>
			<label class="grb-set-row">
				Density
				<select value={p.density} onChange={(e) => setPref({ density: e.currentTarget.value })}>
					<option value="compact">compact</option>
					<option value="comfortable">comfortable</option>
				</select>
			</label>
			<label class="grb-set-row">
				<input
					type="checkbox"
					checked={p.blur}
					onChange={(e) => setPref({ blur: e.currentTarget.checked })}
				/>
				frosted-glass blur
			</label>
			<label class="grb-set-row">
				<input
					type="checkbox"
					checked={p.autoPause}
					onChange={(e) => setPref({ autoPause: e.currentTarget.checked })}
				/>
				auto-pause on management panels
			</label>
			<button
				type="button"
				class="grb-set-reset"
				onClick={() => {
					for (const k of Object.keys(localStorage)) {
						if (k.startsWith("grb-win-") || k === "grb-hud") localStorage.removeItem(k);
					}
					location.reload();
				}}
			>
				Reset UI layout
			</button>
		</WindowPanel>
	);
}

const HOTKEYS = [
	["Space", "pause / resume"],
	["T", "actions for hovered creature"],
	["G", "backpack"],
	["E", "equipment"],
	["C", "character record"],
	["J", "journal"],
	["B", "spellbook"],
	["M", "area map"],
	["I", "inspect hovered creature"],
	["F9", "developer panel"],
	["F10", "session menu"],
	["1–9", "dialogue reply"],
	["Enter", "dialogue continue / exit"],
	["Esc", "close top window / cancel"],
	["?", "this help"],
];

export function HelpOverlay() {
	const h = useStore(help);
	useEffect(() => {
		if (!h.open) return;
		const esc = (e) => {
			if (e.key === "Escape") help.set({ open: false });
		};
		window.addEventListener("keydown", esc, true);
		return () => window.removeEventListener("keydown", esc, true);
	}, [h.open]);
	if (!h.open) return null;
	return (
		<div
			id="help"
			role="dialog"
			aria-label="help"
			onPointerDown={(e) => {
				if (e.target === e.currentTarget) help.set({ open: false });
			}}
		>
			<div class="grb-help-card">
				<h3>Controls</h3>
				<div class="grb-help-cols">
					<div>
						{HOTKEYS.map(([k, v]) => (
							<p key={k}>
								<kbd>{k}</kbd> {v}
							</p>
						))}
					</div>
					<div>
						<p>
							<kbd>left click</kbd> action: attack / talk / open / move · select party
						</p>
						<p>
							<kbd>left drag</kbd> select party (rectangle)
						</p>
						<p>
							<kbd>right click</kbd> action menu on target / cancel targeting
						</p>
						<p>
							<kbd>right drag</kbd> pan camera
						</p>
						<p>
							<kbd>middle drag</kbd> pan camera
						</p>
						<p>
							<kbd>double click</kbd> center camera
						</p>
						<p>
							<kbd>wheel</kbd> zoom
						</p>
						<p>
							<kbd>right-click item / Shift+F10</kbd> details + use
						</p>
						<p>
							<kbd>drag item</kbd> transfer to chest / slot
						</p>
						<p>
							<kbd>map click</kbd> move party · <kbd>hover</kbd> info chip
						</p>
					</div>
				</div>
				<h3>Developer cheats</h3>
				<p class="grb-help-note">
					The Developer panel (F9) has scenario cheats: teleport, god mode, heal, rest, unlock
					doors, +gold, give potion — plus overlays (fog, night tint, follow) and the store /
					world-map labs. Settings persist across reloads.
				</p>
				<button type="button" onClick={() => help.set({ open: false })}>
					close · Esc
				</button>
			</div>
		</div>
	);
}
