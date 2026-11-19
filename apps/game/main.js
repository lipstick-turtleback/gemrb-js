// GemRB.js boot host (docs/engine/boot-plan.md). Mounts a real game folder, boots the
// ported engine through the platform proxies, loads the starting area, and draws it.
// Movies skipped; audio is a no-op proxy for now. Actor BAM sprites are a later render
// step — for now actors are marked at their ARE positions over the area floor.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	ADIRF,
	ASI,
	avatarStance,
	BlitFlags,
	bootEngine,
	CELL_SIZE,
	composeAreaView,
	FogDirection,
	FogMapData,
	FogRenderer,
	HCStrings,
	IE,
	IF,
	INFO_DOOR,
	LOG_LEVEL,
	MAX_ORIENT,
	mainLogger,
	OPAQUE_FOG,
	parseBam,
	ScriptableType,
	SLOT_ONLYINVENTORY,
	stanceAnimRef,
	TRAP,
	TRIGGER,
	TriggerEntry,
	TYPE_BY_EXT,
} from "@grb/engine";

// Engine log projection (docs/engine/specs/logging.md): every engine and host
// line is a LogEvent in mainLogger; `window.__grbLog` filters categories/levels
// live (saved in localStorage) and Debug tools › Log filter is the same as a form.
// ?grbLog=<level> overrides the global level for one page load.
const logControl = createLogControl(mainLogger, {
	storage: (() => {
		try {
			return window.localStorage;
		} catch {
			return null;
		}
	})(),
	urlLevel: new URLSearchParams(location.search).get("grbLog"),
});
window.__grbLog = logControl;
mountLogPanel(document.getElementById("log-filter-rows"), logControl, mainLogger);
mountDebugDrawer();

/** Debug drawer (index.html #debug-drawer): toggle button + ` key, tabs; open state and tab
 * persisted per browser. Host chrome only — every control inside keeps its own id binding. */
function mountDebugDrawer() {
	const drawer = document.getElementById("debug-drawer");
	const toggle = document.getElementById("debug-toggle");
	if (!drawer || !toggle) return;
	const KEY = "grb.ui.debugDrawer";
	let st = { open: false, tab: "world" };
	try {
		st = { ...st, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
	} catch {
		/* storage unavailable */
	}
	const apply = () => {
		drawer.hidden = !st.open;
		toggle.setAttribute("aria-expanded", String(st.open));
		toggle.classList.toggle("on", st.open);
		for (const b of drawer.querySelectorAll("[data-dtab]")) {
			const on = b.dataset.dtab === st.tab;
			b.classList.toggle("on", on);
			b.setAttribute("aria-selected", String(on));
		}
		for (const p of drawer.querySelectorAll("[data-dpane]")) p.hidden = p.dataset.dpane !== st.tab;
		try {
			localStorage.setItem(KEY, JSON.stringify(st));
		} catch {
			/* storage unavailable */
		}
	};
	const set = (patch) => {
		st = { ...st, ...patch };
		apply();
	};
	toggle.addEventListener("click", () => set({ open: !st.open }));
	document.getElementById("debug-close")?.addEventListener("click", () => set({ open: false }));
	for (const b of drawer.querySelectorAll("[data-dtab]"))
		b.addEventListener("click", () => set({ tab: b.dataset.dtab }));
	window.addEventListener("keydown", (e) => {
		if (e.code !== "Backquote" || e.ctrlKey || e.metaKey || e.altKey) return;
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

import { createAudioService } from "@grb/platform-web/audio";
import { blockCache } from "@grb/platform-web/block-cache";
import { CachedFilesystem, ImportedFilesystem } from "@grb/platform-web/cache-filesystem";

// Debug handle: page-wide original-file block cache (stats.reads vs stats.fetches).
window.__grbBlockCache = blockCache;

import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import { createInputService } from "@grb/platform-web/input";
import { createTimeService } from "@grb/platform-web/time";
import { createVideoService } from "@grb/platform-web/video";
import { renderGuiWindow } from "./gui-window.js";
import { mountLab } from "./lab.js";
import { createLogControl, mountLogPanel } from "./log-console.js";
import {
	ANI_DEFAULT_FRAMERATE,
	animFrame,
	areaAnimFrame,
	bodyLayout,
	bodyPaletteFor,
	createAnimation,
	cycleForStance,
	drawActorFrame,
	listAreaRefs,
	mirrorsBodyFacing,
	painterOrder,
	projectileFrame,
	resolveActorBody,
	STANCE,
	STANCE_ONCE,
} from "./sprites.js";
import { createGameLog } from "./ui/gamelog.js";
import { mountGameUI } from "./ui/gameui.jsx";
import { createWorldLabels, DAMAGE_DURATION, SPEECH_DURATION } from "./world-labels.js";

const canvas = document.getElementById("view");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
const video = createVideoService(canvas);
const input = createInputService(canvas);
const time = createTimeService();

const setStatus = (msg) => {
	statusEl.textContent = msg;
};

/** Real Web Audio playback (ACM/WAV) through the platform AudioService seam. The
 * AudioContext may start suspended until a user gesture; resume it on first input. */
const audio = createAudioService();
window.addEventListener(
	"pointerdown",
	() => {
		audio.resume?.();
	},
	{ once: true },
);

function polyBounds(poly) {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const p of poly) {
		x0 = Math.min(x0, p.x);
		y0 = Math.min(y0, p.y);
		x1 = Math.max(x1, p.x);
		y1 = Math.max(y1, p.y);
	}
	return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Decoded standing frames cached per actor (the loop redraws them at live positions). */
let spriteCache = new WeakMap();
/** Actors with an in-flight stance re-decode (don't stack duplicate decodes). */
const spritePending = new WeakSet();
/** Every decoded ImageBitmap, so a reboot/area-change can close() them (free GPU memory). */
const liveBitmaps = new Set();
const vvcBitmapCache = new WeakMap(); // Sprite2D -> ImageBitmap (VVC effect frames)
/** Drop all sprite data from the previous area/frame batch before loading a new one. */
function cleanupSprites() {
	for (const bmp of liveBitmaps) bmp.close();
	liveBitmaps.clear();
	spriteCache = new WeakMap();
	bodyBamCache.clear();
	bodyFramesCache.clear();
	projBamCache.clear();
	groundIconCache.clear();
	warnedResources.clear(); // re-diagnose missing resources for the new area
}

/** Parsed body BAMs by resref (shared by every actor/orientation using the file). */
const bodyBamCache = new Map();
/** Decoded cycle frames by animation+colors+file+cycle: turning, stance flips and
 * actors sharing an avatar reuse bitmaps instead of re-parsing/re-decoding. */
const bodyFramesCache = new Map();

/** Projectile BAM cycles decoded once per resref (null = decode failed/missing). */
const projBamCache = new Map();
const projBamPending = new Set();
/**
 * Ground icons for loot piles (Container::RefreshGroundIcons/Draw, Container.cpp:45–131): each item's
 * GroundIcon BAM, cycle 0 frame 0, at the pile position (BAM hotspot positions it). GemRB blanks palette
 * entry 1 (the selection outline) unless the pile is highlighted, so two variants are kept.
 * Value: undefined = not requested, null = failed/missing, {normal, lit} = ready.
 */
const groundIconCache = new Map();
function groundIcon(eng, ref) {
	const key = ref.toUpperCase();
	if (!groundIconCache.has(key)) {
		groundIconCache.set(key, undefined);
		(async () => {
			try {
				const bytes = await eng.scheduler.getBytes(key, TYPE_BY_EXT.bam).catch(() => null);
				if (!bytes) {
					warnMissing(`ground icon BAM ${key} — not in install`);
					return groundIconCache.set(key, null);
				}
				const bam = await parseBam({ name: key, bytes }, { compression: webCompression });
				const first = bam.cycles[0]?.firstFrame ?? 0;
				const variant = async (hideOutline) => {
					const pal = bam.palette?.copy?.() ?? null;
					if (pal && hideOutline) pal.colors[1].a = 0;
					const d = bam.decodeFrame(first, pal ?? bam.palette ?? null);
					const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
					const image = await createImageBitmap(new ImageData(rgba, d.w, d.h));
					liveBitmaps.add(image);
					return { image, x: d.x, y: d.y };
				};
				groundIconCache.set(key, { normal: await variant(true), lit: await variant(false) });
			} catch (err) {
				warnMissing(`ground icon BAM ${key} not decodable: ${err?.message ?? err}`);
				groundIconCache.set(key, null);
			}
		})();
	}
	return groundIconCache.get(key) ?? null;
}

/** Decode every cycle of a projectile BAM (BAMRes1) into ImageBitmaps. */
async function projectileBam(eng, ref) {
	const bytes = await eng.scheduler.getBytes(ref, TYPE_BY_EXT.bam).catch(() => null);
	if (!bytes) {
		warnMissing(`projectile BAM ${ref} — not in install`);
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
	} catch (err) {
		warnMissing(`projectile BAM ${ref} not decodable: ${err?.message ?? err}`);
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
// Dedup'd missing-resource diagnostics: silent marker fallbacks hid broken art
// (e.g. AR0604 girl/boy bodies). Warn once per unique resource so the dev console
// surfaces missing sprites/animations without per-frame spam.
// The set is cleared per area (cleanupSprites) so each area re-reports its gaps.
const warnedResources = new Set();
const warnMissing = (msg) => {
	if (warnedResources.has(msg)) return;
	warnedResources.add(msg);
	mainLogger.warning("CharAnimations", "missing resource: {}", msg);
};

async function actorFrame(eng, actor) {
	const stance = actor.getStance?.() ?? STANCE.READY;
	const orientation = actor.Orientation ?? 0;
	const cached = spriteCache.get(actor);
	if (cached && cached.stance === stance && cached.orientation === orientation) return cached;
	let entry = null;
	const animId = actor.BaseStats?.[IE.IE_ANIMATION_ID] ?? 0;
	const who = actor.creResRef || actor.scriptName || `animId 0x${animId.toString(16)}`;
	// Body colors live in the IE_COLORS stat range (Actor.cpp:7068 setColors slice),
	// not a separate field — the paperdoll palette reads these 7 gradient bytes.
	const colors = actor.BaseStats?.slice(IE.IE_COLORS, IE.IE_COLORS + 7);
	const body = await resolveActorBody(eng.scheduler, { animId, colors });
	if (!body) {
		warnMissing(`actor body BAM (${who}, animId 0x${animId.toString(16)}) — no avatar row`);
	}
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
		let bamP = bodyBamCache.get(bamRef);
		if (!bamP) {
			bamP = eng.scheduler
				.getBytes(bamRef, TYPE_BY_EXT.bam)
				.catch(() => null)
				.then((bytes) =>
					bytes ? parseBam({ name: bamRef, bytes }, { compression: webCompression }) : null,
				);
			bodyBamCache.set(bamRef, bamP);
		}
		let bam = null;
		try {
			bam = await bamP;
		} catch (err) {
			warnMissing(`BAM decode/palette ${bamRef} (${who}): ${err?.message ?? err}`);
		}
		if (!bam) warnMissing(`BAM file ${bamRef} (${who}) — not in install`);
		if (bam) {
			try {
				let fb = null;
				if (lawCycle != null) {
					const c = bam.cycles[lawCycle];
					const logical = bam.logicalFrameCount ?? bam.frames.length;
					if (c && c.framesCount > 0 && c.firstFrame + c.framesCount <= logical) fb = { cycle: c };
				}
				if (!fb) {
					fb = cycleForStance(bam, stance, orientation, bodyLayout(bam.cycles.length));
				}
				if (!fb) {
					warnMissing(`BAM ${bamRef} (${who}) — no cycle for stance ${stance}`);
				}
				if (fb) {
					const key = `${animId}|${colors?.join(",")}|${bamRef}|${fb.cycle.firstFrame}|${fb.cycle.framesCount}`;
					let decoded = bodyFramesCache.get(key);
					if (!decoded) {
						const palette = await bodyPaletteFor(eng.scheduler, body.row, colors);
						const frames = [];
						for (let i = 0; i < fb.cycle.framesCount; i++) {
							const d = bam.decodeFrame(fb.cycle.firstFrame + i, palette);
							// ImageData needs a Uint8ClampedArray; decodeFrame returns a Uint8Array.
							const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
							const image = await createImageBitmap(new ImageData(rgba, d.w, d.h));
							liveBitmaps.add(image);
							frames.push({ image, x: d.x, y: d.y });
						}
						decoded = {
							frames,
							headOffset: frames.reduce((top, frame) => Math.max(top, frame.y), 0),
						};
						if (frames.length) bodyFramesCache.set(key, decoded);
					}
					const { frames, headOffset } = decoded;
					if (frames.length)
						entry = {
							frames,
							headOffset,
							once: STANCE_ONCE.has(stance),
							born: performance.now(),
							// Faithful Animation.cpp timing (15 fps default; animfps.2da
							// absent in the demo) instead of the interim ANIM_FRAME_MS.
							anim: createAnimation({
								count: frames.length,
								fps: ANI_DEFAULT_FRAMERATE,
								once: STANCE_ONCE.has(stance),
							}),
						};
				}
			} catch (err) {
				warnMissing(`BAM decode/palette ${bamRef} (${who}): ${err?.message ?? err}`);
			}
		}
	}
	// Mirror the east half-circle from the west art (CharAnimations.cpp:1064–1067
	// Orient > 8 → MirrorAnimation(MIRRORX)); the cycle is already folded to the
	// west art by stanceAnimRef/cycleForStance, so the flip completes the facing.
	const mirrored = mirrorsBodyFacing(body?.row, orientation);
	const result = { stance, orientation, mirrored, ...(entry ?? { frames: null }) };
	spriteCache.set(actor, result);
	return result;
}

// VVC phases and ownership are updated by the engine before projecting frames.
function renderVvcQueue(ctx, queue, side = 0) {
	for (const vvc of queue ?? []) {
		if (vvc.justCreated) continue; // ScriptedAnimation.cpp:576
		// Actor::Draw splits attached VVCs by YOffset: < 0 under the sprite (shadows, ground glows),
		// ≥ 0 over it (Actor.cpp:8717–8722,8845–8849). side: -1 under, +1 over, 0 all (area cells).
		if (side < 0 && (vvc.YOffset ?? 0) >= 0) continue;
		if (side > 0 && (vvc.YOffset ?? 0) < 0) continue;
		const anim = vvc.anims?.[vvc.Phase * MAX_ORIENT + vvc.Orientation];
		const sprite = anim?.currentFrame?.();
		if (sprite?.pixels) {
			const bmp = vvcBitmapCache.get(sprite);
			if (bmp === undefined) {
				vvcBitmapCache.set(sprite, null); // pending decode
				const { w, h } = sprite.Frame;
				const rgba = new Uint8ClampedArray(
					sprite.pixels.buffer,
					sprite.pixels.byteOffset,
					sprite.pixels.length,
				);
				createImageBitmap(new ImageData(rgba, w, h))
					.then((b) => {
						vvcBitmapCache.set(sprite, b);
						liveBitmaps.add(b);
					})
					.catch((err) => warnMissing(`VVC frame bitmap failed: ${err?.message ?? err}`));
			} else if (bmp) {
				const bp = vvc.Pos;
				const px = bp.x + (vvc.XOffset || 0) - sprite.Frame.x;
				const py = bp.y + (vvc.YOffset || 0) - (vvc.ZOffset || 0) - sprite.Frame.y;
				// GemRB's ONE_MINUS_DST computes dst + src * (1 - dst)
				// (SDL20Video.cpp:48–50), the canvas screen blend for opaque world pixels.
				ctx.save();
				if (vvc.Transparency & 0x8) ctx.globalCompositeOperation = "screen";
				if (vvc.Transparency & 0x2) ctx.globalAlpha = 0.5;
				ctx.drawImage(bmp, px, py);
				ctx.restore();
			}
		}
	}
}

/** Pre-decode every actor's standing frame once so the per-frame viewport draw is sync. */
async function prefetchActorFrames(eng, map) {
	let drawn = 0;
	for (const actor of map.actors) {
		if ((await actorFrame(eng, actor))?.frames?.length) drawn++;
	}
	mainLogger.event(
		LOG_LEVEL.MESSAGE,
		"Render",
		{ area: map.getScriptName?.() ?? null, drawn, missing: map.actors.length - drawn },
		"sprites ready {}/{}",
		drawn,
		map.actors.length,
	);
	return drawn;
}

async function boot(filesystem, label) {
	setStatus(`booting ${label}…`);
	cleanupSprites(); // free the previous area's decoded frames before loading a new one
	let suspendedAt = null;
	let suspendedMs = 0;
	const gameClock = () => (suspendedAt ?? performance.now()) - suspendedMs;
	const suspendClock = () => {
		suspendedAt ??= performance.now();
	};
	const resumeClock = () => {
		if (suspendedAt !== null) suspendedMs += performance.now() - suspendedAt;
		suspendedAt = null;
	};
	const eng = await bootEngine({
		filesystem,
		compression: webCompression,
		config: {},
		video,
		audio,
		input,
		time,
		getMilliseconds: gameClock,
	});
	offerImport(label); // the browser-storage copy offer (CachedFilesystem sources only)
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
	const gameLog = createGameLog(document.getElementById("combatlog"));
	window.addEventListener("grb-toggle-log", () => gameLog.toggle());
	// Area travel (GemRB GameControl::ChangeMap + Map::MoveToNewArea). The engine
	// enters areas synchronously from the cache; the host prefetches a destination
	// (floor + searchmap + ARE) on the travel-unavailable seam, then the engine's
	// per-tick ChangeMap enters it and the host swaps its view (swapToArea below).
	const preparedViews = new Map(); // REF -> composeAreaView result
	const pendingLoads = new Map(); // REF -> in-flight prepare promise (dedup)
	const failedLoads = new Map(); // REF -> error; do not retry a failed script every tick
	async function prepareArea(ref) {
		const key = ref.toUpperCase();
		if (preparedViews.has(key)) return preparedViews.get(key);
		if (pendingLoads.has(key)) return pendingLoads.get(key);
		const task = (async () => {
			// Game::GetMap(..., change) → area->ChangeMap(IsDay()): extended-night areas load their night
			// tileset at entry. The tileset is not swapped live when dusk falls while you stay in the area.
			const view = await composeAreaView({
				scheduler: eng.scheduler,
				name: key,
				night: !eng.game.isDay(),
				compression: webCompression,
			});
			eng.cache.setSearchmap(key, view.searchmap);
			if (!(await eng.cache.prefetchArea(key))) throw new Error(`missing area ${key}`);
			preparedViews.set(key, view);
			return view;
		})();
		pendingLoads.set(key, task);
		try {
			return await task;
		} finally {
			pendingLoads.delete(key);
		}
	}
	const requestDestination = (ref) => {
		const key = ref.toUpperCase();
		if (failedLoads.has(key)) return "failed";
		if (preparedViews.has(key)) return "ready";
		if (!pendingLoads.has(key)) {
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"Map",
				{ category: "travel", area: key },
				"loading area {}",
				key,
			);
			prepareArea(key).catch((err) => {
				failedLoads.set(key, err);
				mainLogger.event(
					LOG_LEVEL.ERROR,
					"Map",
					{ category: "travel", area: key, error: String(err?.stack ?? err) },
					"area {} failed to load: {}",
					key,
					err?.message ?? err,
				);
				setStatus(`area ${key} failed: ${err?.message ?? err}`);
			});
		}
		return "pending";
	};
	eng.game.services.prepareScriptTravel = requestDestination;
	// Speaker color ladder (GemRB getSpeakerColor / RGBAColor.h EA ladder): party
	// green, hostile red, neutral amber, system grey.
	const speakerColor = (a) => {
		if (!a) return "#9aa0b4";
		if (a.InParty) return "#70e070";
		// getStat is abstract on non-Actor scriptables (InfoPoint/Trigger throw).
		const ea = a.Type === ScriptableType.ST_ACTOR ? a.getStat(IE.IE_EA) : 0;
		if (ea >= IE.EA_EVILCUTOFF) return "#ff9090";
		return "#ffd080";
	};
	const logLine = (text, actor = null, kind = "game") => {
		const name = actor?.getName?.() || actor?.creResRef || actor?.getScriptName?.() || null;
		gameLog.add({ text, name, color: speakerColor(actor), kind });
	};
	// JSON-friendly actor reference for log payloads.
	const debugActor = (actor) =>
		actor
			? {
					name: actor.getScriptName?.() || actor.creResRef || actor.getName?.() || "unknown",
					id: actor.getGlobalID?.(),
					area: actor.getCurrentArea?.()?.getScriptName?.(),
				}
			: null;
	const labels = createWorldLabels(document.getElementById("world-labels"));
	const speech = new Map();
	const damage = new Map();
	const speak = (actor, text) => {
		if (actor?.Pos && text.trim()) speech.set(actor, { text, start: performance.now() });
	};
	const actorName = (a) => a?.getName?.() || a?.creResRef || (a?.InParty ? "Party" : "Someone");

	// The engine logs every debug event itself (boot.js logDebugEvent, Actor.js COMBAT
	// lines); the host only projects them into the game log / floats here.
	eng.onDebugEvent = (event) => {
		if (event.type === "attack-roll") {
			const { attacker, target, roll, rollMod, hit, critical } = event;
			const math = `${roll} ${rollMod < 0 ? "−" : "+"} ${Math.abs(rollMod)} = ${roll + rollMod}`;
			const result = hit ? (critical ? "Critical hit" : "Hit") : "Miss";
			logLine(`${result} against ${actorName(target)} · Roll ${math}`, attacker, "combat");
		} else if (event.type === "damage") {
			const { target, hitter, damage: amount } = event;
			if (amount > 0) {
				const from = hitter && hitter !== target ? ` from ${actorName(hitter)}` : "";
				logLine(`Takes ${amount} damage${from}`, target, "combat");
				damage.set(target, { text: String(amount), start: performance.now() });
			}
		} else if (event.type === "travel-unavailable") {
			requestDestination?.(event.area);
		}
	};
	const worldInfoEl = document.getElementById("worldinfo");
	let worldInfoTimer = 0;
	const showWorldInfo = (text) => {
		worldInfoEl.textContent = text;
		worldInfoEl.style.display = "block";
		clearTimeout(worldInfoTimer);
		worldInfoTimer = setTimeout(() => {
			worldInfoEl.style.display = "none";
		}, 12000);
	};
	eng.onDisplayString = (text, actor, presentation) => {
		if (presentation?.kind === "attack-roll") return; // the structured event supplies the log row
		mainLogger.event(
			LOG_LEVEL.MESSAGE,
			"DisplayMessage",
			{ speaker: debugActor(actor), text, presentation: presentation ?? null },
			"{}: {}",
			debugActor(actor)?.name ?? "-",
			text,
		);
		// Area narration / info-trigger text is a wall of text over the world + a log
		// row, never an NPC dialog replica nor overhead speech attributed to a speaker.
		if (presentation?.area || presentation?.noName) {
			logLine(text, null, "system");
			showWorldInfo(text);
			return;
		}
		logLine(text, actor);
		if (presentation?.overhead) speak(actor, text);
	};

	// --- Dialog panel (the interim DOM GUI for the ported DialogHandler) ---
	// Events carry strRefs; the TLK reads are async, so lines/options render as
	// their strings land. Responses write the DialogChoose variable the engine
	// pump consumes (the GUIWORLD.py role).
	const dialogEl = document.getElementById("dialog");
	const dialogLines = document.getElementById("dialog-lines");
	const dialogOptions = document.getElementById("dialog-options");
	const dialogName = document.getElementById("dialog-name");
	const dialogFace = document.getElementById("dialog-face");
	let dialogToken = 0; // drops option lists that resolve after the state moved on
	const addLine = async (ev) => {
		const text = await eng.prefetchString(ev.strRef).catch(() => "");
		mainLogger.event(
			LOG_LEVEL.MESSAGE,
			"DialogHandler",
			{ speaker: debugActor(ev.entity), strRef: ev.strRef, reply: Boolean(ev.reply), text },
			"{} {}: {}",
			ev.reply ? "reply" : "line",
			debugActor(ev.entity)?.name ?? "-",
			text,
		);
		// Dialog speech also floats above the speaker's head (GemRB OverHeadText).
		speak(ev.entity, text);
		logLine(text || `#${ev.strRef}`, ev.entity, "dialog");
		// The panel keeps the running transcript of this conversation; the newest NPC
		// line is highlighted and older ones dim.
		for (const old of dialogLines.querySelectorAll(".line.current"))
			old.classList.remove("current");
		const div = document.createElement("div");
		div.className = `line current${ev.reply ? " reply" : ""}`;
		const b = document.createElement("b");
		b.textContent = actorName(ev.entity);
		b.style.color = speakerColor(ev.entity);
		const span = document.createElement("span");
		span.textContent = text || `#${ev.strRef}`;
		div.append(b, span);
		dialogLines.append(div);
		if (!ev.reply) {
			const name = actorName(ev.entity);
			dialogName.textContent = name;
			dialogName.style.color = speakerColor(ev.entity);
			dialogFace.textContent = (name || "?").slice(0, 1);
		}
		scrollDialogToBottom();
	};
	const scrollDialogToBottom = () => {
		dialogLines.scrollTop = dialogLines.scrollHeight;
	};
	// Option rows are numbered (keys 1–9) and keep the table's order.
	const setOptions = (entries) => {
		dialogOptions.replaceChildren(
			...entries.map(({ label, onClick, kind }, i) => {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = kind ?? "";
				const n = document.createElement("kbd");
				n.textContent = kind ? "↵" : String(i + 1);
				btn.append(n, document.createTextNode(label));
				btn.addEventListener("click", () => {
					const chosen = label;
					dialogOptions.replaceChildren();
					if (!kind) {
						const mine = document.createElement("div");
						mine.className = "line choice";
						mine.append(
							Object.assign(document.createElement("b"), { textContent: "You" }),
							Object.assign(document.createElement("span"), { textContent: chosen }),
						);
						for (const old of dialogLines.querySelectorAll(".line.current"))
							old.classList.remove("current");
						dialogLines.append(mine);
						scrollDialogToBottom();
					}
					onClick();
				});
				return btn;
			}),
		);
		scrollDialogToBottom();
	};
	window.addEventListener(
		"keydown",
		(ev) => {
			if (dialogEl.style.display !== "flex" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
			const btns = [...dialogOptions.querySelectorAll("button")];
			const pick =
				/^[1-9]$/.test(ev.key) && !btns[0]?.classList.contains("nav")
					? btns[Number(ev.key) - 1]
					: (ev.key === "Enter" || ev.key === " ") && btns.length === 1
						? btns[0]
						: null;
			if (!pick) return;
			ev.preventDefault();
			ev.stopPropagation();
			pick.click();
		},
		true,
	);
	eng.onDialogEvent = (ev) => {
		switch (ev.type) {
			case "state":
				dialogEl.style.display = "flex";
				break;
			case "line":
				dialogEl.style.display = "flex";
				addLine(ev);
				break;
			case "options": {
				const token = ++dialogToken;
				dialogOptions.replaceChildren();
				Promise.all(ev.options.map((opt) => eng.prefetchString(opt.strRef).catch(() => ""))).then(
					(texts) => {
						if (token !== dialogToken) return;
						setOptions(
							ev.options.map((opt, i) => ({
								label: texts[i] || `#${opt.strRef}`,
								onClick: () => {
									mainLogger.event(
										LOG_LEVEL.MESSAGE,
										"DialogHandler",
										{ index: opt.index, strRef: opt.strRef, text: texts[i] },
										"choice #{}: {}",
										opt.index,
										texts[i],
									);
									eng.chooseDialogOption(opt.index);
								},
							})),
						);
					},
				);
				break;
			}
			case "continue":
				dialogToken++;
				setOptions([{ label: "Continue…", kind: "nav", onClick: () => eng.continueDialog() }]);
				break;
			case "end":
				dialogToken++;
				setOptions([{ label: "End dialog", kind: "nav", onClick: () => eng.closeDialogChoice() }]);
				break;
			case "clear":
				dialogToken++;
				dialogOptions.replaceChildren();
				break;
			case "ended":
				dialogToken++;
				dialogEl.style.display = "none";
				dialogLines.replaceChildren();
				dialogOptions.replaceChildren();
				dialogName.textContent = "";
				dialogFace.textContent = "";
				break;
			case "feedback":
				eng.prefetchString(ev.constant).then((t) => t && logLine(t));
				break;
			default:
				break; // verbal/separator — audio skipped, no DOM projection
		}
	};

	// Spell/item arming state. The old DOM spell/item bars were replaced by the Preact
	// action bar (ui/gameui.jsx), which calls gameUI.onCast / gameUI.onUseItem below.
	let pendingSpell = null; // { caster, ref }
	let pendingItem = null; // { pc, ref }
	const refreshSpellbar = () => {}; // kept for call sites; the Preact bar polls the engine
	const refreshItembar = () => {};

	const params = new URLSearchParams(location.search);
	const debugMode = params.get("debug") === "1";
	// Game.cpp:393–431: START selects the row in STARTARE for this game mode.
	const startRow = eng.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
	const startTable = eng.cache.peekTable("STARTARE");
	const startArea = startTable?.getRow(startRow)?.[0];
	if (!startArea) throw new Error("Campaign start area is missing from START/STARTARE");
	let areaName = (debugMode ? params.get("area") || startArea : startArea).toUpperCase();
	// Debug area jumps load BALDUR.GAM too: its non-party NPCs (Aerie, Jaheira…) are
	// global script targets (Matching → game.findNPC, GameScript.cpp GetActorFromObject),
	// so skipping it broke e.g. AR0607's MoveGlobal/Polymorph("Aerie") block.
	setStatus("loading campaign and persistent characters…");
	await eng.loadCampaignTemplate();
	// Provisional protagonist (CharGen.py:20 / CharGenEnd.py:112–140).
	// Full character-generation choices remain pending; the extra party is debug-only.
	const party = [
		eng.createPartyMember({
			classId: 2,
			level: 7,
			animId: 0x6000,
			name: "FIGHTER",
			abilities: { str: 18, strextra: 50, dex: 14, con: 16 },
		}),
		...(debugMode
			? [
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
				]
			: []),
	];
	for (const pc of party) {
		eng.game.joinParty(pc);
		if (!debugMode)
			eng.game.initActorPos(pc); // Game.cpp:393–431
		else pc.AreaName = ""; // preview placement happens once the chosen area is loaded
	}
	eng.game.consolidateParty(); // Interface.cpp:864–874: roster precedes map entry
	if (!debugMode) areaName = party[0].AreaName.toUpperCase();
	setStatus(`loading ${areaName}…`);

	// Area floor (ARE -> WED -> TIS) + searchmap through the core pipeline.
	let area = await composeAreaView({
		scheduler: eng.scheduler,
		name: areaName,
		night: !eng.game.isDay(),
		compression: webCompression,
	});
	eng.cache.setSearchmap(areaName, area.searchmap);
	await eng.cache.prefetchArea(areaName);
	// change=true enters the area: sets Game.currentArea/mapIndex (GemRB LoadMap).
	let map = eng.game.getMap(areaName, true);
	if (!map) throw new Error(`area ${areaName} not found`);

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
		url.searchParams.set("debug", "1");
		url.searchParams.set("area", areasEl.value);
		location.assign(url.toString());
	};
	const debugButton = document.getElementById("debug-party");
	debugButton.disabled = false;
	debugButton.onclick = () => {
		const url = new URL(location.href);
		url.searchParams.set("debug", "1");
		url.searchParams.set("area", areaName);
		location.assign(url.toString());
	};
	const campaignButton = document.getElementById("campaign");
	campaignButton.hidden = !debugMode;
	campaignButton.onclick = () => {
		const url = new URL(location.href);
		url.searchParams.delete("debug");
		url.searchParams.delete("area");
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
	// Wall occlusion (Map.cpp wall stencils): wall polygons join the painter pass at
	// their bottom row; redrawing the baked floor clipped to the polygon covers actors
	// behind (north) while actors in front (south) draw over it.
	let wallAreaObj = null;
	let wallPolys = [];
	const drawWall = (ctx, wall, repaint = null) => {
		const b = wall.BBox;
		ctx.save();
		ctx.beginPath();
		for (let i = 0; i < wall.vertices.length; i++) {
			const p = wall.vertices[i];
			if (i === 0) ctx.moveTo(p.x, p.y);
			else ctx.lineTo(p.x, p.y);
		}
		ctx.closePath();
		ctx.clip();
		ctx.drawImage(floorCanvas, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
		repaint?.(b);
		ctx.restore();
	};
	// The baked RGBA floor can be >100 MB; once uploaded to floorCanvas the CPU copy is
	// dead weight (GemRB keeps ~5 KB paletted tiles, not a whole-area bitmap), so drop it.
	let floorOwner = null;
	const updateFloor = () => {
		if (floorOwner === area) return;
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
		floorOwner = area;
		area.canvas.data = new Uint8ClampedArray(0);
		prepareWaterAnim(area);
	};
	// Animated water: GemRB's overlay tile is a 15 fps Animation over all its frames
	// (TileOverlay.cpp:78–95). The floor is baked at frame 0, so each tick the visible water
	// cells are recomposited into floorCanvas (base, half-alpha water frame, blend mask).
	let waterAnim = null;
	let waterTick = -1;
	const rgbaBitmap = async (rgba) => {
		const bmp = await createImageBitmap(
			new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), 64, 64),
		);
		liveBitmaps.add(bmp);
		return bmp;
	};
	const prepareWaterAnim = async (view) => {
		waterAnim = null;
		const a = view.anim;
		if (!a?.cells.length) return;
		const tiles = new Map();
		for (const [idx, rgba] of a.tiles) tiles.set(idx, await rgbaBitmap(rgba));
		const water = new Map();
		for (const [z, frames] of a.water) water.set(z, await Promise.all(frames.map(rgbaBitmap)));
		if (area === view) waterAnim = { cells: a.cells, tiles, water };
	};
	const animateWater = (now) => {
		if (!waterAnim) return;
		const tick = Math.floor(now / Math.floor(1000 / ANI_DEFAULT_FRAMERATE));
		if (tick === waterTick) return;
		waterTick = tick;
		const fc = floorCanvas.getContext("2d");
		const x0 = Math.floor(view.x / 64) - 1;
		const y0 = Math.floor(view.y / 64) - 1;
		const x1 = Math.ceil((view.x + canvas.width / view.zoom) / 64) + 1;
		const y1 = Math.ceil((view.y + canvas.height / view.zoom) / 64) + 1;
		for (const c of waterAnim.cells) {
			if (c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
			const dx = c.x * 64;
			const dy = c.y * 64;
			fc.clearRect(dx, dy, 64, 64);
			if (c.base !== null) {
				const b = waterAnim.tiles.get(c.base);
				if (b) fc.drawImage(b, dx, dy);
			}
			for (const l of c.layers) {
				const frames = waterAnim.water.get(l.z);
				if (frames) {
					fc.globalAlpha = 0.5; // HALFTRANS (LAYERED_WATER_TILES)
					fc.drawImage(frames[tick % frames.length], dx, dy);
					fc.globalAlpha = 1;
				}
				const m = l.mask !== null ? waterAnim.tiles.get(l.mask) : null;
				if (m) fc.drawImage(m, dx, dy);
			}
		}
	};
	updateFloor();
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
	// Non-start zones: enter at the area entrance (Map::resolveEntrance, Map.cpp:284–
	// 330). With no named entrance it falls back to a map edge by direction rather
	// than the center, so the party never spawns mid-map (e.g. AR0603 has 0 entrances).
	// Non-start zones follow GemRB's arrival (Map::MoveToNewArea, Map.cpp:258–354, ported as
	// Map.resolveEntrance): the named entrance (offset ±32 px by facing), else a map edge from the
	// travel direction flags. The debug preview has no exit context, so it uses ADIRF_CENTER
	// ("not in the original engine", Map.h:109); every member then SetPosition(jump) onto the
	// same point and AdjustPosition spirals each to the nearest free passable cell.
	const arrival = !isStartArea
		? map.resolveEntrance(map.entrances?.[0]?.name ?? "", ADIRF.CENTER)
		: null;
	const entrancePos = arrival?.pos ?? null;
	const startPos = isStartArea
		? { x: startX || area.canvas.width / 2, y: startY || area.canvas.height / 2 }
		: entrancePos;
	const view = { x: 0, y: 0, zoom: 1 };
	// Fog-of-war overlay (FogRenderer.cpp:46–108): the engine maintains the
	// explored/visible masks (Map.updateFog each tick); the host fills the fog
	// cells — opaque black for unexplored, half-black for explored-but-not-visible.
	// Hard cell edges are interim (the BAM-smoothed borders are the drawVisibleCell/
	// drawExploredCell/drawVPBorders raster seams, still stubs).
	// Fog is drawn into an offscreen layer that is rebuilt only when the camera cell window or
	// the explored/visible bitmaps change (GemRB redraws every frame in C++; per-cell canvas
	// calls + FogPoint allocation are too costly in JS).
	const fogCanvas = document.createElement("canvas");
	let fctx = fogCanvas.getContext("2d");
	let fogKey = "";
	const fogOrigin = { x: 0, y: 0 }; // integer camera origin the cached layer was drawn for
	const hashBitmap = (bm, h) => {
		const d = bm.data();
		let hash = h;
		for (let i = 0; i < d.length; i++) hash = Math.imul(hash ^ d[i], 16777619);
		return hash >>> 0;
	};
	const fogRenderer = new (class extends FogRenderer {
		fillFog(p, numRowItems, flags) {
			const ctx = fctx;
			ctx.fillStyle = flags === OPAQUE_FOG ? "#000000" : "rgba(0,0,0,0.55)";
			ctx.fillRect(p.x + fogOrigin.x, p.y + fogOrigin.y, numRowItems * CELL_SIZE, CELL_SIZE);
		}
	})();
	// BAM-smoothed fog borders (FogRenderer.cpp DrawFogCellBAM): blit the fogowar
	// edge/corner sprite at the cell with the per-direction mirror + half-trans.
	fogRenderer.services.blitGameSprite = (spr, p, flags) => {
		if (!spr?.image) return;
		const ctx = fctx;
		ctx.save();
		ctx.globalAlpha = flags & BlitFlags.HALFTRANS ? 0.55 : 1;
		ctx.translate(p.x + fogOrigin.x + CELL_SIZE / 2, p.y + fogOrigin.y + CELL_SIZE / 2);
		ctx.scale(flags & BlitFlags.MIRRORX ? -1 : 1, flags & BlitFlags.MIRRORY ? -1 : 1);
		ctx.drawImage(spr.image, -CELL_SIZE / 2 + (spr.x ?? 0), -CELL_SIZE / 2 + (spr.y ?? 0));
		ctx.restore();
	};
	(async () => {
		const bytes = await eng.scheduler.getBytes("fogowar", TYPE_BY_EXT.bam).catch(() => null);
		if (!bytes) {
			warnMissing("fog BAM FOGOWAR — not in install, hard-cell fog fallback");
			return;
		}
		try {
			const bam = await parseBam({ name: "fogowar", bytes }, { compression: webCompression });
			const frame = async (i) => {
				const d = bam.decodeFrame(i, null);
				const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
				const image = await createImageBitmap(new ImageData(rgba, d.w, d.h));
				liveBitmaps.add(image);
				return { image, x: d.x, y: d.y };
			};
			const N = await frame(0);
			const W = await frame(1);
			const NW = await frame(2);
			const D = FogDirection;
			const s = [];
			s[D.N] = N;
			s[D.W] = W;
			s[D.NW] = NW;
			s[D.S] = N; // mirrors applied via BAM_FLAGS at blit
			s[D.E] = W;
			s[D.SW] = NW;
			s[D.NE] = NW;
			s[D.SE] = NW;
			fogRenderer.fogSprites = s;
		} catch (err) {
			warnMissing(`fog BAM FOGOWAR not decodable (hard-cell fallback): ${err?.message ?? err}`);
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

	if (debugMode) {
		party.forEach((pc, i) => {
			map.addActor(pc, true);
			// Actor::SetPosition(point, jump=true) (Actor.cpp:5139–5156): clear own searchmap
			// block, AdjustPosition to the nearest free passable cell, then MoveTo. (`setPos` is
			// the raw setter and ignores `jump` — it dropped members inside walls.)
			pc.setPosition(startPos, true);
			if (arrival?.face >= 0) pc.setOrientation?.(arrival.face, false);
		});
	}
	centerOn(party[0].Pos);

	// Interactive area objects project the engine's door and container state.
	const interactives = [];
	const rebuildInteractives = () => {
		interactives.length = 0;
		(area.entities.doors ?? []).forEach((d, i) => {
			const door = map.tileMap.getDoors()[i];
			if (door)
				interactives.push({
					kind: "door",
					idx: i,
					d,
					door,
					name: d.shortName || d.longName || `Door${i}`,
				});
		});
		for (const [i, c] of (area.entities.containers ?? []).entries()) {
			const container = map.tileMap.getContainers()[i];
			if (container)
				interactives.push({ kind: "container", e: c, container, name: c.name || "Container" });
		}
		for (const p of area.entities.infoPoints ?? []) {
			const info = map.tileMap.getInfoPoint(p.name.replace(/\s/g, ""));
			if (info) interactives.push({ kind: "info", e: p, info, name: p.name || "Info point" });
		}
	};
	rebuildInteractives();
	const shapeOf = (o) => {
		if (o.kind === "door") {
			const open = o.door.isOpen();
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
			if (o.kind === "door" && !o.door.visible()) return false;
			if (
				o.kind === "info" &&
				(o.info.Type === ScriptableType.ST_PROXIMITY ||
					o.info.Flags & (INFO_DOOR | TRAP.DEACTIVATED))
			)
				return false;
			const { poly, bbox } = shapeOf(o);
			if (poly && poly.length >= 3) return pointInPoly(x, y, poly);
			return bbox && x >= bbox.x && x <= bbox.x + bbox.w && y >= bbox.y && y <= bbox.y + bbox.h;
		}) ?? null;
	let hoveredObj = null;
	let hoveredActor = null; // GemRB TooltipText: name + HP on hover
	let showNames = true; // GemRB DisplayHeadHPNames: TAB toggles overhead names/HP (owner: on by default)
	const highlightEl = document.getElementById("highlight");

	// Door tile-art (specs/doors.md §14): the floor bakes one state; blit the door's
	// secondary cells over it iff `isOpen !== art.closed`. Pre-render each door's cells.
	const prepareDoorArt = () => {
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
	};
	prepareDoorArt();

	// Container loot window (ui/gameui.jsx LootWin): click a container to view/take items.
	// The host owns the take logic; the Preact window only projects `lootOpen`.
	let lootOpen = null;
	const renderLoot = (o) => {
		gameUI.showLoot({
			title: o.name,
			actor: lootOpen?.actor?.getName?.(-1) || lootOpen?.actor?.getScriptName?.() || "party",
			items: o.items,
			canTake: () => Boolean(lootOpen && eng.canAccessContainer(lootOpen.actor, o.container)),
			onTake: (idx) => takeItem(o, idx),
			onTakeAll: () => {
				while (lootOpen?.obj.items.length && takeItem(lootOpen.obj, 0)) {}
			},
			onClose: closeLoot,
		});
	};
	const closeLoot = () => {
		if (!lootOpen) return;
		lootOpen = null;
		gameUI.hideLoot();
		eng.closeContainer();
	};
	// The script timer pans/shakes the engine viewport; the host camera follows so
	// authored MoveViewPoint/ScreenShake cutscene camera work is visible.
	eng.onViewportMove = (origin) => {
		view.x = origin.x;
		view.y = origin.y;
		clampView();
	};
	eng.onContainerOpen = (actor, container) => {
		const obj = interactives.find((entry) => entry.container === container);
		if (!obj) return;
		obj.items = pileItems(container);
		lootOpen = { obj, actor };
		renderLoot(obj);
	};

	// Ground piles (Map.GetPile): dying creatures drop loot into heap containers
	// created at runtime. Register each new pile as a clickable interactive and
	// loot it through the engine Container inventory (real CREItem instances).
	let pileSeen = new WeakSet(interactives.filter((o) => o.container).map((o) => o.container));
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
	const takeItem = (o, idx) => {
		const target = lootOpen?.actor;
		if (lootOpen?.obj !== o || !eng.canAccessContainer(target, o.container)) return false;
		const entry = o.items[idx];
		if (!entry) return false;
		const item = o.container.inventory.removeItem(entry.slot, 0); // whole stack
		const result = item && target?.inventory?.addSlotItem(item, SLOT_ONLYINVENTORY);
		if (item && result !== ASI.SUCCESS) o.container.addItem(item);
		o.items = pileItems(o.container);
		if (lootOpen?.obj === o) renderLoot(o);
		setStatus(
			result === ASI.SUCCESS
				? `${target?.scriptName ?? "party"} took ${entry.resref}`
				: "Inventory full",
		);
		return result === ASI.SUCCESS;
	};

	const sprites = await prefetchActorFrames(eng, map);

	// Game UI (Preact, ui/gameui.jsx): left menu, party roster, inventory / character /
	// spells / barter windows over the canvas. Pure projection of engine state.
	const gameUI = mountGameUI(document.getElementById("gameui"), {
		eng,
		compression: webCompression,
	});
	gameUI.onCast = (caster, ref) => {
		if (!eng.canIssuePlayerCommand()) return;
		pendingSpell = { caster, ref };
		setStatus(`Casting ${ref}: click a target`);
	};
	gameUI.onUseItem = (pc, ref, isPotion) => {
		if (!eng.canIssuePlayerCommand()) return;
		if (isPotion) {
			eng.useItemCommand(pc, ref); // self-use
		} else {
			pendingItem = { pc, ref };
			setStatus(`Use ${ref}: click a target`);
		}
	};
	eng.onStoreOpen = (ref) => gameUI.openStore(ref); // StartStore / EF_OPENSTORE
	eng.onStoreClose = () => gameUI.closeStore();

	// Party control (demo until a real GAM/char-gen party loads): click a creature to select
	// it, shift-click to add, left-drag to box-select; selected creatures become controllable
	// Game.cpp:575–640 owns selection; InParty is the stable one-based party slot.
	const selected = eng.game.selected;
	const setSelection = (actors) => {
		eng.game.selectActor(null, false);
		for (const a of actors) if (eng.game.pcs.includes(a)) eng.game.selectActor(a, true);
		refreshSpellbar();
	};
	const toggleSelection = (actor) => {
		if (!eng.game.pcs.includes(actor)) return;
		eng.game.selectActor(actor, !selected.includes(actor));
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
	// Game-UI window overlays (CHU -> canvas via the ported GUI pipeline). Toggled with
	// 'I' (inventory), 'R' (record), 'S' (store); the engine owns the controls, this is
	// the view projection. Canvases are cached per window.
	const guiWindows = new Map(); // key -> { canvas, chu, win }
	let guiActiveKey = null;
	let guiLoading = false;
	const toggleGuiWindow = async (key, chu, win) => {
		if (guiLoading) return;
		if (guiActiveKey === key) {
			guiActiveKey = null; // toggle off
			return;
		}
		if (!guiWindows.has(key)) {
			guiLoading = true;
			try {
				const canvas = await renderGuiWindow(eng, chu, win, webCompression, {
					pc: eng.game.getFirstSelectedPC?.(true) ?? eng.game.getPC?.(0, true),
					IE,
				});
				guiWindows.set(key, { canvas });
			} catch (e) {
				mainLogger.event(
					LOG_LEVEL.WARNING,
					"Window",
					{ chu, window: win },
					"GUI window render failed: {}",
					e?.message,
				);
			}
			guiLoading = false;
		}
		guiActiveKey = guiWindows.get(key)?.canvas ? key : null;
	};
	// Creature outlines (host convenience; GemRB only colors the ground circle): friendly green,
	// hostile red, neutral dark orange. Each (bitmap, color) is rendered once into a 1px-padded
	// silhouette ring + sprite canvas and cached, so highlighting every creature costs one
	// drawImage per actor instead of a canvas filter per frame.
	const highlightCreaturesEl = document.getElementById("highlight-creatures");
	const outlineCache = new WeakMap(); // ImageBitmap -> Map(color -> frame-like)
	const outlineColor = (a) => {
		const ea = a.getStat(IE.IE_EA);
		if (a.InParty || ea <= IE.EA_GOODCUTOFF) return "#4dff4d";
		return ea >= IE.EA_EVILCUTOFF ? "#ff3030" : "#d9780a";
	};
	const outlinedFrame = (frame, color) => {
		let byColor = outlineCache.get(frame.image);
		if (!byColor) {
			byColor = new Map();
			outlineCache.set(frame.image, byColor);
		}
		const hit = byColor.get(color);
		if (hit) return { ...frame, image: hit, x: frame.x + 1, y: frame.y + 1 };
		const { width: w, height: h } = frame.image;
		const cv = document.createElement("canvas");
		cv.width = w + 2;
		cv.height = h + 2;
		const c = cv.getContext("2d");
		for (const [dx, dy] of [
			[0, 1],
			[2, 1],
			[1, 0],
			[1, 2],
		])
			c.drawImage(frame.image, dx, dy);
		c.globalCompositeOperation = "source-in";
		c.fillStyle = color;
		c.fillRect(0, 0, w + 2, h + 2);
		c.globalCompositeOperation = "source-over";
		c.drawImage(frame.image, 1, 1);
		byColor.set(color, cv);
		return { ...frame, image: cv, x: frame.x + 1, y: frame.y + 1 };
	};
	// Lightmap tint cache: ImageBitmap -> Map(quantised "r,g,b" -> tinted canvas). An area's lightmap
	// palette has only a handful of used colours, so this stays small.
	const litCache = new WeakMap();
	const litFrame = (frame, c) => {
		if (c.r >= 250 && c.g >= 250 && c.b >= 250) return frame; // white = unchanged
		const key = `${c.r >> 2},${c.g >> 2},${c.b >> 2}`;
		let byColor = litCache.get(frame.image);
		if (!byColor) {
			byColor = new Map();
			litCache.set(frame.image, byColor);
		}
		let cv = byColor.get(key);
		if (!cv) {
			const { width: w, height: h } = frame.image;
			cv = document.createElement("canvas");
			cv.width = w;
			cv.height = h;
			const g = cv.getContext("2d");
			g.drawImage(frame.image, 0, 0);
			g.globalCompositeOperation = "multiply";
			g.fillStyle = `rgb(${c.r},${c.g},${c.b})`;
			g.fillRect(0, 0, w, h);
			g.globalCompositeOperation = "destination-in"; // restore the sprite's own alpha
			g.drawImage(frame.image, 0, 0);
			byColor.set(key, cv);
		}
		return { ...frame, image: cv };
	};
	// Actor::Draw gates (Actor.cpp:8670–8708): not IF_VISIBLE or IE_AVATARREMOVAL ⇒ not drawn at all;
	// otherwise alpha = 255 − IE_TRANSLUCENT, with invisible enemies fully hidden (trans 255) and
	// the BLUR state forcing 160. Returns 0..1 (0 = skip). Cutscene helpers like AR0602's
	// "m05pcspy" (invisible, translucent 184) are meant to be near-invisible.
	const actorAlpha = (a) => {
		if (!(a.InternalFlags & IF.VISIBLE) || a.getStat(IE.IE_AVATARREMOVAL)) return 0;
		let trans = Math.min(a.getStat(IE.IE_TRANSLUCENT), 255);
		const st = a.getStat(IE.IE_STATE_ID);
		if (a.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF && st & IE.STATE_INVISIBLE) trans = 255;
		else if (st & IE.STATE_BLUR) trans = 160;
		return (255 - trans) / 255;
	};
	// Per-stage frame timings (EMA, ms), shown in the fps overlay: update / floor+clear / entities /
	// fog+tint+fade / labels. `?perf=gpu` also forces a GPU sync so the draw number includes raster time.
	const pt = { upd: 0, floor: 0, ent: 0, post: 0, lbl: 0, gpu: 0 };
	const ema = (k, v) => {
		pt[k] += (Math.min(v, 50) - pt[k]) * 0.1; // clamp startup/GC stalls so one outlier doesn't linger
	};
	const drawWorld = () => {
		const _t0 = performance.now();
		// GemRB advances visuals before drawing, including offscreen actors (Map.cpp:1050–1051).
		for (const actor of map.actors) {
			if (actor.InternalFlags & IF.REALLYDIED) actor.updateDrawingState();
			else actor.updateVvcCells();
		}
		map.updateVVCells();
		const now = performance.now();
		const sw = canvas.width / view.zoom;
		const sh = canvas.height / view.zoom;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		// Clear the whole viewport first so no previous-frame pixel survives (the floor
		// blit may not cover every dest pixel when zoomed out past the map edge / resized).
		ctx.fillStyle = "#101014";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.imageSmoothingEnabled = false;
		animateWater(now);
		ctx.drawImage(floorCanvas, view.x, view.y, sw, sh, 0, 0, canvas.width, canvas.height);
		const _t1 = performance.now();
		ctx.setTransform(view.zoom, 0, 0, view.zoom, -view.x * view.zoom, -view.y * view.zoom);
		// Door tile-art: blit the alternate-state cells over the baked floor (isOpen !== closed).
		for (const o of interactives) {
			if (o.kind === "door" && o.artCanvas && Boolean(o.door.isOpen()) !== Boolean(o.art.closed)) {
				ctx.drawImage(o.artCanvas, o.artX, o.artY);
			}
		}
		// Interactive outlines: doors always (subtle); the "Highlight objects"
		// checkbox (default on) reveals every container/info-point/pile too; the
		// hovered object is emphasized (GemRB reveals these on hover).
		const highlightAll = highlightEl?.checked;
		// One Path2D per style and a single stroke() each (was one beginPath+stroke per object —
		// ~100 strokes a frame); objects outside the view are skipped.
		const outlineNormal = new Path2D();
		const outlineHover = new Path2D();
		let anyNormal = false;
		let anyHover = false;
		for (const o of interactives) {
			const hovered = o === hoveredObj;
			if (o.kind !== "door" && !hovered && !highlightAll) continue;
			const { poly, bbox } = shapeOf(o);
			const r = bbox ?? (poly && poly.length ? polyBounds(poly) : null);
			if (r && (r.x > view.x + sw || r.x + r.w < view.x || r.y > view.y + sh || r.y + r.h < view.y))
				continue;
			const path = hovered ? outlineHover : outlineNormal;
			if (hovered) anyHover = true;
			else anyNormal = true;
			if (poly && poly.length >= 3) {
				path.moveTo(poly[0].x, poly[0].y);
				for (let i = 1; i < poly.length; i++) path.lineTo(poly[i].x, poly[i].y);
				path.closePath();
			} else if (bbox) {
				path.rect(bbox.x, bbox.y, bbox.w, bbox.h);
			}
		}
		if (anyNormal) {
			ctx.strokeStyle = "rgba(96,160,255,0.30)";
			ctx.lineWidth = 1 / view.zoom;
			ctx.stroke(outlineNormal);
		}
		if (anyHover) {
			ctx.strokeStyle = "rgba(255,208,64,0.95)";
			ctx.lineWidth = 2 / view.zoom;
			ctx.stroke(outlineHover);
		}
		const inView = (p) =>
			p.x >= view.x - 64 &&
			p.x <= view.x + sw + 64 &&
			p.y >= view.y - 64 &&
			p.y <= view.y + sh + 64;
		// Ground-pile markers (interim loot icon; the real ground icons are the
		// Container.refreshGroundIcons BAM seam). SelectObject (Map.cpp:86–140) returns PILE as soon as
		// the next candidate actor is not dead, so ALL piles draw after the display-queue (dead)
		// actors and before every living actor / animation / projectile.
		const drawPiles = () => {
			for (const o of interactives) {
				if (o.kind !== "pile") continue;
				const p = o.container.Pos;
				if (!p || !inView(p)) continue;
				const inv = o.container.inventory;
				const count = inv.getSlotCount();
				if (count === 0) continue; // emptied heap
				// up to MAX_GROUND_ICON_DRAWN (3) icons, highest slot first like RefreshGroundIcons
				let drew = false;
				for (let i = Math.min(count, 3); i--; ) {
					const ref = inv.getSlotItem(i)?.ItemResRef;
					const itm = ref ? eng.gameData.getItem(ref.toUpperCase(), true) : null;
					const icon = itm?.GroundIcon ? groundIcon(eng, itm.GroundIcon) : null;
					if (!icon) continue;
					const f = o === hoveredObj ? icon.lit : icon.normal;
					ctx.drawImage(f.image, p.x - f.x, p.y - f.y);
					drew = true;
				}
				if (drew) continue;
				// fallback marker while the icons decode (or for items without a ground icon)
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
		};
		// Depth-sorted entity painter pass (Map.cpp:1024–1143): actors and
		// projectiles merged by feet-row Pos.y ascending (back-to-front) so nearer
		// entities occlude farther ones. Actor depth key = Pos.y (the feet row).
		if (wallAreaObj !== area) {
			wallAreaObj = area;
			// One decode per area (GemRB: WEDImporter::GetWallGroups at load): the engine map owns the
			// polygons; the host only reads them for the painter pass.
			map.setWallGeometry(area.wed);
			wallPolys = map.wallPolygons.filter(Boolean);
		}
		// Only queued actors are drawn (Map::GenerateQueues/SetPriority, Map.cpp:2402–2455): the
		// Display queue (dead/twitching) and the RunScripts queue (scheduled & active). Priority::Ignore
		// — out-of-schedule or dormant actors — is never drawn. Fall back to every actor before the
		// first tick has generated the queues.
		const displaySet = new Set(map.displayQueue);
		const queued =
			map.displayQueue.length || map.runQueue.length
				? [...map.displayQueue, ...map.runQueue]
				: map.actors;
		const sorted = painterOrder(queued, map.projectiles, inView, map.animations ?? [], wallPolys);
		// GetNextActor walks the Display queue first and SelectObject gives its actors key 0
		// (`if (q) actorh = 0`), so they paint before everything else; then the piles; then the
		// remaining objects by depth.
		const entities = [
			...sorted.filter((e) => e.actor && displaySet.has(e.actor)),
			{ piles: true },
			...sorted.filter((e) => !(e.actor && displaySet.has(e.actor))),
		];
		// A wall redraw (clip + floor blit) only matters where a sprite that is ALREADY painted
		// overlaps it (walls sort after the actors they must cover; a wall painted before an actor is
		// pure waste, the floor already shows it). Track the real painted rects and only redraw walls
		// that hit one — profiled: ~148 clip()+drawImage per frame before, the dominant GPU cost.
		const paintedRects = [];
		const noteRect = (frame, pos, mirrored) => {
			const w = frame.image.width;
			const h = frame.image.height;
			const half = mirrored ? Math.max(frame.x, w - frame.x) : 0;
			paintedRects.push(
				mirrored
					? { x: pos.x - half, y: pos.y - frame.y, w: half * 2, h }
					: { x: pos.x - frame.x, y: pos.y - frame.y, w, h },
			);
		};
		// GemRB STENCIL_ALPHA (Map.cpp:1366–1371): a selected/hovered actor behind a wall shows
		// through it at 50%. Approximation of the dither: redraw those sprites half-transparent
		// after the wall pass that covered them.
		const seeThrough = [];
		// Area animations are STENCIL_GREEN in GemRB (Map.cpp:1394–1420): only WF_COVERANIMS (8)
		// walls cover them. Our wall pass re-blits the floor over everything drawn earlier, so
		// walls repaint the overlapping animations back on top inside their clip. Product call
		// (owner, 2026-11-18): animated map parts always draw OVER the static art, so the
		// WF_COVERANIMS exception is deliberately NOT honoured.
		const drawnAnims = [];
		const paintAnim = (frame, pos) => {
			ctx.globalAlpha = frame.alpha ?? 1;
			if (frame.blend) {
				ctx.save();
				ctx.globalCompositeOperation = "screen"; // ONE_MINUS_DST (AreaAnimation.cpp Draw; SDL20Video.cpp:48–50)
				drawActorFrame(ctx, frame, pos, frame.mirrored);
				ctx.restore();
			} else {
				drawActorFrame(ctx, frame, pos, frame.mirrored);
			}
			ctx.globalAlpha = 1;
		};
		for (const e of entities) {
			if (e.piles) {
				drawPiles();
				continue;
			}
			if (e.wall) {
				const b = e.wall.BBox;
				for (const st of seeThrough) {
					if (
						!st.covered &&
						st.pos.x + 40 >= b.x &&
						st.pos.x - 40 <= b.x + b.w &&
						st.pos.y >= b.y &&
						st.pos.y - 100 <= b.y + b.h
					)
						st.covered = true;
				}
				if (
					paintedRects.some(
						(r) => r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y,
					)
				)
					drawWall(
						ctx,
						e.wall,
						!drawnAnims.length
							? null
							: (wb) => {
									for (const a of drawnAnims)
										if (
											a.x < wb.x + wb.w &&
											a.x + a.w > wb.x &&
											a.y < wb.y + wb.h &&
											a.y + a.h > wb.y
										)
											paintAnim(a.frame, a.pos);
								},
					);
				continue;
			}
			if (e.actor) {
				// Map.cpp:1048–1056 — an actor is drawn only when explored AND visible, except birds
				// (DNJ_BIRD bit test) and the dead (IF_REALLYDIED); fog alone must not be the hider
				// (explored-but-unseen fog is half-transparent, so enemies would show through).
				// Party members are exempt here (they carry their own vision circle).
				if (
					map.visibleBitmap &&
					!params.get("nofog") &&
					!e.actor.InParty &&
					!map.isVisible(e.actor.Pos) &&
					!(e.actor.getStat(IE.IE_DONOTJUMP) & 3) /* DNJ_BIRD */ &&
					!(e.actor.InternalFlags & IF.REALLYDIED)
				)
					continue;
				const alpha = actorAlpha(e.actor);
				if (alpha <= 0) continue;
				renderVvcQueue(ctx, e.actor.vfxQueue, -1); // under-sprite effects come first
				// Selection circle sits UNDER the sprite (Actor::Draw, Actor.cpp:8726–8742),
				// inside the actor's depth slot.
				if (selected.includes(e.actor)) {
					ctx.strokeStyle = "#40ff40";
					ctx.lineWidth = 2 / view.zoom;
					ctx.beginPath();
					ctx.ellipse(e.actor.Pos.x, e.actor.Pos.y + 4, 20, 10, 0, 0, Math.PI * 2);
					ctx.stroke();
				}
				const sprite = spriteCache.get(e.actor);
				const frame = animFrame(sprite, now);
				if (frame) {
					const alive = !(e.actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
					// Lightmap tint (Map.cpp:1062–1065 GetLighting → Actor::Draw COLOR_MOD): an area's
					// lightmap darkens/colors actors by where they stand.
					const light = map.getLighting(e.actor.Pos);
					const lit = light ? litFrame(frame, light) : frame;
					const outline =
						alive && (e.actor === hoveredActor || highlightCreaturesEl?.checked)
							? outlineColor(e.actor)
							: null;
					const o = outline ? outlinedFrame(lit, outline) : null;
					if (alpha < 1) ctx.globalAlpha = alpha;
					drawActorFrame(ctx, o ?? lit, e.actor.Pos, sprite?.mirrored ?? false);
					noteRect(o ?? lit, e.actor.Pos, sprite?.mirrored ?? false);
					ctx.globalAlpha = 1;
					if (selected.includes(e.actor) || e.actor === hoveredActor)
						seeThrough.push({
							frame: lit,
							pos: e.actor.Pos,
							mirrored: sprite?.mirrored ?? false,
							covered: false,
						});
				} else {
					ctx.fillStyle = "#ff5050";
					ctx.beginPath();
					ctx.arc(e.actor.Pos.x, e.actor.Pos.y, 6, 0, Math.PI * 2);
					ctx.fill();
				}
				renderVvcQueue(ctx, e.actor.vfxQueue, 1);
			} else if (e.proj) {
				const proj = e.proj;
				const frame = projectileFrame(projBamCache.get(proj.BAMRes1), proj.Orientation, now);
				if (frame) {
					drawActorFrame(ctx, frame, proj.Pos, frame.mirrored ?? false);
					noteRect(frame, proj.Pos, frame.mirrored ?? false);
				} else {
					// interim streak until the BAM lands (or for BAM-less projectiles)
					ctx.fillStyle = "#ffe080";
					ctx.beginPath();
					ctx.arc(proj.Pos.x, proj.Pos.y, 3, 0, Math.PI * 2);
					ctx.fill();
				}
				// explosion spread/fragment children (Projectile::DrawChildren)
				for (const c of proj.children ?? []) {
					const cf = projectileFrame(projBamCache.get(c.BAMRes1), c.Orientation, now);
					if (cf) drawActorFrame(ctx, cf, c.Pos, cf.mirrored ?? false);
				}
			} else if (e.anim) {
				// area animation: sequence cycle + InitAnimation flags (Active/Mirror/
				// BlendBlack/RandStart start frame). Skipped silently until decoded.
				const frame = e.anim.schedule?.(eng.game.GameTime)
					? areaAnimFrame(projBamCache.get(e.anim.BAM), e.anim, now)
					: null; // appearance-hour schedule (AreaAnimation.cpp:116–123)
				if (frame) {
					const pos = e.anim.Pos;
					paintAnim(frame, pos);
					drawnAnims.push({
						frame,
						pos,
						x: pos.x - frame.x,
						y: pos.y - frame.y,
						w: frame.image.width,
						h: frame.image.height,
					});
				}
			}
		}
		for (const st of seeThrough) {
			if (!st.covered) continue;
			ctx.globalAlpha = 0.5;
			drawActorFrame(ctx, st.frame, st.pos, st.mirrored);
		}
		ctx.globalAlpha = 1;
		// Area-level VVC cells (non-sticky fx_play_visual_effect, Map.AddVVCell).
		renderVvcQueue(ctx, map.vvcCells);
		const _t3 = performance.now();
		// Day/night global tint (Game.cpp:2197–2239 GetGlobalTint/ApplyGlobalTint):
		// multiply the lit scene by the tint color before the fog overlay. Indoor
		// areas return null (no tint); outdoor night/dusk areas darken.
		const gtint = eng.game.getGlobalTint?.();
		if (gtint) {
			ctx.save();
			ctx.globalCompositeOperation = "multiply";
			ctx.fillStyle = `rgb(${gtint.r},${gtint.g},${gtint.b})`;
			ctx.fillRect(view.x, view.y, sw, sh);
			ctx.restore();
		}
		// Timestop greys the whole lit scene (BlitFlags::GREY, Map.cpp:959–966,1058); dream areas
		// (AF_DREAM) sepia it. GemRB exempts the caster/immune actors from GREY — not modelled:
		// the filter is one full-canvas pass, drawn only while the effect is active.
		const dreamArea = (map.AreaFlags & 8) /* AF_DREAM, Map.h:60 */ !== 0;
		if (eng.game.isTimestopActive() || dreamArea) {
			ctx.save();
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.filter = eng.game.isTimestopActive() ? "grayscale(1)" : "sepia(1)";
			ctx.drawImage(canvas, 0, 0);
			ctx.restore();
		}
		// Fog overlay covers floor + entities in fogged cells; UI (selection/HP)
		// draws after it. Skipped when the masks are absent (e.g. library mode).
		if (map.exploredBitmap && map.visibleBitmap && !params.get("nofog")) {
			const vp = {
				origin: { x: view.x, y: view.y },
				maximum: () => ({ x: view.x + sw, y: view.y + sh }),
			};
			const mapSize = {
				w: (map.tileProps?.size.w ?? 0) * 16,
				h: (map.tileProps?.size.h ?? 0) * 12,
			};
			const fw = Math.ceil(sw);
			const fh = Math.ceil(sh);
			// A zero-sized stage (hidden/collapsed pane, mid-resize) has nothing to fog; a 0-px canvas
			// would make drawImage throw InvalidStateError.
			if (fw <= 0 || fh <= 0) {
				labels.render([]);
				return;
			}
			const key = `${Math.floor(view.x)},${Math.floor(view.y)},${fw},${fh},${hashBitmap(map.visibleBitmap, hashBitmap(map.exploredBitmap, 2166136261))}`;
			if (key !== fogKey) {
				fogKey = key;
				if (fogCanvas.width !== fw || fogCanvas.height !== fh) {
					fogCanvas.width = fw;
					fogCanvas.height = fh;
					fctx = fogCanvas.getContext("2d");
				}
				fctx.setTransform(1, 0, 0, 1, 0, 0);
				fctx.clearRect(0, 0, fw, fh);
				fctx.imageSmoothingEnabled = false;
				// the renderer emits world coords (p + view); shift so the layer origin = camera
				fogOrigin.x = Math.floor(view.x);
				fogOrigin.y = Math.floor(view.y);
				fctx.setTransform(1, 0, 0, 1, -fogOrigin.x, -fogOrigin.y);
				fogRenderer.drawFog(
					new FogMapData(
						map.exploredBitmap,
						map.visibleBitmap,
						{ ...vp, origin: { x: Math.floor(view.x), y: Math.floor(view.y) } },
						mapSize,
						map.fogMapSize(),
						map.largeFog,
					),
				);
			}
			ctx.drawImage(fogCanvas, Math.floor(view.x), Math.floor(view.y));
		}
		// Label chrome uses screen pixels. The BAM cycle hotspot supplies the
		// world-space head position, stable across frames within the same stance.
		const _t4 = performance.now();
		for (const [actor, line] of speech) {
			if (now - line.start >= SPEECH_DURATION || actor.getCurrentArea?.() !== map)
				speech.delete(actor);
		}
		for (const [actor, hit] of damage) {
			if (now - hit.start >= DAMAGE_DURATION || actor.getCurrentArea?.() !== map)
				damage.delete(actor);
		}
		const worldLabels = [];
		if (!guiActiveKey) {
			for (const { actor } of entities) {
				if (!actor || actorAlpha(actor) <= 0) continue;
				const { Pos } = actor;
				if (!actor.InParty && map.visibleBitmap && !params.get("nofog") && !map.isVisible(Pos))
					continue;
				const alive = !(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
				const named = alive && (showNames || actor === hoveredActor);
				const showHP = named && (actor.InParty || actor === hoveredActor);
				const hit = damage.get(actor);
				const line = speech.get(actor);
				const bar = alive && (showHP || selected.includes(actor) || Boolean(hit));
				if (!named && !bar && !line && !hit) continue;
				const hp = actor.getStat(IE.IE_HITPOINTS);
				const max = actor.getStat(IE.IE_MAXHITPOINTS) || 1;
				const head = spriteCache.get(actor)?.headOffset ?? 24;
				worldLabels.push({
					actor,
					x: (Pos.x - view.x) * view.zoom,
					y: (Pos.y - head - view.y) * view.zoom - 8,
					name: named ? actor.getName?.() || actor.getScriptName?.() : "",
					hp: showHP ? `${hp}/${max}` : "",
					fill: bar ? Math.max(0, Math.min(1, hp / max)) : null,
					color: speakerColor(actor),
					line,
					hit,
				});
			}
		}
		const _t5a = performance.now();
		labels.render(worldLabels);
		const _t5 = performance.now();
		ema("floor", _t1 - _t0);
		ema("ent", _t3 - _t1);
		ema("post", _t4 - _t3);
		ema("lbl", _t5 - _t5a);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		const guiCanvas = guiActiveKey ? guiWindows.get(guiActiveKey)?.canvas : null;
		if (guiCanvas) {
			const gx = Math.max(0, (canvas.width - guiCanvas.width) / 2);
			const gy = Math.max(0, (canvas.height - guiCanvas.height) / 2);
			ctx.drawImage(guiCanvas, gx, gy);
		}
		// Scripted fade-to/from-black (GlobalTimer.doFadeStep writes fadeColor.a).
		const fadeA = eng.timer?.services?.windowManager?.fadeColor?.a ?? 0;
		if (fadeA > 0) {
			ctx.fillStyle = `rgba(0,0,0,${Math.min(1, fadeA / 255)})`;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
		}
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
		`${debugMode ? "Debug party" : "New campaign · provisional fighter"} · ${areaName}: ${map.actors.length} actors (${sprites} sprites) · click select/move/attack/talk`,
	);
	mountLab({
		eng,
		getActor: () => selected[0] ?? party[0],
		setStatus,
	});
	window.__grbBoot = eng; // debug handle
	window.__grbView = view; // debug handle
	window.__grbObjects = { interactives, shapeOf }; // debug handle

	const toWorld = (ev) => {
		const rect = canvas.getBoundingClientRect();
		const sx = (ev.clientX - rect.left) * (canvas.width / rect.width);
		const sy = (ev.clientY - rect.top) * (canvas.height / rect.height);
		return { x: view.x + sx / view.zoom, y: view.y + sy / view.zoom };
	};

	canvas.addEventListener("click", (ev) => {
		// GameControl.cpp:2695–2706 suppresses gameplay orders during cutscenes;
		// dialog choices are handled by the separate dialog panel.
		if (!eng.canIssuePlayerCommand()) return;
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		const { x, y } = toWorld(ev);
		// Interactive objects take priority over select/move (clicking a door opens it).
		const obj = objectAt(x, y);
		if (obj) {
			if (obj.kind === "door") {
				// GameControl.cpp:2036–2064: queue the engine's ToggleDoor action;
				// it walks into range, checks keys/locks and updates the searchmap.
				const pc = selected.find((a) => eng.game.pcs.includes(a));
				const action = eng.textCompiler?.generateAction("NIDSpecial9()");
				if (pc && action) {
					obj.door.addTrigger(new TriggerEntry(TRIGGER.clicked, pc.getGlobalID()));
					action.int0Parameter = obj.door.getGlobalID();
					pc.commandActor(action);
					setStatus(`Using ${obj.name}`);
				}
			} else if (obj.container) {
				if (lootOpen) closeLoot();
				eng.clickContainer(obj.container, selected[0]);
			} else {
				const pc = selected.find((a) => eng.game.pcs.includes(a));
				if (obj.info.Type === ScriptableType.ST_TRIGGER && pc) {
					eng.clickInfoPoint(obj.info, pc);
					setStatus(`Used ${obj.name}`);
				} else if (obj.info.Type === ScriptableType.ST_TRAVEL) {
					// GameControl::PerformSelectedAction (GameControl.cpp:2378–2392):
					// clicking an exit flags UseExit on each selected actor, then walks
					// them to it; Map::UseExit fires the travel once they enter the region.
					const travelers = [...selected].filter((a) => eng.game.pcs.includes(a));
					for (const pc of travelers) pc.useExit(obj.info.getGlobalID());
					moveSelected({ x, y });
					setStatus(`Travel to ${obj.info.Destination}`);
				}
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
			} else if (eng.game.pcs.includes(nearest)) {
				if (ev.shiftKey) toggleSelection(nearest);
				else setSelection([nearest]);
			} else if (!hostile && !ev.shiftKey && nearest.getDialog()) {
				// Interim talk input (BG2 uses the talk button + target mode,
				// GameControl::TryToTalk): clicking a friendly/neutral creature or a
				// party member starts its dialog (NIDSpecial1 / PLAYER1).
				const speaker = pcs[0] ?? eng.game.pcs[0];
				if (speaker) eng.tryToTalk(speaker, nearest);
			} else if (ev.shiftKey) toggleSelection(nearest);
			else setSelection([nearest]);
		} else if (selected.length) {
			moveSelected({ x, y });
		}
	});

	// Hover: highlight the interactive under the cursor and pick a context cursor —
	// pointer for objects/talk, crosshair for hostiles and spell/item targeting.
	canvas.addEventListener("mousemove", (ev) => {
		if (panning || leftDown) return;
		const { x, y } = toWorld(ev);
		const obj = objectAt(x, y);
		hoveredObj = obj;
		const a = obj ? null : actorAt(x, y);
		hoveredActor =
			a && !(a.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) && actorAlpha(a) > 0 ? a : null;
		let cursor = "default";
		if (pendingSpell || pendingItem) {
			cursor = "crosshair"; // targeting mode
		} else if (obj) {
			cursor = "pointer"; // door / container / info point / pile
		} else if (hoveredActor) {
			if (hoveredActor.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF)
				cursor = "crosshair"; // fight
			else if (hoveredActor.getDialog?.() || hoveredActor.InParty) cursor = "pointer"; // talk / select
		}
		canvas.style.cursor = cursor;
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
		else if (ev.button === 0 && eng.canIssuePlayerCommand())
			leftDown = { x: ev.clientX, y: ev.clientY };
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
		// Keep normal keyboard navigation in the host controls. World hotkeys
		// apply on the canvas/body; Shift-Tab can always leave the canvas.
		if (ev.target.closest?.("button, input, select, textarea, summary, [contenteditable]")) return;
		if (ev.key === "Tab" && ev.shiftKey) return;
		// GemRB DisplayHeadHPNames (GameControl.cpp:651–684): TAB reveals overhead
		// names for visible actors + HP ratios for the party.
		if (ev.key === "Tab") {
			showNames = !showNames;
			ev.preventDefault();
			return;
		}
		if (ev.target instanceof HTMLInputElement) return; // typing in a UI field
		const guiKey = ev.key.toLowerCase();
		// Plain keys drive the Preact windows (BG2 hotkeys); Shift+I/R/S keeps the
		// original-CHU window renderer (the faithful GUI port) for comparison.
		if (ev.key.toLowerCase() === "z" && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
			eng.restParty(); // refusal reasons and the result go to the game log
			ev.preventDefault();
			return;
		}
		if (ev.key === " " && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
			eng.setPause(!eng.isPaused(), { forced: true }); // BG2: Space toggles pause
			ev.preventDefault();
			return;
		}
		const uiWindow = {
			l: "log",
			i: "inventory",
			c: "character",
			r: "character",
			w: "spells",
			p: "spells",
			b: "store",
		};
		if (!ev.shiftKey && !ev.ctrlKey && !ev.metaKey && uiWindow[guiKey]) {
			if (uiWindow[guiKey] === "log") window.dispatchEvent(new Event("grb-toggle-log"));
			else gameUI.toggle(uiWindow[guiKey]);
			ev.preventDefault();
			return;
		}
		if (guiKey === "i" || guiKey === "r" || guiKey === "s") {
			const pack =
				guiKey === "i" ? ["GUIINV", 2] : guiKey === "r" ? ["GUIREC", 2] : ["GUISTORE", 2];
			toggleGuiWindow(guiKey, pack[0], pack[1]);
			ev.preventDefault();
			return;
		}
		const step = 80 / view.zoom;
		if (ev.key === "ArrowLeft") view.x -= step;
		else if (ev.key === "ArrowRight") view.x += step;
		else if (ev.key === "ArrowUp") view.y -= step;
		else if (ev.key === "ArrowDown") view.y += step;
		else return;
		ev.preventDefault();
		clampView();
	});
	// The toolbar status can wrap without a window resize. Track the actual
	// viewport so the canvas buffer and click-to-world transform stay aligned.
	const viewportObserver = new ResizeObserver(() => {
		sizeCanvas();
		clampView();
	});
	viewportObserver.observe(stage);

	// Area swap: the engine's per-tick ChangeMap (GameControl.cpp:2726) already
	// entered the destination map (Game.currentArea changed); the host projects it
	// — new floor, interactives, door art, piles, sprites and camera. The floor was
	// prepared by requestDestination before the engine could switch, so the swap is
	// synchronous in the common path (composeAreaView only runs here as a fallback).
	let swapping = false;
	async function swapToArea(ref) {
		swapping = true;
		try {
			setStatus(`entering ${ref}…`);
			const newMap = eng.game.getCurrentArea();
			const view = preparedViews.get(ref.toUpperCase()) ?? (await prepareArea(ref));
			waterAnim = null; // its bitmaps are closed by cleanupSprites
			cleanupSprites(); // free the previous area's decoded frames
			// GemRB keeps one resident map (MAX_MAPS_LOADED 1, Game.cpp:67): evict the old view.
			if (areaName && areaName !== ref.toUpperCase()) preparedViews.delete(areaName);
			area = view;
			areaName = ref.toUpperCase();
			map = newMap;
			updateFloor();
			rebuildInteractives();
			prepareDoorArt();
			pileSeen = new WeakSet(interactives.filter((o) => o.container).map((o) => o.container));
			closeLoot();
			hoveredObj = null;
			hoveredActor = null;
			await Promise.all(
				map.actors.flatMap((a) =>
					[a.creLongStrRef, a.creShortStrRef]
						.filter((s) => typeof s === "number" && s >= 0)
						.map((s) => eng.prefetchString(s).catch(() => "")),
				),
			);
			await prefetchActorFrames(eng, map);
			const pc = eng.game.getFirstSelectedPC(true) ?? party[0];
			if (pc?.Pos) centerOn(pc.Pos);
			areasEl.value = areaName;
			setStatus(
				`${debugMode ? "Debug party" : "New campaign · provisional fighter"} · ${areaName}: ${map.actors.length} actors · click select/move/attack/talk`,
			);
		} finally {
			swapping = false;
		}
	}

	// GemRB's timer gates scripts, effects and projectiles on the same tick.
	// Perf counters + 60 fps cap: rAF follows the display (120/144 Hz screens would
	// double the work), so skip callbacks arriving sooner than one 60 Hz frame.
	// Skipped callbacks neither draw nor tick the engine (the timer is wall-clock).
	const FRAME_MS = 1000 / 60;
	const perf = { last: 0, frames: 0, ticks: 0, since: 0 };
	const perfGpu = params.get("perf") === "gpu";
	const perfDetail = Boolean(params.get("perf"));
	const perfEl = document.createElement("div");
	perfEl.id = "perf";
	perfEl.setAttribute("aria-hidden", "true");
	perfEl.style.cssText =
		"position:absolute;top:4px;left:6px;z-index:50;padding:2px 6px;font:11px monospace;color:#9f9;background:rgba(0,0,0,.6);pointer-events:none";
	stage.append(perfEl);
	function frame(now = performance.now()) {
		requestAnimationFrame(frame);
		if (now - perf.last < FRAME_MS - 1) return; // 1ms slack for rAF jitter
		perf.last = now;
		perf.frames++;
		if (now - perf.since >= 1000) {
			const secs = (now - perf.since) / 1000;
			if (perf.since)
				perfEl.textContent = `${(perf.frames / secs).toFixed(0)} fps · ${(perf.ticks / secs).toFixed(0)} tps${
					perfDetail
						? ` | upd ${pt.upd.toFixed(1)} floor ${pt.floor.toFixed(1)} ent ${pt.ent.toFixed(1)} post ${pt.post.toFixed(1)} lbl ${pt.lbl.toFixed(1)}${perfGpu ? ` gpu ${pt.gpu.toFixed(1)}` : ""} ms · ${canvas.width}x${canvas.height}`
						: ""
				}`;
			perf.since = now;
			perf.frames = 0;
			perf.ticks = 0;
		}
		// GemRB loads maps synchronously. Freeze the host clock during async prefetch.
		if (pendingLoads.size || swapping) {
			suspendClock();
			drawWorld();
			return;
		}
		resumeClock();
		const _f0 = performance.now();
		// Sync the real camera region into the engine so script MoveViewPoint centering
		// and clamping use the actual viewport size (GlobalTimer.setMoveViewPort).
		eng.setViewportRegion({
			x: view.x,
			y: view.y,
			w: canvas.width / view.zoom,
			h: canvas.height / view.zoom,
		});
		const advanced = eng.updateGameLoop();
		if (advanced) perf.ticks++;
		if (advanced && !pendingLoads.size && eng.game.getCurrentArea() === map) {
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
		if (pendingLoads.size) {
			drawWorld();
			return;
		}
		refreshSpellbar(); // signature-gated: rebuilds only when memorization changes
		refreshItembar(); // likewise for usable potions
		const commandsBlocked = !eng.canIssuePlayerCommand();
		if (commandsBlocked && (pendingItem || pendingSpell)) {
			pendingItem = null;
			pendingSpell = null;
			itembarSig = "";
			spellbarSig = "";
		}
		registerPiles(); // pick up loot heaps dropped by dying creatures
		if (lootOpen && !eng.canAccessContainer(lootOpen.actor, lootOpen.obj.container)) closeLoot();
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
			for (const q of [p, ...(p.children ?? [])]) {
				const ref = q.BAMRes1;
				if (ref && !projBamCache.has(ref) && !projBamPending.has(ref)) {
					projBamPending.add(ref);
					projectileBam(eng, ref).finally(() => projBamPending.delete(ref));
				}
			}
		}
		for (const a of map.animations ?? []) {
			const ref = a.BAM;
			if (ref && !projBamCache.has(ref) && !projBamPending.has(ref)) {
				projBamPending.add(ref);
				projectileBam(eng, ref).finally(() => projBamPending.delete(ref));
			}
		}
		// ChangeMap switched the engine's current area → project the new map.
		if (!swapping && eng.game.currentArea && eng.game.currentArea.toUpperCase() !== areaName)
			swapToArea(eng.game.currentArea);
		if (advanced) ema("upd", performance.now() - _f0); // ms per ENGINE TICK (ticks run at 15/s, not every frame)
		drawWorld();
		if (perfGpu) {
			const g0 = performance.now();
			ctx.getImageData(0, 0, 1, 1); // forces the GPU queue to drain
			ema("gpu", performance.now() - g0);
		}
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

// Browser-storage read cache (OPFS) in front of every source: cached browser file → the opened
// folder / HTTP. `?nocache=1` bypasses it; `window.__grbFileCache.clear()` empties it.
function withCache(fs, namespace) {
	if (
		new URLSearchParams(location.search).get("nocache") === "1" ||
		!navigator.storage?.getDirectory
	)
		return fs;
	const cached = new CachedFilesystem(fs, { namespace });
	window.__grbFileCache = cached;
	return cached;
}

// One-time import: copy the whole install into OPFS (CachedFilesystem.importAll), so later
// sessions boot from the browser copy alone (ImportedFilesystem) — no folder, no network.
const importButton = document.getElementById("import-game");
const playImportedButton = document.getElementById("play-imported");
const gb = (n) => `${(n / 1e9).toFixed(2)} GB`;
/** Offer the import once a game booted through the cache (called from boot()). */
function offerImport(label) {
	const cache = window.__grbFileCache;
	if (!cache?.importAll) return;
	importButton.hidden = false;
	importButton.onclick = async () => {
		importButton.disabled = true;
		try {
			const r = await cache.importAll({
				label,
				onProgress: (p) =>
					setStatus(
						`copying game into browser… ${p.done}/${p.total} files, ${gb(p.bytes)} of ${gb(p.totalBytes)}`,
					),
			});
			setStatus(
				`game copied into browser storage: ${r.files} files${r.skipped.length ? `, ${r.skipped.length} skipped (storage full?)` : ""} — next time use “▶ Play”`,
			);
			importButton.hidden = true;
		} catch (err) {
			setStatus(`copy failed: ${err.message}`);
		} finally {
			importButton.disabled = false;
		}
	};
}
async function offerImported() {
	if (!navigator.storage?.getDirectory) return;
	const imports = (await ImportedFilesystem.list()).sort((a, b) =>
		String(b.date).localeCompare(String(a.date)),
	);
	const latest = imports[0];
	if (!latest) return;
	playImportedButton.hidden = false;
	playImportedButton.textContent = "▶ Play";
	playImportedButton.title = `Play from browser copy: ${latest.label} — ${latest.files} files, ${gb(latest.bytes)}, copied ${latest.date ?? ""}`;
	playImportedButton.onclick = () =>
		boot(
			new ImportedFilesystem(latest.namespace, { encoded: true }),
			`${latest.label} (browser copy)`,
		).catch((err) => setStatus(`boot failed: ${err.message}`));
}

document.getElementById("pick").addEventListener("click", async () => {
	if (!("showDirectoryPicker" in window)) {
		setStatus("File System Access unavailable — use ?game=<url>");
		return;
	}
	try {
		const dir = await window.showDirectoryPicker({ mode: "read" });
		await saveHandle(dir).catch(() => {}); // best-effort persistence
		await boot(withCache(new WebFilesystem(dir), `folder:${dir.name}`), dir.name);
	} catch (err) {
		if (err?.name !== "AbortError") setStatus(`boot failed: ${err.message}`);
	}
});

const gameUrl = new URLSearchParams(location.search).get("game");
offerImported().catch(() => {});
if (gameUrl) {
	boot(withCache(new HttpFilesystem(gameUrl), `http:${gameUrl}`), gameUrl).catch((err) =>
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
			if (perm === "granted")
				await boot(withCache(new WebFilesystem(handle), `folder:${handle.name}`), handle.name);
			else setStatus("picked folder needs re-opening (permission) — use Open folder…");
		})
		.catch(() => {});
}

// Dev live-reload: scripts/server.mjs pushes an SSE "change" after each esbuild rebuild.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	const es = new EventSource("/esbuild");
	es.addEventListener("change", () => location.reload());
}
