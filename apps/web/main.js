// GemRB.js browser host: pick a game root with the File System Access API,
// list areas from mastarea.2da, render each area floor (ARE → WED → TIS)
// through the same core pipeline the CLI uses, then pan/zoom it.
//
// Automation/CI: `?game=<url>` loads a game root over HTTP instead of the
// folder picker — the url is mounted by scripts/dev-web.js with GRB_DEV_GAME;
// `&area=AR0601` renders that area as soon as the boot finishes. This is how
// the Playwright e2e tests drive the viewer without a user gesture.
//
// Bundled by esbuild: `npm run dev` (watch + live reload) or `npm run build:web`.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	composeAreaView,
	createGameSources,
	extToType,
	mainLogger,
	parseLogLevel,
	parseTlk,
	TYPE_BY_EXT,
} from "@grb/core";
import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import {
	bootArea,
	buildScriptRegistry,
	createRng,
	DS_NONAME,
	Game,
	Movable,
	openDialog,
	Scriptable,
	Searchmap,
	TYPE,
} from "@grb/sim";
import { mountUI } from "./ui/overlays.jsx";
import { journal, popups, pushMessage } from "./ui/store.js";

const el = (id) => document.getElementById(id);
const statusEl = el("status");
const areasEl = el("areas");
const view = el("view");
const ctx = view.getContext("2d", { alpha: false });

/** @type {any} */
let game = null; // { scheduler, areas: string[] }

// ── Preact overlay helpers ─────────────────────────────────────────────────
// The host resolves TLK text before it reaches the stores: sim state stays
// numeric, stores hold view-ready strings (AGENTS.md model/view rule).
let msgSeq = 0;
const tlkCache = new Map();
/** @returns {Promise<string|null>} */
async function tlkStr(strref) {
	if (tlkCache.has(strref)) return tlkCache.get(strref);
	const tlk = game?.tlk;
	const s = tlk ? (await tlk.getString(strref)) || null : null;
	tlkCache.set(strref, s);
	return s;
}

// OverHeadText lifetime: 6 s on screen, last 2.56 s fading out
// (OverHeadText.cpp:134–159, reproduced in ms for the 10 Hz sim clock).
const OVERHEAD_LIFE_MS = 6000;
function pushPopups() {
	if (!sim) {
		if (popups.get().length) popups.set([]);
		return;
	}
	const items = [];
	const now = sim.game.gameTime;
	for (const a of sim.map.actors) {
		const oh = a.overHead;
		if (!oh) continue;
		const ageMs = (now - oh.since) * 100;
		if (ageMs < 0 || ageMs >= OVERHEAD_LIFE_MS) continue;
		const text = oh.text ?? tlkCache.get(oh.strref) ?? null;
		if (text == null) {
			if (oh.strref >= 0 && game?.tlk) void tlkStr(oh.strref); // warm cache
			continue;
		}
		const t = (OVERHEAD_LIFE_MS - ageMs) / 10; // OverHeadText.cpp fade ramp
		items.push({
			key: a.globalId,
			sx: a.pos.x * camera.scale + camera.tx,
			sy: a.pos.y * camera.scale + camera.ty - 24, // float above the sprite
			alpha: t < 256 ? (255 - t) / 255 : 1,
			text,
		});
	}
	popups.set(items);
}
mountUI(el("ui"));
/** @type {ImageBitmap|null} */
let bitmap = null;
/** @type {Awaited<ReturnType<typeof composeAreaView>>["entities"]|null} */
let entities = null;
/** @type {Awaited<ReturnType<typeof composeAreaView>>|null} */
let areaData = null; // last composeAreaView result (searchmap feeds the sim)
/** @type {Sim|null} */
let sim = null; // headless @grb/sim walk demo
const camera = { scale: 1, tx: 0, ty: 0 };

// Engine debug stream: `?grbLog=debug` (or =5) turns the walking/script/
// spell/combat event lines on in the browser console; `grbLogger` is
// exposed for runtime retuning from DevTools (grbLogger.setLevel("debug")).
// Default stays at WARNING so clean runs stay quiet.
mainLogger.setLevel(parseLogLevel(new URLSearchParams(location.search).get("grbLog")));
globalThis.grbLogger = mainLogger;

function status(msg, isError = false) {
	statusEl.textContent = msg;
	statusEl.classList.toggle("error", isError);
}

// ---------------------------------------------------------------- loading

el("pick").addEventListener("click", async () => {
	if (!("showDirectoryPicker" in window)) {
		status("This browser has no File System Access API — use Chrome/Edge.", true);
		return;
	}
	let dir;
	try {
		dir = await window.showDirectoryPicker();
	} catch {
		return; // user cancelled
	}
	await boot(new WebFilesystem(dir), dir.name);
});

/**
 * Shared boot for both game sources: build the resource pipeline, then fill
 * the area dropdown with the areas this viewer can actually draw (ARE + WED +
 * TIS in chitin.key). mastarea.2da is not the source: the BG2 demo lists
 * dozens of areas it does not ship, and omits renderable ones like AR0601 —
 * offering the listed-but-missing ones is what looked like "broken for any
 * area".
 * @param {import("@grb/core").GameFilesystem} filesystem
 * @param {string} label shown in the status line
 * @param {string} [autoArea] area to render right away (URL mode)
 */
async function boot(filesystem, label, autoArea) {
	status(`Opening ${label}…`);
	try {
		const { scheduler, key } = await createGameSources(
			filesystem,
			{},
			{ compression: webCompression },
		);
		if (!key) throw new Error("no chitin.key in this folder");
		const renderable = renderableAreas(key);
		// Game strings: dialog.tlk sits in the install root, not the KEY —
		// GemRB loads it straight from the VFS too. Trimmed installs may
		// lack it; the viewer then simply has no actor names.
		let tlk = null;
		try {
			tlk = await parseTlk(await filesystem.open("dialog.tlk"));
		} catch {
			/* no game strings in this install */
		}
		game = { scheduler, areas: renderable, tlk };
		tlkCache.clear(); // new game root → strrefs mean different things
		window.__grbGame = game; // e2e hook (scheduler + area list)
		areasEl.disabled = false;
		el("fit").disabled = false;
		areasEl.replaceChildren(
			new Option(`— ${renderable.length} renderable areas in this install —`, ""),
			...renderable.map((a) => new Option(a, a)),
		);
		status(`chitin.key: ${key.bifs.length} BIF(s), ${key.resourceCount} resources`);
		el("empty")?.remove();
		if (autoArea) {
			const match = renderable.find((a) => a.toUpperCase() === autoArea.toUpperCase());
			if (match) await loadArea(match);
			else status(`${autoArea}: no ARE+WED+TIS data in this install`, true);
		}
	} catch (err) {
		status(`Failed: ${err.message}`, true);
	}
}

/**
 * Areas the viewer can actually draw: every resRef in the KEY that has an ARE,
 * a WED tilemap and a same-named TIS tileset. mastarea.2da is useless here —
 * the BG2 demo ships only a handful of its areas' tile data, while some
 * renderable ones (AR0601) are not listed there at all.
 * @param {import("@grb/core").ChitinKey} key
 */
function renderableAreas(key) {
	const areType = extToType("are");
	const wedType = extToType("wed");
	const tisType = extToType("tis");
	const out = [];
	for (const entry of key.resources.values()) {
		if (entry.type !== areType) continue;
		const a = entry.resRef;
		if (key.has(a, wedType) && key.has(a, tisType)) out.push(a);
	}
	out.sort();
	return out;
}

// URL mode: ?game=/game&area=AR0601 — drives the e2e tests without a click.
const bootParams = new URLSearchParams(location.search);
if (bootParams.has("game")) {
	const area = bootParams.get("area")?.toUpperCase();
	boot(new HttpFilesystem(bootParams.get("game")), bootParams.get("game"), area);
}

areasEl.addEventListener("change", () => areasEl.value && loadArea(areasEl.value));

async function loadArea(name, enterVia) {
	if (!game) return;
	stopSim();
	// Sync the dropdown for ?area= auto-loads; bootArea reads areasEl.value.
	areasEl.value = name;
	status(`Rendering ${name}…`);
	const t0 = performance.now();
	try {
		const area = await composeAreaView({ scheduler: game.scheduler, name });
		entities = area.entities;
		areaData = area;
		el("entswrap").hidden = false;
		el("walkwrap").hidden = !area.searchmap;
		if (!area.searchmap) el("walk").checked = false;
		bitmap?.close?.();
		bitmap = await createImageBitmap(
			new ImageData(area.canvas.data, area.canvas.width, area.canvas.height),
		);
		status(
			`${name}: ${area.canvas.width}×${area.canvas.height}px — ${Math.round(performance.now() - t0)} ms` +
				(area.searchmap ? " · walk sim available" : ""),
		);
		fit();
		if (el("walk").checked) startSim(enterVia);
	} catch (err) {
		status(`${name}: ${err.message}`, true);
	}
}

// ---------------------------------------------------------------- camera

function fit() {
	if (!bitmap) return;
	const { width: cw, height: ch } = view.getBoundingClientRect();
	camera.scale = Math.min(cw / bitmap.width, ch / bitmap.height);
	camera.tx = (cw - bitmap.width * camera.scale) / 2;
	camera.ty = (ch - bitmap.height * camera.scale) / 2;
	draw();
}

// GemRB Game::UpdateViewportScrolls: while the sim walks, scroll toward
// centering the selected actor at ScrollSpeed screen px/s (GemRB default
// 150), clamped so the map never leaves the viewport. A map smaller than
// the viewport simply stays centered (it never scrolls away from fit()).
function scrollAxis(t, target, span, screen, step) {
	if (span <= screen) return (screen - span) / 2; // fits: pinned centered
	const lo = screen - span;
	const want = Math.max(lo, Math.min(0, target));
	const d = want - t;
	return Math.max(lo, Math.min(0, t + Math.sign(d) * Math.min(Math.abs(d), step)));
}

function followCamera(ticks) {
	const { width: cw, height: ch } = view.getBoundingClientRect();
	const s = camera.scale;
	const step = (150 * ticks * SIM_TICK_MS) / 1000; // px moved this burst
	camera.tx = scrollAxis(camera.tx, cw / 2 - sim.pc.pos.x * s, bitmap.width * s, cw, step);
	camera.ty = scrollAxis(camera.ty, ch / 2 - sim.pc.pos.y * s, bitmap.height * s, ch, step);
}

function draw() {
	pushPopups(); // world-space text popups track the camera each frame
	const dpr = window.devicePixelRatio || 1;
	const rect = view.getBoundingClientRect();
	if (
		view.width !== Math.round(rect.width * dpr) ||
		view.height !== Math.round(rect.height * dpr)
	) {
		view.width = Math.round(rect.width * dpr);
		view.height = Math.round(rect.height * dpr);
	}
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.fillStyle = "#0d0b09";
	ctx.fillRect(0, 0, rect.width, rect.height);
	if (bitmap) {
		ctx.setTransform(
			dpr * camera.scale,
			0,
			0,
			dpr * camera.scale,
			dpr * camera.tx,
			dpr * camera.ty,
		);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(bitmap, 0, 0);
		if (entities && el("ents").checked) drawEntities(ctx);
		if (sim) drawSim(ctx);
	}
}

// ------------------------------------------------------------- entity overlay

// ARE coordinates share the tilemap pixel grid (64 px tiles), so markers go
// straight onto the world space. Sizes divide out camera.scale so strokes and
// labels keep a constant screen size. Ground items have no position of their
// own (they hang off container piles), so they are not drawn.
function drawEntities(ctx) {
	const k = 1 / camera.scale; // screen-constant factor
	ctx.save();
	ctx.lineWidth = 1.5 * k;
	ctx.font = `${11 * k}px system-ui, sans-serif`;
	ctx.textBaseline = "bottom";

	const stroke = (color) => {
		ctx.strokeStyle = color;
		ctx.fillStyle = color;
	};
	const label = (text, x, y) => {
		if (text) ctx.fillText(text, x + 3 * k, y - 3 * k);
	};
	const cross = (x, y, r) => {
		ctx.beginPath();
		ctx.moveTo(x - r, y);
		ctx.lineTo(x + r, y);
		ctx.moveTo(x, y - r);
		ctx.lineTo(x, y + r);
		ctx.stroke();
	};
	const poly = (points, x0, y0, w, h) => {
		ctx.beginPath();
		if (points) {
			ctx.moveTo(points[0].x, points[0].y);
			for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
			ctx.closePath();
		} else {
			ctx.rect(x0, y0, w, h);
		}
		ctx.stroke();
	};

	for (const ip of entities.infoPoints) {
		if (ip.bogus) continue; // GemRB skips these too
		stroke(ip.destination ? "#00c8ff" : "#ffb000");
		poly(ip.polygon, ip.bbox.x, ip.bbox.y, ip.bbox.w, ip.bbox.h);
		label(ip.name || ip.destination, ip.bbox.x, ip.bbox.y);
	}
	for (const c of entities.containers) {
		stroke("#40ff80");
		poly(c.polygon, c.bbox.x, c.bbox.y, c.bbox.w, c.bbox.h);
		label(`${c.name}${c.itemCount ? ` ×${c.itemCount}` : ""}`, c.pos.x, c.pos.y);
	}
	for (const s of entities.spawns) {
		stroke("#ff4040");
		ctx.beginPath();
		ctx.arc(s.pos.x, s.pos.y, Math.max(8, s.otherWalkDistance), 0, Math.PI * 2);
		ctx.stroke();
		label(`${s.name} (${s.enabled ? "on" : "off"})`, s.pos.x, s.pos.y);
	}
	for (const e of entities.entrances) {
		stroke("#ffffff");
		cross(e.pos.x, e.pos.y, 6 * k);
		label(e.name, e.pos.x, e.pos.y);
	}
	for (const a of entities.actors) {
		stroke("#ff40ff");
		cross(a.pos.x, a.pos.y, 6 * k);
		label(a.name || a.creResRef, a.pos.x, a.pos.y);
	}
	for (const an of entities.animations) {
		stroke("#8080ff");
		ctx.beginPath();
		ctx.moveTo(an.pos.x, an.pos.y - 5 * k);
		ctx.lineTo(an.pos.x + 5 * k, an.pos.y);
		ctx.lineTo(an.pos.x, an.pos.y + 5 * k);
		ctx.lineTo(an.pos.x - 5 * k, an.pos.y);
		ctx.closePath();
		ctx.stroke();
	}
	ctx.restore();
}

// ---------------------------------------------------------------- walk sim
// The M2 demo: a headless @grb/sim world runs behind this canvas at GemRB's
// 10 Hz world-tick cadence. Clicking the floor calls Movable::WalkTo (sync
// A*), and the same DoStep/ScaleDeltas pacing the node tests pin drives the
// dot — the browser is only a renderer and an input source ("a mock records
// and never decides").

const SIM_TICK_MS = 100; // 10 Hz (GemRB GlobalTimer cadence)
const SIM_SEED = 0xc0ffee; // any fixed seed: sim must be reproducible

/** @type {{ x: number, y: number }|null} walk order given before boot finished */
let pendingWalk = null;
let simGen = 0; // invalidates in-flight async boots when the toggle flips

/**
 * @typedef {{
 *   game: Game, map: AreaMap, pc: Scriptable, booted: any,
 *   raf: number, last: number, acc: number, face: number
 * }} Sim
 */

/** @param {string} [enterVia] ARE entrance name to materialize at
 *  (travel-region transition); defaults to the click-walk spawn. */
async function startSim(enterVia) {
	stopSim();
	const gen = ++simGen;
	const sr = areaData?.searchmap;
	if (!sr) {
		el("walk").checked = false;
		return;
	}
	status("booting area scripts…");
	const grid = new Searchmap(sr);
	// KEY ids → numeric opcodes, exactly like GemRB loads TRIGGER.ids /
	// ACTION.ids at startup. OBJECT.ids feeds ParseText's GetIdsValue for
	// dialog text selectors (NearestEnemyOf(…), Player1). Missing ids fall
	// back to empty text, so the sim still runs (unbound opcodes just no-op).
	const [triggerIdsText, actionIdsText, objectIdsText] = await Promise.all([
		game.scheduler.getText("TRIGGER", TYPE_BY_EXT.ids).catch(() => ""),
		game.scheduler.getText("ACTION", TYPE_BY_EXT.ids).catch(() => ""),
		game.scheduler.getText("OBJECT", TYPE_BY_EXT.ids).catch(() => ""),
	]);
	const g = new Game({
		rng: createRng(SIM_SEED),
		scriptRegistry: buildScriptRegistry({ triggerIdsText, actionIdsText, objectIdsText }),
	});
	let booted = null;
	try {
		booted = await bootArea({
			scheduler: game.scheduler,
			game: g,
			areaResRef: areasEl.value,
			searchmap: grid,
			log: (m) => g.log.push(m),
		});
	} catch (err) {
		if (gen === simGen) {
			el("walk").checked = false;
			status(`area scripts failed: ${err.message}`, true);
		}
		return;
	}
	if (gen !== simGen) return; // toggle flipped while CREs/BCSs streamed in
	const map = booted.map;
	// The click-to-walk "PC" stays a synthetic scriptless actor on top of
	// the scripted world (sprite anims + a real party member land later).
	const pc = new Scriptable({ type: TYPE.ACTOR, scriptName: "pc" });
	pc.isPC = true;
	// Traveling in lands on the ARE entrance the previous area named
	// (GemRB's TriggerEntrance placement); unknown name → first entrance.
	const enterAt = enterVia
		? (map.entrances.find((e) => e.name === enterVia) ?? map.entrances[0])
		: null;
	pc.pos = enterAt ? { ...enterAt.pos } : spawnPixel(grid, { actors: map.actors });
	pc.oldPos = { ...pc.pos };
	if (enterAt) pc.facing = enterAt.face;
	pc.movementRate = 15; // BG2 human: StepTime 566 / (1500/15) = 11.32 px/tick
	pc.circleSize = 1;
	// Synthetic demo HP only — the real party member's stats arrive with
	// savegame/party loading. HP is generous on purpose: the AR0601 mephit
	// grove now rolls real combat damage, and the engine test host must not
	// die mid-run. AC/THAC0/attacks mirror combat.js defaults for a level-1
	// commoner, kept explicit so the numbers are visible.
	pc.hp = 200;
	pc.hpMax = 200;
	pc.ac = 10;
	pc.thac0 = 20;
	pc.numAttacks = 1;
	pc.movable = new Movable({ actor: pc, map });
	map.addActor(pc, g); // stamps the searchmap (Map::AddActor → BlockSearchMapFor)
	g.party.push(pc); // Player1/Protagonist selectors resolve through party[]
	// GemRB Map::UpdateOnMove lets only in-viewport actors run their
	// scripts (the rMode partition at Map.cpp:424); the viewer's stand-in
	// is screen containment with a 128 px margin, so actors a hair off the
	// edge keep ticking and the party never sees stutter at the boundary.
	map.runModeFor = (a) => {
		if (a.isPC) return "run"; // the player always ticks
		const sx = a.pos.x * camera.scale + camera.tx;
		const sy = a.pos.y * camera.scale + camera.ty;
		return sx > -128 && sx < view.clientWidth + 128 && sy > -128 && sy < view.clientHeight + 128
			? "run"
			: "display"; // animate, but no scripts/movement (BG2 off-screen idle)
	};
	sim = { game: g, map, pc, booted, raf: 0, last: 0, acc: 0, face: 0, paused: false };
	// Script DisplayString() messages route by their DS_* flags (the
	// displayStringCore port of GSUtils.cpp:468–521 passes them verbatim):
	// speaker lines are painted by the dialog panel (renderDialog is the
	// single source of truth there), everything else goes to the message
	// window. The browser host owns the TLK, so strrefs are resolved here
	// while the sim keeps them numeric.
	g.onDisplayString = ({ owner, strref, text, kind, flags }) => {
		if (kind === "speaker") return;
		// GemRB's message window draws the sender ("Name:" in palette16[4])
		// unless DS_NONAME (DisplayMessage.cpp) — same rule via longNameStrRef.
		let name = null;
		if ((flags & DS_NONAME) === 0 && owner?.longNameStrRef !== undefined) {
			name = tlkStr(owner.longNameStrRef); // cached or null for now
		}
		const push = (t) => t && pushMessage({ key: ++msgSeq, name, text: t });
		if (text) return push(text);
		if (strref >= 0) tlkStr(strref).then(push);
	};
	window.__grbSim = sim; // e2e hook
	window.__grbCamera = camera;
	status(
		`walk sim: ${booted.scriptedActorCount}/${booted.entities.actors.length} scripted actor(s) · click floor to walk, creature to attack`,
	);
	sim.raf = requestAnimationFrame(function frame(t) {
		if (!sim) return;
		sim.raf = requestAnimationFrame(frame);
		const dt = Math.min(500, t - (sim.last || t));
		sim.last = t;
		if (sim.paused) return; // BG2 Pause: the clock stops, so no ticks are fed
		sim.acc += dt;
		const n = Math.floor(sim.acc / SIM_TICK_MS);
		if (n <= 0) return;
		sim.acc -= n * SIM_TICK_MS;
		const bx = sim.pc.pos.x;
		const by = sim.pc.pos.y;
		sim.game.advanceTicks(n);
		const dx = sim.pc.pos.x - bx;
		const dy = sim.pc.pos.y - by;
		if (dx !== 0 || dy !== 0) sim.face = Math.atan2(dy, dx);
		// ARE travel region (are_v1 Regions type 2): the destination area's
		// ARE/WED load is host-side I/O; the sim only detects the crossing.
		const travel = sim.map.findTravelTarget(sim.pc.pos);
		if (travel) {
			void loadArea(travel.dest, travel.entrance || undefined);
			return;
		}
		followCamera(n);
		draw();
	});
	if (pendingWalk) {
		const w = pendingWalk;
		pendingWalk = null;
		orderWalk(w.sx, w.sy); // honor a click made while CREs streamed in
	}
}

function stopSim() {
	simGen++; // invalidate in-flight boots
	if (!sim) return;
	cancelAnimationFrame(sim.raf);
	closeDialog(); // the dialog panel must never outlive its sim
	window.__grbSim = null;
	sim = null;
	draw();
}

/** Spawn = first ARE actor slot (party start), else map center; both
 *  spiral-scanned to the nearest PASSABLE searchmap cell. */
function spawnPixel(sm, { actors = [] } = {}) {
	const p = entities?.actors?.[0]?.pos ?? {
		x: (sm.width * 16) / 2,
		y: (sm.height * 12) / 2,
	};
	const { cx, cy } = sm.cellFromPixels(p.x, p.y);
	// ARE actor 0 may be a creature that spawns overlapping (GemRB has
	// MoveAway; we simply spawn away), so candidates within 30px of
	// another actor are skipped.
	for (let r = 0; r < 64; r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
				if (sm.inBounds(cx + dx, cy + dy) && sm.cellFlags(cx + dx, cy + dy) & 1) {
					const x = (cx + dx) * 16 + 8;
					const y = (cy + dy) * 12 + 6;
					if (actors.some((a) => Math.hypot(a.pos.x - x, a.pos.y - y) < 30)) continue;
					return { x, y };
				}
			}
		}
	}
	return { ...p };
}

function orderWalk(sx, sy) {
	const wx = (sx - camera.tx) / camera.scale;
	const wy = (sy - camera.ty) / camera.scale;
	if (!sim) {
		// boot still streaming ARE/CRE/BCS — hold the order until the world is up
		pendingWalk = { sx, sy };
		status(`walking → (${Math.round(wx)}, ${Math.round(wy)}) · queued, booting area`);
		return;
	}
	const ok = sim.pc.movable.walkTo({ x: wx, y: wy });
	status(
		ok
			? `walking → (${Math.round(wx)}, ${Math.round(wy)}) · ticks ${sim.game.gameTime}`
			: "no walkable path there",
	);
}

function drawSim(ctx) {
	const k = 1 / camera.scale; // screen-constant factor
	const pc = sim.pc;
	const mv = pc.movable;
	ctx.save();
	if (mv.hasPath) {
		ctx.strokeStyle = "rgba(0,255,144,0.55)";
		ctx.lineWidth = 1.5 * k;
		ctx.beginPath();
		ctx.moveTo(pc.pos.x, pc.pos.y);
		for (const n of mv.path.slice(mv.pathIndex)) ctx.lineTo(n.x, n.y);
		ctx.stroke();
	}
	if (mv.destination && mv.inMove) {
		ctx.strokeStyle = "rgba(0,255,144,0.9)";
		ctx.lineWidth = 1.5 * k;
		ctx.beginPath();
		ctx.arc(mv.destination.x, mv.destination.y, 8 * k, 0, Math.PI * 2);
		ctx.stroke();
	}
	// the "PC": flat green dot + facing tail (sprite anims land later)
	ctx.fillStyle = "#39ff5a";
	ctx.beginPath();
	ctx.arc(pc.pos.x, pc.pos.y, 5, 0, Math.PI * 2);
	ctx.fill();
	ctx.lineWidth = 2 * k;
	ctx.strokeStyle = "#0c0";
	ctx.stroke();
	ctx.strokeStyle = "#39ff5a";
	ctx.beginPath();
	ctx.moveTo(pc.pos.x, pc.pos.y);
	ctx.lineTo(pc.pos.x + Math.cos(sim.face) * 12, pc.pos.y + Math.sin(sim.face) * 12);
	ctx.stroke();
	// Scripted ARE/CRE actors from bootArea: cyan dots; ones the scripts put
	// in motion get a destination ring (no sprite anims yet, but movement
	// from real BCS opcodes is visible without opening devtools).
	ctx.fillStyle = "#4dd2ff";
	for (const a of sim.map.actors) {
		if (a === pc || a.isPC) continue;
		ctx.beginPath();
		ctx.arc(a.pos.x, a.pos.y, 4, 0, Math.PI * 2);
		ctx.fill();
		if (a.movable?.inMove && a.movable.destination) {
			ctx.strokeStyle = "rgba(77,210,255,0.6)";
			ctx.lineWidth = 1 * k;
			ctx.beginPath();
			ctx.arc(a.movable.destination.x, a.movable.destination.y, 6 * k, 0, Math.PI * 2);
			ctx.stroke();
		}
	}
	// ARE exits (GemRB Map::entrances): hollow cyan diamonds. Destinations
	// need WED area-link polygons — ported once their layout is mirrored.
	ctx.strokeStyle = "#4dd2ff";
	ctx.lineWidth = 1.5 * k;
	for (const e of sim.map.entrances) {
		ctx.beginPath();
		ctx.moveTo(e.pos.x, e.pos.y - 8 * k);
		ctx.lineTo(e.pos.x + 8 * k, e.pos.y);
		ctx.lineTo(e.pos.x, e.pos.y + 8 * k);
		ctx.lineTo(e.pos.x - 8 * k, e.pos.y);
		ctx.closePath();
		ctx.stroke();
	}
	// Hovered actor: green health bar over the dot, like BG2's cursor-hover
	// HP display. GemRB picks sprites by their rectangle; the proximity
	// radius stands in until sprite anims land.
	const hv = sim.hover;
	if (hv?.hp !== undefined) {
		const frac = Math.max(0, Math.min(1, hv.hp / hv.hpMax));
		ctx.fillStyle = "rgba(0,0,0,0.65)";
		ctx.fillRect(hv.pos.x - 11, hv.pos.y - 15, 22, 3);
		ctx.fillStyle = "#39ff5a";
		ctx.fillRect(hv.pos.x - 11, hv.pos.y - 15, 22 * frac, 3);
		if (hv.longName) {
			ctx.fillStyle = "#e8e8e8";
			ctx.font = `${10 * k}px ui-sans-serif, system-ui`;
			ctx.textAlign = "center";
			ctx.fillText(hv.longName, hv.pos.x, hv.pos.y - 20);
		}
	}
	ctx.restore();
}

// BG2 shows the hovered creature's health bar; record the picked actor so
// drawSim can paint it and e2e can assert the pick. Proximity radius stands
// in for GemRB's sprite-rectangle pick until sprite anims land.
function pickActor(offsetX, offsetY) {
	const wx = (offsetX - camera.tx) / camera.scale;
	const wy = (offsetY - camera.ty) / camera.scale;
	let best = null;
	let bestD = 12 / camera.scale; // screen-constant tolerance
	for (const a of sim.map.actors) {
		if (a.hp === undefined) continue;
		const d = Math.hypot(a.pos.x - wx, a.pos.y - wy);
		if (d <= bestD) {
			best = a;
			bestD = d;
		}
	}
	return best;
}
view.addEventListener("mousemove", (e) => {
	if (!sim) return;
	const best = pickActor(e.offsetX, e.offsetY);
	sim.hover = best;
	// Note: best?.longName === undefined is ALSO true when nothing was
	// picked (best === null) — guard best itself before caching into it.
	if (best && best.longName === undefined && game?.tlk) {
		const a = best;
		a.longName = null; // cache the miss too — resolve each actor once
		if (a.longNameStrRef !== undefined) {
			game.tlk.getString(a.longNameStrRef).then((s) => {
				a.longName = s;
			});
		}
	}
});
// A stationary click on a creature is BG2's "click an enemy to fight":
// queue ACTION 105 (AttackOneRound) on the PC exactly as a script would —
// ProcessActions owns the one-action-at-a-time rule and the opcode holds
// for the round itself (Actions.cpp:5197) — so the victim's script
// (AttackedBy/See → AttackReevaluate) answers back organically.
function orderAttack(target) {
	if (!sim?.pc || target === sim.pc) return;
	sim.pc.queueActions(
		[
			{
				id: 105,
				int0: 0,
				int1: 0,
				int2: 0,
				str0: "",
				str1: "",
				object: { fields: [target.globalId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" },
			},
		],
		sim.game,
	);
	status(`attack ${target.shortName ?? `#${target.globalId}`} · space pauses`);
}

// ── Talk UI ───────────────────────────────────────────────────────────────
// "t" starts a DialogSession with the hovered creature: openDialog absorbs
// the target's CRE dialogResRef exactly like GemRB's InitDialog fallback
// (Dialog.cpp:51–60). DF_FREEZE_SCRIPTS (DialogHandler.cpp:118–124) holds the
// sim loop's ticks until the conversation ends; keys drive the dialog panel.
const dlgEl = el("dlg");
const dlgTextEl = el("dlg-text");
const dlgOptsEl = el("dlg-opts");
let dlgGen = 0; // discards a stale async render when the dialog swaps/ends

async function renderDialog() {
	const session = sim?.game.activeDialog ?? null;
	const gen = ++dlgGen;
	if (!session || session.ended) {
		dlgEl.hidden = true;
		return;
	}
	const text = await session.currentText();
	const opts = await session.options();
	if (gen !== dlgGen || sim?.game.activeDialog !== session) return; // superseded
	dlgTextEl.textContent = text ?? "(…)";
	dlgOptsEl.replaceChildren();
	// GetDialogOptions (DialogHandler.cpp:195–226): the numbered 1–9 keys
	// map to the text options; the state's top textless transition is the
	// auto option — Enter picks it, shown as a Continue/Exit bar like BG2's
	// DF_OPENCONTINUEWINDOW / DF_OPENENDWINDOW windows.
	for (const o of opts.slice(0, 9)) {
		const b = document.createElement("button");
		b.type = "button";
		b.textContent = `${o.slot + 1}. ${o.text ?? "(…)"}`;
		b.addEventListener("click", () => void chooseDialogOption(o.slot));
		dlgOptsEl.append(b);
	}
	const auto = session.autoOption();
	const bar = document.createElement("button");
	bar.type = "button";
	if (auto) {
		bar.textContent = auto.kind === "end" ? "↵ exit dialogue" : "↵ continue";
		bar.addEventListener("click", () => void chooseDialogOption(auto.slot));
	} else {
		// No textless transition: BG2's reply bar still ends in a hardcoded
		// "exit dialogue" entry, which is GemRB's DialogChoose(-1) path
		// (DialogHandler.cpp:442–445: "There were no valid dialog options!"
		// when the state had none to begin with).
		bar.textContent = "↵ exit dialogue";
		bar.addEventListener("click", () => void chooseDialogOption(-1));
	}
	dlgOptsEl.append(bar);
	dlgEl.hidden = false;
}

async function chooseDialogOption(slot) {
	const session = sim?.game.activeDialog;
	if (!session || session.ended) return;
	await session.chooseOption(slot);
	// renderDialog shows the new state, a redirect's fresh session (the
	// activeDialog was swapped inside chooseOption), or closes the panel.
	await renderDialog();
	if (journal.get().open) void refreshJournal(); // journal options record mid-talk
}

async function startTalk() {
	if (!sim?.pc) return;
	const active = sim.game.activeDialog;
	if (active && !active.ended) return;
	const target = sim.hover;
	if (!target || target === sim.pc) return status("nothing to talk to (hover a creature)");
	if (!target.dialogResRef) {
		return status(`${target.shortName ?? `#${target.globalId}`} has nothing to say`);
	}
	const session = await openDialog({ game: sim.game, speaker: sim.pc, target });
	if (!session) return status(`dialog "${target.dialogResRef}" not found`);
	status(
		`talking to ${target.shortName ?? `#${target.globalId}`} · 1-9 reply · enter cont/exit · esc ends`,
	);
	await renderDialog();
}

function closeDialog() {
	dlgGen++; // cancel in-flight renders
	if (sim?.game.activeDialog) sim.game.activeDialog.end();
	dlgEl.hidden = true;
}

// Journal window: Game.journal (the AddJournalEntry port) pushed through the
// journal store; JournalWindow (ui/overlays.jsx) lays it out in GemRB's BG2
// section split — quests (Unsolved), completed (Solved), the rest as personal
// notes (Main/User/UserBit). GemRB's window also filters by chapter and shows
// quest-group headers; entry text + day are the v1.
async function refreshJournal() {
	const g = sim?.game;
	const open = journal.get().open;
	const entries = [];
	if (g) {
		for (const e of g.journal) {
			entries.push({
				section: e.section,
				day: Math.floor(e.gameTime / 86400) + 1,
				// GemRB prints nothing on a TLK miss; the strref keeps it debuggable.
				text: (await tlkStr(e.strRef)) ?? `(${e.strRef})`,
			});
		}
	}
	journal.set({ open, entries });
}

function toggleJournal(open = !journal.get().open) {
	journal.set({ ...journal.get(), open });
	if (open) void refreshJournal();
}

// Space pauses/resumes the world — GemRB's Pause is "stop feeding ticks"
// (the scheduler freezes; actors and scripts idle in place). While a dialog
// is open the viewport hotkeys are off (GemRB routes keys to the GUIWindow).
window.addEventListener("keydown", (e) => {
	if (!sim) return;
	const active = sim.game.activeDialog;
	if (active && !active.ended) {
		e.preventDefault();
		if (e.key === "Escape") closeDialog();
		else if (e.key === "Enter") {
			// Enter confirms the trailing bar: the auto continue/end option
			// from GetDialogOptions, else the hardcoded "exit dialogue"
			// (DialogChoose(-1), DialogHandler.cpp:442–445).
			const auto = active.autoOption();
			void chooseDialogOption(auto ? auto.slot : -1);
		} else if (/^[1-9]$/.test(e.key)) void chooseDialogOption(Number(e.key) - 1);
		return;
	}
	if (e.key === "j" || e.key === "J") {
		e.preventDefault();
		toggleJournal();
		return;
	}
	if (e.key === "Escape" && journal.get().open) {
		toggleJournal(false);
		return;
	}
	if (e.code === "Space") {
		e.preventDefault(); // the page must not scroll
		sim.paused = !sim.paused;
		status(statusEl.textContent.replace(/ · PAUSED$/, "") + (sim.paused ? " · PAUSED" : ""));
		return;
	}
	if (e.key === "t" || e.key === "T") {
		e.preventDefault();
		void startTalk();
	}
});

view.addEventListener("wheel", (e) => {
	if (!bitmap) return;
	e.preventDefault();
	const factor = Math.exp(-e.deltaY * 0.0015);
	const next = Math.min(64, Math.max(0.01, camera.scale * factor));
	const { offsetX: mx, offsetY: my } = e;
	camera.tx = mx - ((mx - camera.tx) * next) / camera.scale;
	camera.ty = my - ((my - camera.ty) * next) / camera.scale;
	camera.scale = next;
	draw();
});

{
	let drag = null;
	view.addEventListener("pointerdown", (e) => {
		drag = { x: e.offsetX, y: e.offsetY, moved: 0 };
		view.classList.add("dragging");
		view.setPointerCapture(e.pointerId);
	});
	view.addEventListener("pointermove", (e) => {
		if (!drag) return;
		camera.tx += e.offsetX - drag.x;
		camera.ty += e.offsetY - drag.y;
		drag.moved += Math.abs(e.offsetX - drag.x) + Math.abs(e.offsetY - drag.y);
		drag = { ...drag, x: e.offsetX, y: e.offsetY };
		draw();
	});
	view.addEventListener("pointerup", (e) => {
		// A near-stationary release while the sim runs orders a walk or an
		// attack (BG2 left-click semantics: creature = fight, floor = move);
		// a drag was a pan. GemRB's GUIWindow swallows viewport clicks while
		// a dialog is up, so we do too.
		const talking = sim?.game.activeDialog && !sim.game.activeDialog.ended;
		if (!talking && drag && drag.moved <= 4 && (sim || el("walk").checked)) {
			const target = sim ? pickActor(e.offsetX, e.offsetY) : null;
			if (target) orderAttack(target);
			else orderWalk(e.offsetX, e.offsetY);
		}
		drag = null;
		view.classList.remove("dragging");
	});
}

el("fit").addEventListener("click", fit);
el("ents").addEventListener("change", draw);
el("walk").addEventListener("change", () => (el("walk").checked ? startSim() : stopSim()));
view.addEventListener("dblclick", fit);
window.addEventListener("resize", draw);

// Live reload for the dev server only: scripts/dev-web.js defines __GRB_DEV__
// as true; production builds define it as false and esbuild folds this away.
// esbuild's serve exposes an SSE stream at /esbuild emitting "change" events.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	new EventSource("/esbuild").addEventListener("change", () => location.reload());
}
