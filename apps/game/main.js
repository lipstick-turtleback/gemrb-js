// GemRB.js boot host (docs/engine/boot-plan.md). Mounts a real game folder, boots the
// ported engine through the platform proxies, loads the starting area, and draws it.
// Movies skipped; audio is a no-op proxy for now. Actor BAM sprites are a later render
// step — for now actors are marked at their ARE positions over the area floor.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	avatarStance,
	composeAreaView,
	PATH_MAP_FLAGS,
	parseBam,
	stanceAnimRef,
	TYPE_BY_EXT,
} from "@grb/core";
import {
	bootEngine,
	CELL_SIZE,
	FogMapData,
	FogRenderer,
	HCStrings,
	IE,
	IF,
	OPAQUE_FOG,
} from "@grb/engine";
import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import { createInputService } from "@grb/platform-web/input";
import { createTimeService } from "@grb/platform-web/time";
import { createVideoService } from "@grb/platform-web/video";
import {
	animFrame,
	bodyLayout,
	bodyPaletteFor,
	cycleForStance,
	drawActorFrame,
	listAreaRefs,
	painterOrder,
	projectileFrame,
	resolveActorBody,
	STANCE,
	STANCE_ONCE,
} from "./sprites.js";

const canvas = document.getElementById("view");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
const video = createVideoService(canvas);
const input = createInputService(canvas);
const time = createTimeService();

const setStatus = (msg) => {
	statusEl.textContent = msg;
};

/** No-op audio proxy (owner: sounds later). Keeps the seam so playback can be wired in. */
const audio = {
	playSound: () => null,
	playMusic: () => null,
	stopMusic: () => {},
	stopSound: () => {},
	setMasterVolume: () => {},
	setMuted: () => {},
};

/** Decoded standing frames cached per actor (the loop redraws them at live positions). */
let spriteCache = new WeakMap();
/** Actors with an in-flight stance re-decode (don't stack duplicate decodes). */
const spritePending = new WeakSet();
/** Every decoded ImageBitmap, so a reboot/area-change can close() them (free GPU memory). */
const liveBitmaps = new Set();
/** Drop all sprite data from the previous area/frame batch before loading a new one. */
function cleanupSprites() {
	for (const bmp of liveBitmaps) bmp.close();
	liveBitmaps.clear();
	spriteCache = new WeakMap();
	projBamCache.clear();
}

/** Projectile BAM cycles decoded once per resref (null = decode failed/missing). */
const projBamCache = new Map();
const projBamPending = new Set();
/** Decode every cycle of a projectile BAM (BAMRes1) into ImageBitmaps. */
async function projectileBam(eng, ref) {
	const bytes = await eng.scheduler.getBytes(ref, TYPE_BY_EXT.bam).catch(() => null);
	if (!bytes) {
		projBamCache.set(ref, null);
		return;
	}
	try {
		const bam = await parseBam({ name: ref, bytes }, { compression: webCompression });
		const cycles = [];
		for (const c of bam.cycles) {
			const frames = [];
			for (let i = 0; i < c.framesCount; i++) {
				const d = bam.decodeFrame(c.firstFrame + i, null); // embedded V1 palette
				const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
				const image = await createImageBitmap(new ImageData(rgba, d.w, d.h));
				liveBitmaps.add(image);
				frames.push({ image, x: d.x, y: d.y });
			}
			cycles.push(frames);
		}
		projBamCache.set(ref, { cycles, born: performance.now() });
	} catch {
		projBamCache.set(ref, null);
	}
}

/**
 * Resolve + decode an actor's stance BAM cycle (all frames); null keeps the
 * marker fallback. The draw pass advances through the cycle over time (animFrame):
 * looping stances cycle, once-plays play through and hold the last frame.
 * Re-decodes when the engine stance or orientation changes. Frame timing is the
 * interim ANIM_FRAME_MS — the faithful CharAnimations/UpdateDrawingState timing
 * is the full render-fidelity milestone.
 */
async function actorFrame(eng, actor) {
	const stance = actor.getStance?.() ?? STANCE.READY;
	const orientation = actor.Orientation ?? 0;
	const cached = spriteCache.get(actor);
	if (cached && cached.stance === stance && cached.orientation === orientation) return cached;
	let entry = null;
	const animId = actor.BaseStats?.[IE.IE_ANIMATION_ID] ?? 0;
	const body = await resolveActorBody(eng.scheduler, { animId, colors: actor.colors });
	if (body) {
		// Law path first: the avatars row's animation type picks the stance file + cycle
		// (CharAnimations GetAnimResRef); human PCs need it (99-cycle BAMs defeat the
		// structural block scan). Fall back to cycleForStance for table-less creatures.
		let bamRef = body.resRef;
		let lawCycle = null;
		if (body.row) {
			const st = avatarStance(body.row, stance);
			const ref = stanceAnimRef(body.row, st, orientation);
			if (ref) {
				bamRef = ref.resRef;
				lawCycle = ref.cycle;
			}
		}
		const bytes = await eng.scheduler.getBytes(bamRef, TYPE_BY_EXT.bam).catch(() => null);
		if (bytes) {
			try {
				const bam = await parseBam({ name: bamRef, bytes }, { compression: webCompression });
				let fb = null;
				if (lawCycle != null) {
					const c = bam.cycles[lawCycle];
					const logical = bam.logicalFrameCount ?? bam.frames.length;
					if (c && c.framesCount > 0 && c.firstFrame + c.framesCount <= logical) fb = { cycle: c };
				}
				if (!fb) {
					fb = cycleForStance(bam, stance, orientation, bodyLayout(bam.cycles.length));
				}
				if (fb) {
					const palette = await bodyPaletteFor(eng.scheduler, body.row, actor.colors);
					const frames = [];
					for (let i = 0; i < fb.cycle.framesCount; i++) {
						const d = bam.decodeFrame(fb.cycle.firstFrame + i, palette);
						// ImageData needs a Uint8ClampedArray; decodeFrame returns a Uint8Array.
						const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
						const image = await createImageBitmap(new ImageData(rgba, d.w, d.h));
						liveBitmaps.add(image);
						frames.push({ image, x: d.x, y: d.y });
					}
					if (frames.length)
						entry = { frames, once: STANCE_ONCE.has(stance), born: performance.now() };
				}
			} catch {
				/* decode/palette failure — keep the marker */
			}
		}
	}
	const result = { stance, orientation, ...(entry ?? { frames: null }) };
	spriteCache.set(actor, result);
	return result;
}

/** Pre-decode every actor's standing frame once so the per-frame viewport draw is sync. */
async function prefetchActorFrames(eng, map) {
	let drawn = 0;
	for (const actor of map.actors) {
		if ((await actorFrame(eng, actor))?.frames?.length) drawn++;
	}
	return drawn;
}

async function boot(filesystem, label) {
	setStatus(`booting ${label}…`);
	cleanupSprites(); // free the previous area's decoded frames before loading a new one
	const eng = await bootEngine({
		filesystem,
		compression: webCompression,
		config: {},
		video,
		audio,
		input,
		time,
		getMilliseconds: () => performance.now(),
	});
	// Combat feedback strings (DisplayMessage seams): prefetch the handful of TLK
	// entries the hit chain emits so the sync getString seam resolves them.
	await Promise.all(
		[
			HCStrings.AttackRoll,
			HCStrings.AttackRollLeft,
			HCStrings.Hit,
			HCStrings.Miss,
			HCStrings.CriticalHit,
			HCStrings.CriticalMiss,
			HCStrings.ConcealedMiss,
			HCStrings.Death,
			HCStrings.ActionAttack,
		].map((s) => eng.prefetchString(s).catch(() => "")),
	);
	const logEl = document.getElementById("combatlog");
	const logLines = [];
	const logLine = (text) => {
		logLines.push(text);
		if (logLines.length > 8) logLines.shift();
		logEl.style.display = "block";
		logEl.replaceChildren(
			...logLines.map((l) => Object.assign(document.createElement("div"), { textContent: l })),
		);
	};
	eng.onDisplayString = (text) => logLine(text);

	// --- Dialog panel (the interim DOM GUI for the ported DialogHandler) ---
	// Events carry strRefs; the TLK reads are async, so lines/options render as
	// their strings land. Responses write the DialogChoose variable the engine
	// pump consumes (the GUIWORLD.py role).
	const dialogEl = document.getElementById("dialog");
	const dialogLines = document.getElementById("dialog-lines");
	const dialogOptions = document.getElementById("dialog-options");
	const actorName = (a) => a?.getName?.() || a?.creResRef || (a?.InParty ? "Party" : "Someone");
	const addLine = async (ev) => {
		const text = await eng.prefetchString(ev.strRef).catch(() => "");
		const div = document.createElement("div");
		div.className = ev.reply ? "line reply" : "line";
		const b = document.createElement("b");
		b.textContent = `${actorName(ev.entity)}: `;
		div.append(b, document.createTextNode(text || `#${ev.strRef}`));
		dialogLines.append(div);
		dialogEl.scrollTop = dialogEl.scrollHeight;
	};
	const optionButton = (label, onClick) => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.textContent = label;
		btn.addEventListener("click", () => {
			dialogOptions.replaceChildren();
			onClick();
		});
		dialogOptions.append(btn);
	};
	eng.onDialogEvent = (ev) => {
		switch (ev.type) {
			case "state":
				dialogEl.style.display = "block";
				break;
			case "line":
				dialogEl.style.display = "block";
				addLine(ev);
				break;
			case "options":
				dialogOptions.replaceChildren();
				for (const opt of ev.options) {
					eng.prefetchString(opt.strRef).then((text) => {
						optionButton(text || `#${opt.strRef}`, () => eng.chooseDialogOption(opt.index));
					});
				}
				break;
			case "continue":
				dialogOptions.replaceChildren();
				optionButton("Continue…", () => eng.continueDialog());
				break;
			case "end":
				dialogOptions.replaceChildren();
				optionButton("End dialog", () => eng.closeDialogChoice());
				break;
			case "clear":
				dialogLines.replaceChildren();
				dialogOptions.replaceChildren();
				break;
			case "ended":
				dialogEl.style.display = "none";
				dialogLines.replaceChildren();
				dialogOptions.replaceChildren();
				break;
			case "feedback":
				eng.prefetchString(ev.constant).then((t) => t && logLine(t));
				break;
			default:
				break; // verbal/separator — audio skipped, no DOM projection
		}
	};

	// --- Spell bar (interim GUI for the ported cast chain) ---
	// Shows the selected caster's usable memorized spells; clicking one arms
	// target mode, clicking an actor commands the Spell action (castSpellCommand).
	const spellbarEl = document.getElementById("spellbar");
	let pendingSpell = null; // { caster, ref }
	let spellbarSig = "";
	const refreshSpellbar = () => {
		const caster = [...selected].find((a) => a.spellbook) ?? eng.game.pcs.find((a) => a.spellbook);
		const entries = [];
		if (caster) {
			for (let type = 0; type < caster.spellbook.getTypes(); type++) {
				for (let lvl = 0; lvl < caster.spellbook.getSpellLevelCount(type); lvl++) {
					for (const ms of caster.spellbook.spells[type][lvl].memorizedSpells) {
						if (ms.Flags) entries.push(ms.SpellResRef);
					}
				}
			}
		}
		const sig = `${caster?.getGlobalID() ?? 0}:${entries.join(",")}`;
		if (sig === spellbarSig) return;
		spellbarSig = sig;
		spellbarEl.replaceChildren();
		if (!caster) return;
		for (const ref of entries) {
			const spl = eng.gameData.getSpell(ref, true);
			const btn = document.createElement("button");
			btn.type = "button";
			btn.textContent = ref;
			if (spl) eng.prefetchString(spl.SpellName).then((name) => (btn.textContent = name || ref));
			btn.addEventListener("click", () => {
				pendingSpell = { caster, ref };
				for (const b of spellbarEl.children) b.classList.remove("pending");
				btn.classList.add("pending");
				setStatus(`Casting ${ref}: click a target`);
			});
			spellbarEl.append(btn);
		}
	};

	// --- Item bar (interim GUI for the ported UseItem action) ---
	// Usable potions + scrolls of the selected PC. Potions drink on self; scrolls
	// arm a target mode (click an actor to use the scroll on them).
	const itembarEl = document.getElementById("itembar");
	let itembarSig = "";
	let pendingItem = null; // { pc, ref }
	const refreshItembar = () => {
		const pc = [...selected].find((a) => a.InParty && eng.game.pcs.includes(a)) ?? eng.game.pcs[0];
		const items = [];
		if (pc?.inventory) {
			for (const slot of pc.inventory.Slots) {
				const ref = slot?.ItemResRef?.toUpperCase();
				if ((ref?.startsWith("POTN") || ref?.startsWith("SCRL")) && slot.Usages?.[0] > 0)
					items.push(ref);
			}
		}
		const sig = `${pc?.getGlobalID() ?? 0}:${items.join(",")}`;
		if (sig === itembarSig) return;
		itembarSig = sig;
		itembarEl.replaceChildren();
		for (const ref of [...new Set(items)]) {
			const isPotion = ref.startsWith("POTN");
			const btn = document.createElement("button");
			btn.type = "button";
			btn.textContent = (isPotion ? "Drink " : "Use ") + ref;
			const it = eng.gameData.getItem(ref, true);
			if (it) eng.prefetchString(it.ItemName).then((name) => (btn.textContent = name || ref));
			btn.addEventListener("click", () => {
				if (isPotion) {
					eng.useItemCommand(pc, ref); // self-use
					itembarSig = ""; // force refresh (the charge is spent)
				} else {
					pendingItem = { pc, ref };
					for (const b of itembarEl.children) b.classList.remove("pending");
					btn.classList.add("pending");
					setStatus(`Use ${ref}: click a target`);
				}
			});
			itembarEl.append(btn);
		}
	};

	const params = new URLSearchParams(location.search);
	// Starting area comes from startare.2da (Game.cpp:425 LoadTable("startare")), not a
	// hardcoded ref; ?area= overrides it for debugging. BG2 demo START_AREA is AR0602.
	const startTable = eng.cache.peekTable("STARTARE");
	const startArea = startTable?.getRow("START_AREA")?.[0] ?? "AR0602";
	const areaName = (params.get("area") || startArea).toUpperCase();
	setStatus(`loading ${areaName}…`);

	// Area floor (ARE -> WED -> TIS) + searchmap through the core pipeline.
	const area = await composeAreaView({ scheduler: eng.scheduler, name: areaName });
	eng.cache.setSearchmap(areaName, area.searchmap);
	await eng.cache.prefetchArea(areaName);
	// change=true enters the area: sets Game.currentArea/mapIndex (GemRB LoadMap).
	const map = eng.game.getMap(areaName, true);
	if (!map) throw new Error(`area ${areaName} not found`);
	map.initActors();

	// Zone loader: every ARE in the game key, selectable. Choosing one reloads with
	// ?area=<ref> (the host's existing area override) — a clean re-boot of that zone.
	// The game source survives the reload: ?game= stays in the query; a picked folder
	// is recovered from IndexedDB (see saveHandle/loadHandle below).
	const areasEl = document.getElementById("areas");
	const areaRefs = listAreaRefs(eng.key.resources.keys(), TYPE_BY_EXT.are);
	areasEl.replaceChildren(
		...areaRefs.map((ref) =>
			Object.assign(document.createElement("option"), { value: ref, textContent: ref }),
		),
	);
	areasEl.value = areaName;
	areasEl.disabled = false;
	areasEl.onchange = () => {
		const url = new URL(location.href);
		url.searchParams.set("area", areasEl.value);
		location.assign(url.toString());
	};
	// Creature display names live in the TLK (CRE long/short strrefs); prefetch
	// them so the sync getName seam resolves (combat log, dialog panel, tooltips).
	await Promise.all(
		map.actors.flatMap((a) =>
			[a.creLongStrRef, a.creShortStrRef]
				.filter((s) => typeof s === "number" && s >= 0)
				.map((s) => eng.prefetchString(s).catch(() => "")),
		),
	);

	// --- Viewport rendering (GemRB GameControl::DrawSelf -> Map::DrawMap(viewport)) ---
	// The composed floor is an offscreen source; the visible canvas IS the viewport. Each
	// frame blits only the visible source rect at the camera origin + zoom (TileMap.
	// DrawOverlays(viewport) culls to the viewport), and actors draw at Pos - viewport.
	// origin (rendering-order.md), culled to the visible region. No full-map redraw.
	const floorCanvas = document.createElement("canvas");
	floorCanvas.width = area.canvas.width;
	floorCanvas.height = area.canvas.height;
	floorCanvas
		.getContext("2d")
		.putImageData(
			new ImageData(
				new Uint8ClampedArray(
					area.canvas.data.buffer,
					area.canvas.data.byteOffset,
					area.canvas.data.length,
				),
				area.canvas.width,
				area.canvas.height,
			),
			0,
			0,
		);
	const ctx = canvas.getContext("2d");
	const stage = document.getElementById("stage");
	const sizeCanvas = () => {
		canvas.width = stage.clientWidth;
		canvas.height = stage.clientHeight;
	};
	sizeCanvas();

	// Initial character location from startare.2da (START_XPOS/START_YPOS); the camera
	// centers on it (GameControl.cpp:425 vpVector = star->Pos - viewport.origin - frame/2).
	const startX = Number.parseInt(startTable?.getRow("START_XPOS")?.[0] ?? "0", 10);
	const startY = Number.parseInt(startTable?.getRow("START_YPOS")?.[0] ?? "0", 10);
	// The STARTARE table is the *game-start* position (AR0602). Entering any other
	// zone, the party appears at that area's entrance (GemRB area transition), not
	// the global start coords — which would land off-map / in a wall elsewhere.
	const isStartArea = areaName === startArea;
	const entrancePos = !isStartArea ? map.entrances?.[0]?.pos : null;
	const startPos = isStartArea
		? { x: startX || area.canvas.width / 2, y: startY || area.canvas.height / 2 }
		: (entrancePos ?? { x: area.canvas.width / 2, y: area.canvas.height / 2 });
	const view = { x: 0, y: 0, zoom: 1 };
	// Fog-of-war overlay (FogRenderer.cpp:46–108): the engine maintains the
	// explored/visible masks (Map.updateFog each tick); the host fills the fog
	// cells — opaque black for unexplored, half-black for explored-but-not-visible.
	// Hard cell edges are interim (the BAM-smoothed borders are the drawVisibleCell/
	// drawExploredCell/drawVPBorders raster seams, still stubs).
	const fogRenderer = new (class extends FogRenderer {
		fillFog(p, numRowItems, flags) {
			ctx.fillStyle = flags === OPAQUE_FOG ? "#000000" : "rgba(0,0,0,0.55)";
			ctx.fillRect(p.x + view.x, p.y + view.y, numRowItems * CELL_SIZE, CELL_SIZE);
		}
	})();
	const clampView = () => {
		const sw = canvas.width / view.zoom;
		const sh = canvas.height / view.zoom;
		view.x =
			area.canvas.width <= sw
				? (area.canvas.width - sw) / 2
				: Math.max(0, Math.min(view.x, area.canvas.width - sw));
		view.y =
			area.canvas.height <= sh
				? (area.canvas.height - sh) / 2
				: Math.max(0, Math.min(view.y, area.canvas.height - sh));
	};
	const centerOn = (p) => {
		view.x = p.x - canvas.width / (2 * view.zoom);
		view.y = p.y - canvas.height / (2 * view.zoom);
		clampView();
	};
	centerOn(startPos);

	// Demo party: rule-derived PCs (charbase template + the ported chargen laws —
	// THAC0/saves/HP/lore/gold/APR from the real tables, class kit equipped).
	// The full char-gen GUI flow / GAM load is a later milestone.
	const party = [
		eng.createPartyMember({
			classId: 2,
			level: 7,
			animId: 0x6000,
			name: "FIGHTER",
			abilities: { str: 18, strextra: 50, dex: 14, con: 16 },
		}),
		eng.createPartyMember({
			classId: 1,
			level: 7,
			animId: 0x6001,
			name: "MAGE",
			abilities: { int: 17, dex: 15, con: 12 },
		}),
		eng.createPartyMember({
			classId: 3,
			level: 7,
			animId: 0x6003,
			name: "CLERIC",
			abilities: { wis: 17, str: 14, con: 14 },
		}),
	];
	party.forEach((pc, i) => {
		pc.setPos({ x: startPos.x + (i - 1) * 44, y: startPos.y + (i % 2) * 30 }, true);
		map.addActor(pc, true);
		eng.game.joinParty(pc); // the game.pcs roster + InParty slot (Game.cpp:1699)
	});

	// Interactive area objects (doors/containers/info-points): hover highlight + click.
	// Doors start closed and toggle on click (open/close polygon swap); the tile-art
	// open/close repaint (specs/doors.md §14) is a later render step.
	const doorOpen = new Map();
	const interactives = [];
	(area.entities.doors ?? []).forEach((d, i) => {
		doorOpen.set(i, false);
		interactives.push({ kind: "door", idx: i, d, name: d.shortName || d.longName || `Door${i}` });
	});
	for (const c of area.entities.containers ?? []) {
		const items = (area.entities.items ?? [])
			.slice(c.itemIndex, c.itemIndex + c.itemCount)
			.map((it) => ({ ...it }));
		interactives.push({ kind: "container", e: c, name: c.name || "Container", items });
	}
	for (const p of area.entities.infoPoints ?? []) {
		interactives.push({ kind: "info", e: p, name: p.name || "Info point" });
	}
	const shapeOf = (o) => {
		if (o.kind === "door") {
			const open = doorOpen.get(o.idx);
			return {
				poly: open ? o.d.openPolygon : o.d.closedPolygon,
				bbox: open ? o.d.openedBBox : o.d.closedBBox,
			};
		}
		return { poly: o.e.polygon, bbox: o.e.bbox };
	};
	const pointInPoly = (x, y, poly) => {
		let inside = false;
		for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
			const xi = poly[i].x;
			const yi = poly[i].y;
			const xj = poly[j].x;
			const yj = poly[j].y;
			if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
		}
		return inside;
	};
	const objectAt = (x, y) =>
		interactives.find((o) => {
			const { poly, bbox } = shapeOf(o);
			if (poly && poly.length >= 3) return pointInPoly(x, y, poly);
			return bbox && x >= bbox.x && x <= bbox.x + bbox.w && y >= bbox.y && y <= bbox.y + bbox.h;
		}) ?? null;
	let hoveredObj = null;

	// Door tile-art (specs/doors.md §14): the floor bakes one state; blit the door's
	// secondary cells over it iff `isOpen !== art.closed`. Pre-render each door's cells.
	const doorArtByName = new Map((area.doorArt ?? []).map((d) => [d.name, d]));
	for (const o of interactives) {
		if (o.kind !== "door") continue;
		const art = doorArtByName.get((o.d.shortName ?? "").toUpperCase());
		o.art = art;
		const cells = (art?.cells ?? []).filter((c) => c.secondary);
		if (!cells.length) continue;
		const minX = Math.min(...cells.map((c) => c.x));
		const minY = Math.min(...cells.map((c) => c.y));
		const maxX = Math.max(...cells.map((c) => c.x));
		const maxY = Math.max(...cells.map((c) => c.y));
		const cv = document.createElement("canvas");
		cv.width = (maxX - minX + 1) * 64;
		cv.height = (maxY - minY + 1) * 64;
		const cctx = cv.getContext("2d");
		for (const c of cells) {
			const rgba = new Uint8ClampedArray(
				c.secondary.buffer,
				c.secondary.byteOffset,
				c.secondary.length,
			);
			cctx.putImageData(new ImageData(rgba, 64, 64), (c.x - minX) * 64, (c.y - minY) * 64);
		}
		o.artCanvas = cv;
		o.artX = minX * 64;
		o.artY = minY * 64;
	}

	// Door searchmap collision (Door.cpp ImpedeBlocks): closed doors stamp DOOR_IMPASSABLE
	// on their impeded cells; opening clears them so the party can pathfind through.
	const NOTDOOR = ~(PATH_MAP_FLAGS.DOOR_OPAQUE | PATH_MAP_FLAGS.DOOR_IMPASSABLE);
	const repaintDoor = (o) => {
		const tp = map.tileProps;
		if (!tp) return;
		for (const pts of [o.d.closedImpeded, o.d.openImpeded]) {
			for (const p of pts ?? []) tp.paintSearchMap(p, tp.querySearchMap(p) & NOTDOOR);
		}
		const active = doorOpen.get(o.idx) ? o.d.openImpeded : o.d.closedImpeded;
		for (const p of active ?? []) {
			tp.paintSearchMap(p, (tp.querySearchMap(p) & NOTDOOR) | PATH_MAP_FLAGS.DOOR_IMPASSABLE);
		}
	};
	for (const o of interactives) if (o.kind === "door") repaintDoor(o);

	// Container loot panel (DOM chrome above the canvas): click a container to view/take items.
	const lootEl = document.getElementById("loot");
	const lootTitle = document.getElementById("loot-title");
	const lootItems = document.getElementById("loot-items");
	let lootOpen = null;
	const renderLoot = (o) => {
		lootTitle.textContent = `${o.name} (${o.items.length})`;
		lootItems.innerHTML = "";
		o.items.forEach((it, idx) => {
			const row = document.createElement("div");
			row.className = "row";
			const label = document.createElement("span");
			label.textContent = it.usages?.[0] ? `${it.resref} ×${it.usages[0]}` : it.resref;
			const btn = document.createElement("button");
			btn.type = "button";
			btn.textContent = "Take";
			btn.addEventListener("click", () => takeItem(o, idx));
			row.append(label, btn);
			lootItems.append(row);
		});
	};
	const openLoot = (o) => {
		lootOpen = o;
		renderLoot(o);
		lootEl.style.display = "block";
	};
	const takeItem = async (o, idx) => {
		if (o.kind === "pile") return takePileItem(o, idx);
		const it = o.items[idx];
		if (!it) return;
		await eng.cache.prefetchItem(it.resref);
		const item = eng.gameData.getItem(it.resref, true);
		const target = [...selected][0] ?? party[0];
		if (item && target?.inventory) {
			// inventory treats items as instances: resref + charges drive weight/stacking.
			item.ItemResRef = it.resref;
			item.Usages = it.usages ?? [0, 0, 0];
			target.inventory.addItem(item);
		}
		o.items.splice(idx, 1);
		if (lootOpen === o) renderLoot(o);
		setStatus(`${target?.scriptName ?? "party"} took ${it.resref}`);
	};
	document.getElementById("loot-close").addEventListener("click", () => {
		lootEl.style.display = "none";
		lootOpen = null;
	});
	document.getElementById("loot-takeall").addEventListener("click", async () => {
		if (lootOpen) while (lootOpen.items.length) await takeItem(lootOpen, 0);
	});

	// Ground piles (Map.GetPile): dying creatures drop loot into heap containers
	// created at runtime. Register each new pile as a clickable interactive and
	// loot it through the engine Container inventory (real CREItem instances).
	const pileSeen = new WeakSet();
	const pileItems = (c) =>
		c.inventory.Slots.map((it, slot) =>
			it ? { resref: it.ItemResRef, usages: it.Usages, slot } : null,
		).filter(Boolean);
	const registerPiles = () => {
		for (const c of map.tileMap?.getContainers?.() ?? []) {
			if (c.containerType !== 4 /* IE_CONTAINER_PILE */ || pileSeen.has(c)) continue;
			pileSeen.add(c);
			const p = c.Pos ?? { x: 0, y: 0 };
			interactives.push({
				kind: "pile",
				container: c,
				name: "Ground pile",
				e: { bbox: { x: p.x - 16, y: p.y - 16, w: 32, h: 32 } },
			});
		}
		// prune emptied heaps so they stop intercepting clicks (click-to-move)
		for (let i = interactives.length - 1; i >= 0; i--) {
			const o = interactives[i];
			if (o.kind === "pile" && o.container.inventory.getSlotCount() === 0)
				interactives.splice(i, 1);
		}
	};
	const openPile = (o) => {
		o.items = pileItems(o.container);
		openLoot(o);
	};
	const takePileItem = (o, idx) => {
		const entry = o.items[idx];
		if (!entry) return;
		const item = o.container.inventory.removeItem(entry.slot, 0); // whole stack
		const target = [...selected][0] ?? party[0];
		if (item && target?.inventory) target.inventory.addItem(item);
		o.items = pileItems(o.container);
		if (lootOpen === o) renderLoot(o);
		setStatus(`${target?.scriptName ?? "party"} took ${entry.resref}`);
	};

	const sprites = await prefetchActorFrames(eng, map);

	// Party control (demo until a real GAM/char-gen party loads): click a creature to select
	// it, shift-click to add, left-drag to box-select; selected creatures become controllable
	// "party members" (Map.updateScripts requires one) and click-floor walks the whole group.
	const selected = new Set();
	const setSelection = (actors) => {
		for (const a of selected) {
			a.InParty = false;
			a.Selected = false;
		}
		selected.clear();
		for (const a of actors) {
			a.InParty = true;
			a.Selected = true;
			selected.add(a);
		}
		refreshSpellbar();
	};
	const toggleSelection = (actor) => {
		if (selected.has(actor)) {
			selected.delete(actor);
			actor.InParty = false;
			actor.Selected = false;
		} else {
			selected.add(actor);
			actor.InParty = true;
			actor.Selected = true;
		}
		refreshSpellbar();
	};
	const actorAt = (x, y) => {
		let nearest = null;
		let best = 32 * 32;
		for (const a of map.actors) {
			const dx = a.Pos.x - x;
			const dy = a.Pos.y - y;
			const d2 = dx * dx + dy * dy;
			if (d2 < best) {
				best = d2;
				nearest = a;
			}
		}
		return nearest;
	};
	// Walk the group to the target, spread on a ring so they don't all stack on one cell.
	const moveSelected = (target) => {
		const arr = [...selected];
		arr.forEach((a, i) => {
			const angle = (i / Math.max(1, arr.length)) * Math.PI * 2;
			const r = arr.length > 1 ? 34 : 0;
			a.walkTo({
				x: Math.round(target.x + Math.cos(angle) * r),
				y: Math.round(target.y + Math.sin(angle) * r),
			});
		});
	};
	let boxDrag = null; // world-coord rect while left-dragging a selection box
	let suppressClick = false;
	setSelection(party); // start with the player party selected

	// One viewport frame: floor source-rect blit + culled actors under the camera transform.
	const drawWorld = () => {
		const now = performance.now();
		const sw = canvas.width / view.zoom;
		const sh = canvas.height / view.zoom;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		// Clear the whole viewport first so no previous-frame pixel survives (the floor
		// blit may not cover every dest pixel when zoomed out past the map edge / resized).
		ctx.fillStyle = "#101014";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(floorCanvas, view.x, view.y, sw, sh, 0, 0, canvas.width, canvas.height);
		ctx.setTransform(view.zoom, 0, 0, view.zoom, -view.x * view.zoom, -view.y * view.zoom);
		// Door tile-art: blit the alternate-state cells over the baked floor (isOpen !== closed).
		for (const o of interactives) {
			if (o.kind === "door" && o.artCanvas && doorOpen.get(o.idx) !== o.art.closed) {
				ctx.drawImage(o.artCanvas, o.artX, o.artY);
			}
		}
		// Door outlines (subtle) + hovered-object highlight (GemRB reveals these on hover).
		for (const o of interactives) {
			const hovered = o === hoveredObj;
			if (o.kind !== "door" && !hovered) continue;
			const { poly, bbox } = shapeOf(o);
			ctx.strokeStyle = hovered ? "rgba(255,208,64,0.95)" : "rgba(96,160,255,0.30)";
			ctx.lineWidth = (hovered ? 2 : 1) / view.zoom;
			ctx.beginPath();
			if (poly && poly.length >= 3) {
				ctx.moveTo(poly[0].x, poly[0].y);
				for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
				ctx.closePath();
			} else if (bbox) {
				ctx.rect(bbox.x, bbox.y, bbox.w, bbox.h);
			}
			ctx.stroke();
		}
		const inView = (p) =>
			p.x >= view.x - 64 &&
			p.x <= view.x + sw + 64 &&
			p.y >= view.y - 64 &&
			p.y <= view.y + sh + 64;
		// Ground-pile markers (interim loot icon; the real ground icons are the
		// Container.refreshGroundIcons BAM seam). Drawn under the entity pass.
		for (const o of interactives) {
			if (o.kind !== "pile") continue;
			const p = o.container.Pos;
			if (!p || !inView(p)) continue;
			if (o.container.inventory.getSlotCount() === 0) continue; // emptied heap
			ctx.fillStyle = o === hoveredObj ? "#ffd080" : "#c8a850";
			ctx.beginPath();
			ctx.moveTo(p.x, p.y - 7);
			ctx.lineTo(p.x + 6, p.y);
			ctx.lineTo(p.x, p.y + 7);
			ctx.lineTo(p.x - 6, p.y);
			ctx.closePath();
			ctx.fill();
			ctx.strokeStyle = "rgba(0,0,0,0.6)";
			ctx.lineWidth = 1 / view.zoom;
			ctx.stroke();
		}
		// Depth-sorted entity painter pass (Map.cpp:1024–1143): actors and
		// projectiles merged by feet-row Pos.y ascending (back-to-front) so nearer
		// entities occlude farther ones. Actor depth key = Pos.y (the feet row).
		const entities = painterOrder(map.actors, map.projectiles, inView, map.animations ?? []);
		for (const e of entities) {
			if (e.actor) {
				const frame = animFrame(spriteCache.get(e.actor), now);
				if (frame) {
					drawActorFrame(ctx, frame, e.actor.Pos, false);
				} else {
					ctx.fillStyle = "#ff5050";
					ctx.beginPath();
					ctx.arc(e.actor.Pos.x, e.actor.Pos.y, 6, 0, Math.PI * 2);
					ctx.fill();
				}
			} else if (e.proj) {
				const proj = e.proj;
				const frame = projectileFrame(projBamCache.get(proj.BAMRes1), proj.Orientation, now);
				if (frame) {
					drawActorFrame(ctx, frame, proj.Pos, false);
				} else {
					// interim streak until the BAM lands (or for BAM-less projectiles)
					ctx.fillStyle = "#ffe080";
					ctx.beginPath();
					ctx.arc(proj.Pos.x, proj.Pos.y, 3, 0, Math.PI * 2);
					ctx.fill();
				}
			} else if (e.anim) {
				// area animation: the BAM cycle picked by sequence, looping. Skipped
				// silently until decoded (no marker — these are ambient scenery).
				const frame = projectileFrame(projBamCache.get(e.anim.BAM), e.anim.sequence, now);
				if (frame) drawActorFrame(ctx, frame, e.anim.Pos, false);
			}
		}
		// Fog overlay covers floor + entities in fogged cells; UI (selection/HP)
		// draws after it. Skipped when the masks are absent (e.g. library mode).
		if (map.exploredBitmap && map.visibleBitmap) {
			const vp = {
				origin: { x: view.x, y: view.y },
				maximum: () => ({ x: view.x + sw, y: view.y + sh }),
			};
			const mapSize = {
				w: (map.tileProps?.size.w ?? 0) * 16,
				h: (map.tileProps?.size.h ?? 0) * 12,
			};
			fogRenderer.drawFog(
				new FogMapData(
					map.exploredBitmap,
					map.visibleBitmap,
					vp,
					mapSize,
					map.fogMapSize(),
					map.largeFog,
				),
			);
		}
		ctx.strokeStyle = "#40ff40";
		ctx.lineWidth = 2 / view.zoom;
		for (const a of selected) {
			if (!a.Pos) continue;
			ctx.beginPath();
			ctx.ellipse(a.Pos.x, a.Pos.y + 4, 20, 10, 0, 0, Math.PI * 2);
			ctx.stroke();
		}
		// Minimal HP feedback: a bar over selected or recently-hit actors (the real
		// GUI draws portrait HP; this is the interim mechanics harness).
		for (const a of map.actors) {
			if (!a.Pos || (!selected.has(a) && !a.LastDamage)) continue;
			const hp = a.getStat(IE.IE_HITPOINTS);
			const max = a.getStat(IE.IE_MAXHITPOINTS) || 1;
			const w = 30;
			ctx.fillStyle = "#20202a";
			ctx.fillRect(a.Pos.x - w / 2, a.Pos.y - 46, w, 4);
			ctx.fillStyle = a.InParty ? "#40ff40" : "#ff5050";
			ctx.fillRect(a.Pos.x - w / 2, a.Pos.y - 46, w * Math.max(0, Math.min(1, hp / max)), 4);
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		if (boxDrag) {
			ctx.strokeStyle = "#40ff40";
			ctx.lineWidth = 1;
			ctx.strokeRect(
				(boxDrag.x0 - view.x) * view.zoom,
				(boxDrag.y0 - view.y) * view.zoom,
				(boxDrag.x1 - boxDrag.x0) * view.zoom,
				(boxDrag.y1 - boxDrag.y0) * view.zoom,
			);
		}
	};
	drawWorld();

	emptyEl.style.display = "none";
	setStatus(
		`${areaName}: ${map.actors.length} actors (${sprites} sprites) · click select/floor move/hostile attack/friendly talk · shift-click/box-drag multi-select · wheel zoom / right-drag pan`,
	);
	window.__grbBoot = eng; // debug handle
	window.__grbView = view; // debug handle
	window.__grbObjects = { interactives, doorOpen, shapeOf }; // debug handle

	const toWorld = (ev) => {
		const rect = canvas.getBoundingClientRect();
		const sx = (ev.clientX - rect.left) * (canvas.width / rect.width);
		const sy = (ev.clientY - rect.top) * (canvas.height / rect.height);
		return { x: view.x + sx / view.zoom, y: view.y + sy / view.zoom };
	};

	canvas.addEventListener("click", (ev) => {
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		const { x, y } = toWorld(ev);
		// Interactive objects take priority over select/move (clicking a door opens it).
		const obj = objectAt(x, y);
		if (obj) {
			if (obj.kind === "door") {
				doorOpen.set(obj.idx, !doorOpen.get(obj.idx));
				repaintDoor(obj);
				setStatus(`${obj.name}: ${doorOpen.get(obj.idx) ? "opened" : "closed"}`);
			} else if (obj.kind === "container") {
				openLoot(obj);
			} else if (obj.kind === "pile") {
				openPile(obj);
			} else {
				setStatus(`${obj.name}${obj.e.destination ? ` → ${obj.e.destination}` : ""} — info point`);
			}
			return;
		}
		const nearest = actorAt(x, y);
		if (nearest && pendingItem) {
			// item target mode: command UseItem on the clicked actor (scrolls)
			eng.useItemCommand(pendingItem.pc, pendingItem.ref, nearest);
			pendingItem = null;
			itembarSig = "";
			refreshItembar();
			return;
		}
		if (nearest && pendingSpell) {
			// spell target mode: command the Spell action (the GUI's cast role)
			eng.castSpellCommand(pendingSpell.caster, pendingSpell.ref, nearest);
			pendingSpell = null;
			spellbarSig = ""; // force refresh (depletion changes the list)
			refreshSpellbar();
			return;
		}
		if (nearest) {
			const hostile =
				nearest.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF &&
				!(nearest.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
			const pcs = [...selected].filter((a) => a.InParty && eng.game.pcs.includes(a));
			if (hostile && pcs.length && !ev.shiftKey) {
				// Interim attack input (BG2 uses the attack button + target mode,
				// GameControl::TryToAttack): clicking a hostile commands the selected
				// PCs to attack it — NIDSpecial3 is the gemact Attack override
				// (GameControl.cpp:1803–1807), resolved through the action queue.
				for (const pc of pcs) {
					const action = eng.textCompiler?.generateActionDirect("NIDSpecial3()", nearest);
					if (action) pc.commandActor(action);
				}
				logLine(`Attack: ${nearest.getName?.() || nearest.creResRef}`);
			} else if (!hostile && !ev.shiftKey && (nearest.getDialog() || nearest.InParty)) {
				// Interim talk input (BG2 uses the talk button + target mode,
				// GameControl::TryToTalk): clicking a friendly/neutral creature or a
				// party member starts its dialog (NIDSpecial1 / PLAYER1).
				const speaker = pcs[0] ?? eng.game.pcs[0];
				if (speaker) eng.tryToTalk(speaker, nearest);
			} else if (ev.shiftKey) toggleSelection(nearest);
			else setSelection([nearest]);
		} else if (selected.size) {
			moveSelected({ x, y });
		}
	});

	// Hover: highlight the interactive under the cursor and show a pointer.
	canvas.addEventListener("mousemove", (ev) => {
		if (panning || leftDown) return;
		const { x, y } = toWorld(ev);
		const obj = objectAt(x, y);
		if (obj !== hoveredObj) {
			hoveredObj = obj;
			canvas.style.cursor = obj ? "pointer" : "default";
		}
	});

	// Wheel zoom centered on the cursor (keep the world point under the pointer fixed).
	canvas.addEventListener(
		"wheel",
		(ev) => {
			ev.preventDefault();
			const anchor = toWorld(ev);
			view.zoom = Math.max(0.25, Math.min(4, view.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
			const rect = canvas.getBoundingClientRect();
			const sx = (ev.clientX - rect.left) * (canvas.width / rect.width);
			const sy = (ev.clientY - rect.top) * (canvas.height / rect.height);
			view.x = anchor.x - sx / view.zoom;
			view.y = anchor.y - sy / view.zoom;
			clampView();
		},
		{ passive: false },
	);

	// Right-drag pan, left-drag box-select, arrow-key scroll; clamped to the map bounds.
	let panning = null;
	let leftDown = null;
	canvas.addEventListener("mousedown", (ev) => {
		if (ev.button === 2) panning = { x: ev.clientX, y: ev.clientY };
		else if (ev.button === 0) leftDown = { x: ev.clientX, y: ev.clientY };
	});
	window.addEventListener("mousemove", (ev) => {
		if (panning) {
			view.x -= (ev.clientX - panning.x) / view.zoom;
			view.y -= (ev.clientY - panning.y) / view.zoom;
			panning = { x: ev.clientX, y: ev.clientY };
			clampView();
			return;
		}
		if (leftDown) {
			const dx = ev.clientX - leftDown.x;
			const dy = ev.clientY - leftDown.y;
			if (boxDrag || dx * dx + dy * dy > 36) {
				const a = toWorld({ clientX: leftDown.x, clientY: leftDown.y });
				const b = toWorld(ev);
				boxDrag = {
					x0: Math.min(a.x, b.x),
					y0: Math.min(a.y, b.y),
					x1: Math.max(a.x, b.x),
					y1: Math.max(a.y, b.y),
				};
			}
		}
	});
	window.addEventListener("mouseup", (ev) => {
		if (ev.button === 2) panning = null;
		if (ev.button === 0) {
			if (boxDrag) {
				const inBox = map.actors.filter(
					(a) =>
						a.Pos &&
						a.Pos.x >= boxDrag.x0 &&
						a.Pos.x <= boxDrag.x1 &&
						a.Pos.y >= boxDrag.y0 &&
						a.Pos.y <= boxDrag.y1,
				);
				setSelection(inBox);
				boxDrag = null;
				suppressClick = true;
			}
			leftDown = null;
		}
	});
	canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
	window.addEventListener("keydown", (ev) => {
		const step = 80 / view.zoom;
		if (ev.key === "ArrowLeft") view.x -= step;
		else if (ev.key === "ArrowRight") view.x += step;
		else if (ev.key === "ArrowUp") view.y -= step;
		else if (ev.key === "ArrowDown") view.y += step;
		else return;
		ev.preventDefault();
		clampView();
	});
	window.addEventListener("resize", () => {
		sizeCanvas();
		clampView();
	});

	// Tick + render loop: game logic at 15 Hz (GemRB default), viewport redraw every frame.
	let last = 0;
	let acc = 0;
	const TICK_MS = 1000 / 15;
	function frame(t) {
		requestAnimationFrame(frame);
		if (!last) last = t;
		acc += t - last;
		last = t;
		while (acc >= TICK_MS) {
			acc -= TICK_MS;
			// Game.updateScripts bumps Ticks (Scriptable.update), drains pathfinder results,
			// runs map scripts + actor movement (DoStep), then syncs the pathfinder.
			eng.game.updateScripts();
			// Fallback AI for script-less creatures only: authored BCS scripts now run
			// (boot-scripts wiring); a hostile creature without any script that was
			// attacked fights back against its LastAttacker when idle.
			for (const a of map.actors) {
				if (a.InParty || a.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) continue;
				if (a.getStat(IE.IE_EA) < IE.EA_EVILCUTOFF) continue;
				if (a.Scripts.some(Boolean)) continue; // authored AI owns this creature
				if (a.CurrentAction || a.actionQueue.length) continue;
				const attacker = a.objects.LastAttacker
					? map.getActorByGlobalID(a.objects.LastAttacker)
					: null;
				if (attacker && !(attacker.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD)) {
					const action = eng.textCompiler?.generateActionDirect("NIDSpecial3()", attacker);
					if (action) a.commandActor(action);
				}
			}
		}
		// GlobalTimer (GlobalTimer.cpp:119–184): fog → effects → projectiles →
		// advanceTime, self-gated to the 15 Hz tick on the platform clock.
		eng.timer.update();
		// HandleGUIBehaviour's dialog pump (Interface.cpp:1924–1955).
		eng.updateDialogBehaviour();
		refreshSpellbar(); // signature-gated: rebuilds only when memorization changes
		refreshItembar(); // likewise for usable potions
		registerPiles(); // pick up loot heaps dropped by dying creatures
		// The render pass drives the animation state machine (Map.cpp:1051
		// UpdateDrawingState): the dying stance sequences DIE → TWITCH so
		// CheckOnDeath finalizes STATE_DEAD. Interim: driven for the dead only.
		for (const a of map.actors) {
			if (a.InternalFlags & IF.REALLYDIED) a.updateDrawingState();
		}
		// Re-decode sprites whose engine stance or orientation changed (attack poses,
		// death/corpse, turning); async — the draw keeps the last cycle until it lands.
		for (const a of map.actors) {
			const c = spriteCache.get(a);
			const st = a.getStance?.() ?? STANCE.READY;
			const ori = a.Orientation ?? 0;
			if ((!c || c.stance !== st || c.orientation !== ori) && !spritePending.has(a)) {
				spritePending.add(a);
				actorFrame(eng, a).finally(() => spritePending.delete(a));
			}
		}
		// Decode projectile + area-animation BAMs on first sight; the draw keeps the
		// interim streak (projectiles) or nothing (scenery) until the cycles land.
		for (const p of map.projectiles) {
			const ref = p.BAMRes1;
			if (ref && !projBamCache.has(ref) && !projBamPending.has(ref)) {
				projBamPending.add(ref);
				projectileBam(eng, ref).finally(() => projBamPending.delete(ref));
			}
		}
		for (const a of map.animations ?? []) {
			const ref = a.BAM;
			if (ref && !projBamCache.has(ref) && !projBamPending.has(ref)) {
				projBamPending.add(ref);
				projectileBam(eng, ref).finally(() => projBamPending.delete(ref));
			}
		}
		drawWorld();
	}
	requestAnimationFrame(frame);
}

// Persist a picked game-folder handle across reloads (the zone dropdown reloads the
// page with ?area=). File System Access handles are structured-cloneable into IDB;
// read permission is re-requested on recovery (a user gesture may be needed).
const IDB_NAME = "grb-js";
const IDB_STORE = "handles";
function openHandleDb() {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(IDB_NAME, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}
async function saveHandle(handle) {
	const db = await openHandleDb();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(IDB_STORE, "readwrite");
		tx.objectStore(IDB_STORE).put(handle, "gameDir");
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}
async function loadHandle() {
	const db = await openHandleDb();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(IDB_STORE, "readonly");
		const q = tx.objectStore(IDB_STORE).get("gameDir");
		q.onsuccess = () => resolve(q.result ?? null);
		q.onerror = () => reject(q.error);
	});
}

document.getElementById("pick").addEventListener("click", async () => {
	if (!("showDirectoryPicker" in window)) {
		setStatus("File System Access unavailable — use ?game=<url>");
		return;
	}
	try {
		const dir = await window.showDirectoryPicker({ mode: "read" });
		await saveHandle(dir).catch(() => {}); // best-effort persistence
		await boot(new WebFilesystem(dir), dir.name);
	} catch (err) {
		if (err?.name !== "AbortError") setStatus(`boot failed: ${err.message}`);
	}
});

const gameUrl = new URLSearchParams(location.search).get("game");
if (gameUrl) {
	boot(new HttpFilesystem(gameUrl), gameUrl).catch((err) =>
		setStatus(`boot failed: ${err.message}`),
	);
} else if ("indexedDB" in window) {
	// No ?game= — recover a previously picked folder so the zone dropdown's reload
	// keeps working in picked-folder mode. Permission may need a fresh user gesture.
	loadHandle()
		.then(async (handle) => {
			if (!handle) return;
			let perm = await handle.queryPermission({ mode: "read" });
			if (perm !== "granted")
				perm = await handle.requestPermission({ mode: "read" }).catch(() => "denied");
			if (perm === "granted") await boot(new WebFilesystem(handle), handle.name);
			else setStatus("picked folder needs re-opening (permission) — use Open game folder…");
		})
		.catch(() => {});
}

// Dev live-reload: scripts/server.mjs pushes an SSE "change" after each esbuild rebuild.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	const es = new EventSource("/esbuild");
	es.addEventListener("change", () => location.reload());
}
