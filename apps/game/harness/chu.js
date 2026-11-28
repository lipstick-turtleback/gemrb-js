// SPDX-License-Identifier: GPL-2.0-or-later
import {
	BitOp,
	Button,
	ButtonFlags,
	ControlAction,
	createGameDataServices,
	createResourceCache,
	createTlkStringCache,
	createWindowFromChu,
	DebugMode,
	EventType,
	extToType,
	GameData,
	GEM_MB,
	getFont,
	loadGameFonts,
	Point,
	parseChu,
	setAnimation,
	setBAM,
	setDebugMode,
	setItemIcon,
	setSpellIcon,
	TLKImporter,
	ViewFlags,
	WindowFlags,
	WindowManager,
} from "@grb/engine";
import { createCanvasVideo } from "@grb/platform-web/canvas-video";
import { redrawDebugGeometry } from "../log-console.js";
import { mountGame, webCompression } from "./common.js";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("preview");
const pack = document.getElementById("pack");
const id = document.getElementById("window-id");
const fixture = document.getElementById("fixture");
const geometry = document.getElementById("geometry");
const status = document.getElementById("status");
const video = createCanvasVideo(canvas);
let win;
let manager;
let loadRequest = 0;

pack.value = params.get("pack") ?? "GUIREC";
id.value = params.get("window") ?? "2";
geometry.checked = params.get("debugGeometry") === "1";
function setGeometry() {
	setDebugMode(
		DebugMode.TEXT | DebugMode.VIEWS | DebugMode.WINDOWS,
		geometry.checked ? BitOp.OR : BitOp.NAND,
	);
	redrawDebugGeometry(manager);
}
geometry.addEventListener("change", setGeometry);
setGeometry();
for (const link of document.querySelectorAll("nav a")) {
	const url = new URL(link.href);
	if (params.has("game")) url.searchParams.set("game", params.get("game"));
	link.href = url.href;
}

const resources = mountGame().then(async ({ filesystem, scheduler }) => {
	const cache = createResourceCache(scheduler, { compression: webCompression });
	const gameData = new GameData(createGameDataServices(cache));
	const { getEntry } = createTlkStringCache(filesystem);
	const tlk = new TLKImporter({ getEntry });
	const getString = (ref) => tlk.getString(ref);
	await loadGameFonts({
		loadTable: (name) => gameData.loadTable(name),
		loadBam: cache.peekBamFont,
		getTtfBytes: (name) => scheduler.getBytesSync(name, extToType("ttf")),
		video,
	});
	return { scheduler, cache, gs: { gameData, getString } };
});

function applyFixture(target, data, gs) {
	for (const [key, values] of Object.entries(data)) {
		const control = target.getControl(Number(key));
		if (!control) throw new Error(`Window has no control ${key}`);
		if (values.font) {
			const font = getFont(values.font);
			if (!font) throw new Error(`Unknown font ${values.font}`);
			if (control.setFont) control.setFont(font);
			else if (control instanceof Button) control.font = font;
			else throw new Error(`Control ${key} does not support fonts`);
		}
		if (typeof values.text === "string") control.setText(values.text);
		if (values.visible !== undefined) control.setVisible(values.visible);
		if (values.disabled !== undefined)
			control.setFlags(ViewFlags.Disabled, values.disabled ? BitOp.OR : BitOp.NAND);
		if (values.options) {
			control.setSelectOptions(
				values.options.map((text, value) => ({ text, value })),
				true,
			);
			control.setAction(ControlAction.Select, () => {
				status.value = `Selected response ${Number(control.value) + 1}`;
			});
		}
		if (!(control instanceof Button)) continue;
		if (values.state !== undefined) control.setState(values.state);
		if (values.bam) setBAM(gs, control, values.bam, values.cycle ?? 0, values.frame ?? 0);
		if (values.item) setItemIcon(gs, control, values.item);
		if (values.spell) setSpellIcon(gs, control, values.spell, 1);
		if (values.animation) setAnimation(gs, control, values.animation, values.cycle ?? 0);
		if (values.bam || values.item || values.spell || values.animation)
			control.setFlags(ButtonFlags.PICTURE, BitOp.OR);
	}
}

async function loadWindow() {
	const request = ++loadRequest;
	try {
		status.value = "Loading resources…";
		const { scheduler, cache, gs } = await resources;
		const name = pack.value.trim().toUpperCase();
		const bytes = scheduler.getBytesSync(name, extToType("chu"));
		if (!bytes) throw new Error(`No CHU resource named ${name}`);
		const chu = parseChu(bytes, name);
		const index = chu.windows.findIndex((entry) => entry.windowId === Number(id.value));
		if (index === -1)
			throw new Error(
				`Available windows: ${chu.windows.map((entry) => entry.windowId).join(", ")}`,
			);
		const data = JSON.parse(fixture.value || "{}");
		if (request !== loadRequest) return;
		win?.close();
		win = null;
		const next = new WindowManager();
		const preview = createWindowFromChu(chu, index, {
			windowManager: next,
			getAnimationFactory: cache.peekBamFactory,
			getBackgroundSprite: cache.peekMosSprite,
			getButtonFont: () => getFont("STONESML"),
			getFont,
			getString: gs.getString,
			scrollbarTemplate: cache.peekScrollbarTemplate(),
		});
		if (!preview) throw new Error("Could not create the CHU window");
		try {
			preview.setFrameOrigin(new Point(0, 0));
			preview.setFlags(WindowFlags.Borderless, BitOp.OR);
			applyFixture(preview, data, gs);
		} catch (error) {
			preview.close();
			throw error;
		}
		manager = next;
		win = preview;
		video.resize(Math.max(1, win.frame.w), Math.max(1, win.frame.h));
		const record = chu.windows[index];
		const controls = chu.controls.slice(
			record.firstControlIndex,
			record.firstControlIndex + record.controlCount,
		);
		status.value = `${name} window ${id.value} · controls: ${controls
			.filter(Boolean)
			.map((entry) => entry.controlId)
			.join(", ")}`;
	} catch (error) {
		if (request !== loadRequest) return;
		console.error("CHU harness:", error);
		status.value = error.message;
	}
}
document.getElementById("window-form").addEventListener("submit", (event) => {
	event.preventDefault();
	void loadWindow();
});
document.getElementById("apply").addEventListener("click", loadWindow);
for (const [name, type] of [
	["pointermove", EventType.MouseMove],
	["pointerdown", EventType.MouseDown],
	["pointerup", EventType.MouseUp],
	["wheel", EventType.MouseScroll],
]) {
	canvas.addEventListener(
		name,
		(event) => {
			if (!win) return;
			const bounds = canvas.getBoundingClientRect();
			const pos = new Point(
				((event.clientX - bounds.left) * canvas.width) / bounds.width,
				((event.clientY - bounds.top) * canvas.height) / bounds.height,
			);
			if (
				win.dispatchEvent({
					type,
					pos,
					button: event.button === 2 ? GEM_MB.MENU : GEM_MB.ACTION,
					deltaX: 0,
					deltaY: Math.sign(event.deltaY ?? 0),
				})
			)
				event.preventDefault();
		},
		{ passive: false },
	);
}
canvas.addEventListener("contextmenu", (event) => event.preventDefault());
function frame() {
	if (win) {
		video.display.clear();
		video.pushDrawingBuffer(video.display);
		manager.drawWindows(video);
		video.swapBuffers();
	}
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
void loadWindow();
