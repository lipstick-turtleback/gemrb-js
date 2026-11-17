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
	AV_TYPE,
	avatarStance,
	BinaryReader,
	composeAreaView,
	createGameSources,
	findWeaponExtHeader,
	LOG_LEVEL,
	loadableAreas,
	mainLogger,
	PATH_MAP_FLAGS,
	parse2da,
	parseBam,
	parseCre,
	parseGam,
	parseIds,
	parseItm,
	parseLogLevel,
	parseMos,
	parseSpl,
	parseSto,
	parseTlk,
	parseWmp,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	STORE_FLAGS,
	stanceAnimRef,
	TILE_SIZE,
	TYPE_BY_EXT,
} from "@grb/core";
import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import {
	ADIRF,
	addItem,
	applyEquipEffects,
	applyItemUsage,
	autoEquip,
	availableActions,
	bootArea,
	buildScriptRegistry,
	buildSlotMatrix,
	buyCure,
	buyDrink,
	buyFromStore,
	buyPrice,
	CS_PARTY_AI,
	canEquipType,
	captureCampaignSave,
	castSpellNow,
	createRng,
	createSession,
	createTableLoader,
	DS_NONAME,
	damageActor,
	defaultActionFor,
	deriveSlotTypes,
	detectTrap,
	donate,
	EA,
	equippedBySlot,
	equippedMainHand,
	equippedOffHand,
	equippedSlots,
	FT_ACTIONS,
	FT_MISC,
	findStealableItem,
	Game,
	hoverTarget,
	IF_NOINT,
	IF_REALLYDIED,
	INTERACT_RANGE_PX,
	identifyItem,
	inInteractRange,
	isDay,
	isHostileTo,
	isImmobile,
	isTalkable,
	loadChargenTables,
	Movable,
	makeDefaultPC,
	makeInventory,
	makeStack,
	missingIdsTables,
	openCampaignSave,
	openContainer,
	openDialog,
	Projectile,
	packCampaignSave,
	pickpocket,
	prepareThievingTables,
	putIntoContainer,
	ROOM_TIERS,
	removeEquipEffects,
	removeItem,
	resolveCampaignStart,
	resolveEntrancePlacement,
	restAtInn,
	Scriptable,
	Searchmap,
	SLOT_ANY,
	STAGGER_TICKS,
	STAT,
	STATE_HELPLESS,
	STATE_SLEEP,
	StatTable,
	sellPrice,
	sellToStore,
	snapToWalkable,
	spawnAmbush,
	stackCount,
	TRAVEL_PARTY,
	TRIGGER_CLICKED,
	TYPE,
	takeFromContainer,
	tryBashLock,
	tryDisarm,
	tryPickLock,
	unequipSlot,
	weaponInfoFromHeader,
} from "@grb/sim";
import { readSaveSlot, saveInstallKey, writeSaveSlot } from "./autosaves.js";
import { creatureIdentity, creatureSnapshot, loadIdsTables } from "./creature-info.js";
import { createIconService } from "./icons.js";
import { createPlatformServices } from "./platform.js";
import { createPortraitService } from "./portraits.js";
import { exportSaveFile, importSaveFile } from "./save-file.js";
import { createGameAudio, unlockGameAudio } from "./sound.js";
import {
	advanceAnimation,
	bodyLayout,
	bodyPaletteFor,
	createAnimation,
	cycleForStance,
	drawActorFrame,
	mirrorsBodyFacing,
	resolveActorBody,
	STANCE,
	stancePlaysOnce,
} from "./sprites.js";
import { initDebugPanel } from "./ui/debug.js";
import { LOG_CATEGORIES, mountUI } from "./ui/overlays.jsx";
import { loadPrefs } from "./ui/prefs.js";
import { initShell, isFieldKeyTarget, setChip } from "./ui/shell.js";
import { setSlotLabel, slotLabel } from "./ui/slots.js";
import {
	bindDialogHandlers,
	bindDockHandlers,
	bindEquipHandlers,
	bindItemDescribe,
	bindItemTip,
	bindItemUse,
	bindMerchantHandlers,
	bindSpellHandlers,
	bindTradeHandlers,
	bindUiActions,
	bindWorldMapHandlers,
	char,
	dialog,
	gameLog,
	help,
	inspect,
	itemDetail,
	itemTip,
	journal,
	logIcons,
	mapUi,
	merchant,
	mirrorEngine,
	party,
	popups,
	prefs,
	pushMessage,
	spells,
	trade,
	worldmap,
} from "./ui/store.js";
// Overlay stylesheet (P0, docs/web/ui-overhaul.md): SCSS → dist/main.css via
// scripts/esbuild-scss.mjs; index.html links the emitted CSS.
import "./ui/styles/index.scss";

const el = (id) => document.getElementById(id);
const areasEl = el("areas");
const view = el("view");
const ctx = view.getContext("2d", { alpha: false });

// Strict platform-interface services (docs/engine/platform-interface.md): the
// browser compatibility layer the engine talks to. The filesystem is attached
// when a game is picked; video/audio/input/time are ready now. main.js is being
// moved onto these seams incrementally (host wiring migration).
const platform = createPlatformServices({ canvas: view, filesystem: null });
window.__grbPlatform = platform;

/** @type {any} */
let game = null; // { scheduler, areas: string[] }
window.addEventListener("pointerdown", unlockGameAudio);
window.addEventListener("keydown", unlockGameAudio);

/** @type {{ itemMeta: Function, iconUrl: Function, describe: Function } | null} */
let icons = null; // created per game root in loadGame() — see icons.js
let portraits = null; // CRE portrait BMP → PNG, per game root (portraits.js)
const partyPortraits = new WeakMap();
const recordPortraits = new WeakMap();

// ── Preact overlay helpers ─────────────────────────────────────────────────
// The host resolves TLK text before it reaches the stores: sim state stays
// numeric, stores hold view-ready strings (AGENTS.md model/view rule).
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
// (OverHeadText.cpp:131–166, in ms for the 10 Hz sim clock).
const OVERHEAD_LIFE_MS = 6000;
const OVERHEAD_FADE_MS = 2560;
function pushPopups() {
	if (!sim) {
		if (popups.get().length) popups.set([]);
		return;
	}
	const items = [];
	const now = sim.game.gameTime;
	const fogOn = Boolean(sim.map.searchmap) && sim.map.fogEnabled;
	for (const a of sim.map.actors) {
		const oh = a.overHead;
		if (!oh) continue;
		// Overhead speech from unseen creatures stays hidden (Map.cpp:1053).
		if (fogOn && !(a === sim.pc || a.isPC) && !sim.map.isVisible(a.pos)) continue;
		const ageMs = (now - oh.since) * 100;
		if (ageMs < 0 || ageMs >= OVERHEAD_LIFE_MS) continue;
		const text = oh.text ?? tlkCache.get(oh.strref) ?? null;
		if (text == null) {
			if (oh.strref >= 0 && game?.tlk) void tlkStr(oh.strref); // warm cache
			continue;
		}
		items.push({
			key: a.globalId,
			sx: a.pos.x * camera.scale + camera.tx,
			// OverHeadText.cpp:94–101/169–172 lifts speech above its actor.
			// The web host uses the actual sprite height plus room for its debug name.
			sy: (a.pos.y - labelAnchor(a) - 2) * camera.scale + camera.ty - 16,
			// CSS opacity uses the remaining fraction directly. Using the
			// upstream expression as opacity made speech vanish and brighten again.
			alpha: Math.min(1, (OVERHEAD_LIFE_MS - ageMs) / OVERHEAD_FADE_MS),
			text,
		});
	}
	// Damage floaters rise ~24px over their life and fade in the last third.
	const DMG_LIFE_MS = 1200;
	dmgFx = dmgFx.filter((f) => (now - f.since) * 100 < DMG_LIFE_MS);
	for (const f of dmgFx) {
		const age = (now - f.since) * 100;
		const t = age / DMG_LIFE_MS;
		items.push({
			key: `dmg${f.id}`,
			kind: "dmg",
			heal: f.heal,
			xp: f.xp,
			tone: f.tone,
			sx: f.x * camera.scale + camera.tx,
			sy: (f.y - 30) * camera.scale + camera.ty - t * 24,
			alpha: t > 0.66 ? (1 - t) / 0.34 : 1,
			text: f.text,
		});
	}
	popups.set(items);
}
// P1 shell (spec §4/§6/§7): session bar + permanent #pick, Debug Panel
// rectangle, and the nav-rail action seam (store-driven window toggles).
// Bind before mountUI so the rail's first render already has its actions.
loadPrefs();
initShell();
initDebugPanel();
bindUiActions({
	toggleInventory,
	toggleChar,
	toggleEquip,
	toggleJournal,
	toggleSpellbook,
	toggleMap,
});
// P6 item detail: resolve icon + TLK description on demand (icons.js).
bindItemDescribe(async (resref) => {
	const d = await icons?.describe(resref);
	if (!d) return { resref, name: resref, url: null, weight: 0, price: 0, desc: null };
	const desc = d.descIdentified ? await tlkStr(d.descIdentified) : null;
	// Consumables (potions/scrolls) expose a "use" verb in the detail popover.
	const usable = /^(POTN|SCRL)/i.test(resref);
	return { ...d, desc: desc || null, usable };
});
mountUI(el("ui"));
/** @type {ImageBitmap|null} */
let bitmap = null;
// "ARENA: W×Hpx" — the area identity line every status message prefixes, so
// the HUD always shows which area is on screen (and e2e gates stay readable
// while the auto-booted walk sim reports its own progress).
let areaLabel = "";
/** @type {Awaited<ReturnType<typeof composeAreaView>>["entities"]|null} */
let entities = null;
/** @type {Awaited<ReturnType<typeof composeAreaView>>|null} */
let areaData = null; // last composeAreaView result (searchmap feeds the sim)
/**
 * Per-door open-variant art, keyed by upper-case short name:
 * `{closed, cells: Array<{dx, dy, image}>, bbox}`; bitmaps rasterized once
 * per area from AreaView.doorArt. GemRB redraws overlay 0 — which carries the
 * door cells — every frame (TileMap::DrawOverlays → Map.cpp:977;
 * Door::ToggleTiles picks the anim run, Scriptable/Door.cpp:103–124); our
 * floor bake is static and stays the PRIMARY (closed-variant) art, so the
 * only pixels missing from it are the SECONDARY (open-variant) tiles of a
 * currently-open door, blited over it in drawDoors().
 */
let doorArt = new Map();
let areaLoadId = 0;
/** @type {Searchmap|null} area nav grid; the grid-dots overlay reads its base flags */
let searchGrid = null;
// Default zone when the URL asks for no specific area: the richest demo area
// for testing (objects/triggers/portals/enemies/scripts). e2e pins AR0601 via
// an explicit ?area= and is unaffected.
const DEFAULT_AREA = "AR0602";
/** @type {Sim|null} */
let sim = null; // headless @grb/sim walk demo
const camera = { scale: 1, tx: 0, ty: 0 };

// Engine debug stream: `?grbLog=debug` (or =5) turns the walking/script/
// spell/combat event lines on in the browser console; `grbLogger` is
// exposed for runtime retuning from DevTools (grbLogger.setLevel("debug")).
// Default is COMBAT (user request 2026-11-09): GemRB's own level ladder
// (Logger.h:27–36 — COMBAT = hits/misses/damage/death, MESSAGE = rare
// important events) means threshold COMBAT passes FATAL..COMBAT and cuts
// only DEBUG chatter; the game log window now mirrors the same stream
// (sink wrap below), so world events are visible in-game, not only in
// the browser console. `?grbLog=` still wins at boot.
// Default to COMBAT so the browser console is not spammed with per-tick DEBUG
// chatter; the Developer panel's Logging select (and ?grbLog=) raise it on
// demand. The Game Log window mirrors world events regardless of console level.
mainLogger.setLevel(
	parseLogLevel(new URLSearchParams(location.search).get("grbLog"), LOG_LEVEL.COMBAT),
);
globalThis.grbLogger = mainLogger;
window.__grbPushMessage = pushMessage; // e2e hook (log scrollback overflow law)

// Raw engine messages always go to the console at the configured log level.
// The Game Log's engine chip can also mirror them (off by default). Strip the
// console timestamp (logging.js:127) because the Game Log adds its own.
{
	const prevSink = mainLogger.sink;
	mainLogger.sink = (entry) => {
		prevSink(entry);
		if (!mirrorEngine.on) return;
		const sp = entry.text.indexOf(" ");
		gameLog("engine", sp === -1 ? entry.text : entry.text.slice(sp + 1));
	};
}

// #loglevel dropdown (now in the Game Log header): runtime engine-log filter.
// The logger is the source of truth; the select writes through on change.
// Delegated so it binds wherever the Preact overlay renders it.
document.addEventListener("change", (e) => {
	const t = /** @type {HTMLSelectElement} */ (e.target);
	if (t?.id !== "loglevel") return;
	mainLogger.setLevel(Number(t.value));
	mainLogger.message(
		"Logger",
		"log level → {} ({})",
		t.value,
		t.options?.[t.selectedIndex]?.text ?? "?",
	);
});

// Developer-control persistence (user request): remember the dev panel's
// checkbox/select states in localStorage and restore them on boot, so a
// reload keeps walk sim / Party AI / tick speed / overlays / highlights /
// fog / log level. Window geometry persists separately (geometry.js).
// `?grbLog=` still wins over a saved log level at boot.
const DEV_PREF_KEY = "grb-devprefs";
const DEV_PREF_IDS = [
	"walk",
	"party-ai",
	"tick-speed",
	"ents",
	"grid",
	"hl-fog",
	"hl-tint",
	"cam-follow",
	"hl-portals",
	"hl-actors",
	"hl-enemies",
	"hl-chests",
	"hl-doors",
	"hl-areas",
	"hl-traps",
	"loglevel",
];
function saveDevPrefs() {
	const p = {};
	for (const id of DEV_PREF_IDS) {
		const e = el(id);
		if (!e) continue;
		p[id] = e.type === "checkbox" ? e.checked : e.value;
	}
	try {
		localStorage.setItem(DEV_PREF_KEY, JSON.stringify(p));
	} catch {
		/* storage unavailable */
	}
}
{
	let saved = {};
	try {
		saved = JSON.parse(localStorage.getItem(DEV_PREF_KEY)) ?? {};
	} catch {
		saved = {};
	}
	for (const id of DEV_PREF_IDS) {
		const e = el(id);
		if (!e || !(id in saved)) continue;
		if (e.type === "checkbox") e.checked = Boolean(saved[id]);
		else e.value = String(saved[id]);
	}
	// The Logging select is the console-level source of truth in the UI: apply
	// the restored (or default) value, or sync it to a ?grbLog= override.
	{
		const lvl = el("loglevel");
		if (lvl) {
			if (new URLSearchParams(location.search).has("grbLog")) {
				lvl.value = String(mainLogger.getLevel());
			} else {
				mainLogger.setLevel(Number(lvl.value));
			}
		}
	}
	for (const id of DEV_PREF_IDS) el(id)?.addEventListener("change", saveDevPrefs);
}

// #harness: open the creature/animation inspection page (apps/web/
// anim-harness.html) in a new tab. All query params are forwarded — the
// harness reads `game`, `scale`, `creatures=ALL` and ignores the rest, so a
// dev-mounted viewer opens a harness against the same install.
el("harness")?.addEventListener("click", () => {
	const q = new URLSearchParams(location.search).toString();
	window.open(`./anim-harness.html${q ? `?${q}` : ""}`, "_blank");
});

// #scripts: same for the compiled-script (BCS) inspection page.
el("scripts")?.addEventListener("click", () => {
	const q = new URLSearchParams(location.search).toString();
	window.open(`./scripts-harness.html${q ? `?${q}` : ""}`, "_blank");
});

// #dlgs: same for the dialog (DLG/TLK) inspection page.
el("dlgs")?.addEventListener("click", () => {
	const q = new URLSearchParams(location.search).toString();
	window.open(`./dlg-harness.html${q ? `?${q}` : ""}`, "_blank");
});

// #regen: reroll the party's hero in place (user request 2026-11-10 — try
// fighter/thief/mage builds without re-booting the area). Engine state only:
// applyChargen writes the fresh roll onto the live PC (same Scriptable, same
// position/facing, party/container refs untouched), then the UI stores get
// re-pushed; the area never reboots and travel never rerolls.
el("regen")?.addEventListener("click", async () => {
	const session = sim;
	const pc = session?.pc;
	if (!pc || session?.traveling) return;
	const gen = makeDefaultPC({ rng: session.game.rng, tables: session.game.chargenTables ?? null });
	session.game.chargen = gen;
	applyChargen(pc, gen);
	await syncWeaponDice?.(pc); // melee dice follow the new (empty) kit
	pushChar();
	await pushTrade(); // inventory, paperdoll, gold views
	gameLog("world", `New hero: ${gen.name} the ${gen.class} (lvl ${gen.level}, hp ${gen.hpMax}).`);
});

// The #status HUD window is gone (user call 2026-11-10: the Game Log already
// is the status surface). This single push point now CLASSIFIES into it:
// routine host read-outs (walk targets, boot telemetry, hints — the user's
// "move to x, y" example) go to the 🔍 debug tier, hidden unless verbose;
// errors go to the always-visible 📊 status category. e2e boots with
// ?grbLog=verbose and reads #messages where it used to read #status.
function status(msg, isError = false) {
	pushMessage({ cat: isError ? "status" : "debug", text: msg });
	if (!bitmap && isError) {
		el("load-error").textContent = msg;
		el("load-error").hidden = false;
	}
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
	el("load-error").hidden = true;
	mainLogger.message("UI", "mounting game root: {}", label);
	status(`Opening ${label}…`);
	try {
		const { scheduler, key } = await createGameSources(
			filesystem,
			{},
			{ compression: webCompression },
		);
		if (!key) throw new Error("no chitin.key in this folder");
		const renderable = await loadableAreas({
			scheduler,
			key,
			logger: mainLogger,
		});
		// Game strings: dialog.tlk sits in the install root, not the KEY —
		// GemRB loads it straight from the VFS too. Trimmed installs may
		// lack it; the viewer then simply has no actor names.
		let tlk = null;
		try {
			tlk = await parseTlk(await filesystem.open("dialog.tlk"));
		} catch {
			/* no game strings in this install */
		}
		const install = {
			scheduler,
			areas: renderable,
			tlk,
			saveKey: null,
			saveQueue: Promise.resolve(),
		};
		game = install;
		el("resume-autosave").hidden = true;
		el("import-save").disabled = false;
		install.saveReady = enableAutosave(filesystem, install);
		tlkCache.clear(); // new game root → strrefs mean different things
		// Item icon pipeline for the inventory/trade windows (icons.js):
		// real ITM inventoryIcon BAMs decoded with the same core+BAM path
		// the sprites use, PNG data URLs for <img>.
		icons = createIconService(scheduler, { tlk: tlkStr });
		const iconService = icons;
		logIcons.set({});
		void Promise.all(
			Object.entries(LOG_CATEGORIES).map(async ([category, { bam }]) => [
				category,
				await iconService.iconUrl(bam),
			]),
		).then((entries) => {
			if (icons === iconService) logIcons.set(Object.fromEntries(entries));
		});
		portraits = createPortraitService(scheduler);
		window.__grbPortraits = portraits; // e2e hook: portrait pipeline probe
		window.__grbGame = game; // e2e hook (scheduler + area list)
		areasEl.disabled = false;
		el("regen")?.toggleAttribute("disabled", false); // reroll needs a booted area + PC
		areasEl.replaceChildren(
			new Option(`— ${renderable.length} renderable areas in this install —`, ""),
			...renderable.map((a) => new Option(a, a)),
		);
		status(`chitin.key: ${key.bifs.length} BIF(s), ${key.resourceCount} resources`);
		// Game::InitActorPos (Game.cpp:393–431) supplies the normal fresh-game
		// area and absolute start point. Explicit area loads are viewer previews.
		let campaignStart = null;
		if (!autoArea) {
			const tables = createTableLoader(scheduler, TYPE_BY_EXT);
			const [start, positions, areas] = await Promise.all([
				tables.load("start"),
				tables.load("startpos"),
				tables.load("startare"),
			]);
			campaignStart = resolveCampaignStart(start, positions, areas);
		}
		const want = autoArea ?? campaignStart?.area ?? DEFAULT_AREA;
		if (want) {
			const match = renderable.find((a) => a.toUpperCase() === want.toUpperCase());
			if (match) await loadArea(match, campaignStart);
			else if (autoArea) status(`${autoArea}: no ARE+WED+TIS data in this install`, true);
		}
	} catch (err) {
		status(`Failed: ${err.message}`, true);
	}
}

// URL mode: ?game=/game&area=AR0601 — drives the e2e tests without a click.
const bootParams = new URLSearchParams(location.search);
// Host-only speed control. Keep the engine's tick duration and rules intact.
// Dev-only control (spec §6): absent in release builds — bind null-safe.
const tickSpeedSelect = /** @type {HTMLSelectElement | null} */ (el("tick-speed"));
const requestedSpeed = bootParams.get("grbTickSpeed");
let tickSpeed = 1;
if (tickSpeedSelect) {
	tickSpeedSelect.value = requestedSpeed === "5" || requestedSpeed === "10" ? requestedSpeed : "1";
	tickSpeed = Number(tickSpeedSelect.value);
	tickSpeedSelect.addEventListener("change", () => {
		tickSpeed = Number(tickSpeedSelect.value);
	});
}

// Fog-of-war dev toggle (Map.cpp:1053 / DEBUG_SHOW_FOG_*): reveal or hide
// creatures outside party sight. Applies to the live map and future boots.
const fogToggle = el("hl-fog");
fogToggle?.addEventListener("change", () => {
	if (!sim) return;
	sim.map.fogEnabled = fogToggle.checked;
	sim.map._fogKey = "";
	sim.map.updateFog(sim.game);
	draw();
});

// ---------------------------------------------------------------- merchant
// Store session (STO) + buy/sell against the party inventory. Prices/stock are
// engine-authoritative (sim/store.js); the host resolves icons/names and
// dispatches. Opened from the Developer panel (demo: Ribald's ribald3.sto).
let storeSession = null;
async function refreshMerchant() {
	if (!storeSession || !sim?.pc?.inv || !icons) return;
	// GUISTORE.py:1793: repmodst row 0, column reputation/10-1 (percent).
	const rep = Math.floor((sim.game.reputation ?? 100) / 10);
	const repMod = Number(game.tableLoader?.peek("repmodst")?.queryField(0, rep - 1)) || 100;
	storeSession.repMod = repMod;
	const sale = [];
	for (let i = 0; i < storeSession.sale.length; i++) {
		const slot = storeSession.sale[i];
		const meta = await icons.itemMeta(slot.resref);
		sale.push({
			index: i,
			resref: slot.resref,
			name: meta.name,
			url: await icons.iconUrl(meta.icon),
			price: buyPrice(storeSession, meta.price, { maxStack: meta.stackAmount }),
			stock: slot.stock,
			infinite: slot.infinite,
		});
	}
	const sell = [];
	const items = sim.pc.inv.items;
	for (let i = 0; i < items.length; i++) {
		const entry = items[i];
		if ((entry.location ?? -1) >= 0) continue; // pack only
		const meta = await icons.itemMeta(entry.resref);
		sell.push({
			invIndex: i,
			resref: entry.resref,
			name: meta.name,
			url: await icons.iconUrl(meta.icon),
			count: stackCount(entry),
			identified: Boolean(entry.flags & 1),
			price:
				sellPrice(storeSession, entry.resref, meta.price, {
					maxStack: meta.stackAmount,
					usages: entry.usages?.[0] ?? 1,
				}) * stackCount(entry),
		});
	}
	const drinks = [];
	for (let i = 0; i < storeSession.sto.drinks.length; i++) {
		const d = storeSession.sto.drinks[i];
		drinks.push({ index: i, name: (await tlkStr(d.nameStrRef)) || d.rumour, price: d.price });
	}
	const cures = [];
	for (let i = 0; i < storeSession.sto.cures.length; i++) {
		const c = storeSession.sto.cures[i];
		let name = c.resref;
		const spl = await sim.game?.spellLoader?.load(c.resref);
		if (spl) name = (await tlkStr(spl.spellNameIdentified ?? spl.spellName)) || c.resref;
		cures.push({ index: i, name, price: c.price });
	}
	merchant.set({
		...merchant.get(),
		gold: sim.pc.inv.gold,
		sale,
		sell,
		drinks,
		cures,
		rooms: (storeSession.sto.roomPrices ?? [])
			.map((price, i) => ({
				index: i,
				price,
				tier: ROOM_TIERS[i],
				offered: Boolean(storeSession.sto.roomFlags & (1 << i)),
			}))
			.filter((r) => r.offered),
		idPrice: storeSession.sto.idPrice,
		canIdentify: Boolean(storeSession.sto.flags & STORE_FLAGS.IDENTIFY),
		canDonate: Boolean(storeSession.sto.flags & STORE_FLAGS.DONATE),
	});
}
async function openStore(resref) {
	if (!game?.scheduler) return;
	try {
		const bytes = await game.scheduler.getBytes(resref, TYPE_BY_EXT.sto);
		const sto = parseSto({ name: resref, bytes });
		storeSession = createSession(sto);
		const name = (await tlkStr(sto.nameStrRef)) || resref;
		merchant.set({ open: true, name, gold: sim?.pc?.inv?.gold ?? 0, sale: [], sell: [] });
		await refreshMerchant();
	} catch (err) {
		status(`store ${resref}: ${err.message}`, true);
	}
}
bindMerchantHandlers({
	buy: (i) => {
		if (!storeSession || !sim) return;
		const slot = storeSession.sale[i];
		void icons.itemMeta(slot.resref).then((meta) => {
			const r = buyFromStore({ pc: sim.pc }, storeSession, i, {
				price: meta.price,
				maxStack: meta.stackAmount,
			});
			if (r.ok) gameLog("trade", `Bought ${meta.name} for ${r.price} gp.`);
			else gameLog("status", `Cannot buy: ${r.reason}.`);
			void refreshMerchant();
			void pushTrade();
			pushChar();
		});
	},
	sell: (i) => {
		if (!storeSession || !sim) return;
		const entry = sim.pc.inv.items[i];
		if (!entry) return;
		void icons.itemMeta(entry.resref).then((meta) => {
			const r = sellToStore({ pc: sim.pc }, storeSession, i, {
				price: meta.price,
				maxStack: meta.stackAmount,
			});
			if (r.ok) gameLog("trade", `Sold ${meta.name} for ${r.price} gp.`);
			else gameLog("status", `Cannot sell: ${r.reason}.`);
			void refreshMerchant();
			void pushTrade();
			pushChar();
		});
	},
	drink: (i) => {
		if (!storeSession || !sim) return;
		const r = buyDrink({ pc: sim.pc }, storeSession, i);
		if (r.ok) {
			gameLog("trade", `Bought a drink for ${r.price} gp.`);
			if (r.rumour) gameLog("story", `Rumour: ${r.rumour}.`);
		} else gameLog("status", `Cannot buy drink: ${r.reason}.`);
		void refreshMerchant();
		pushChar();
	},
	identify: (i) => {
		if (!storeSession || !sim) return;
		const entry = sim.pc.inv.items[i];
		const r = identifyItem({ pc: sim.pc }, storeSession, i);
		if (r.ok) gameLog("trade", `Identified ${entry?.resref} for ${r.price} gp.`);
		else gameLog("status", `Cannot identify: ${r.reason}.`);
		void refreshMerchant();
		void pushTrade();
		pushChar();
	},
	cure: (i) => {
		if (!storeSession || !sim) return;
		const r = buyCure({ pc: sim.pc }, storeSession, i);
		if (r.ok) {
			gameLog("trade", `Received a cure for ${r.price} gp.`);
			void castSpellNow(sim.game, sim.pc, r.resref, sim.pc).then((c) => {
				if (c.ok) {
					gameLog("combat", `${c.name} takes effect.`);
				}
				draw();
			});
		} else gameLog("status", `Cannot buy cure: ${r.reason}.`);
		void refreshMerchant();
		pushChar();
	},
	rest: (i) => {
		if (!storeSession || !sim) return;
		const r = restAtInn({ pc: sim.pc, party: sim.game.party }, storeSession, i);
		if (r.ok) gameLog("status", `Rested in the ${r.tier} room for ${r.price} gp.`);
		else gameLog("status", `Cannot rest: ${r.reason}.`);
		void refreshMerchant();
		pushParty();
		pushChar();
		draw();
	},
	donate: (amount) => {
		if (!storeSession || !sim) return;
		const r = donate(sim.game, storeSession, amount);
		if (r.ok)
			gameLog(
				"world",
				`Donated ${amount} gp${r.repGain ? ` (+${r.repGain / 10} reputation)` : ""}.`,
			);
		else gameLog("status", `Cannot donate: ${r.reason}.`);
		void refreshMerchant();
		pushChar();
	},
	close: () => {
		storeSession = null;
		merchant.set({ ...merchant.get(), open: false });
	},
});
el("open-store")?.addEventListener("click", () => void openStore("ribald3"));

// Spellbook cast: deliver the selected spell at the hovered creature (or self).
bindSpellHandlers({
	target: (resRef) => {
		if (!sim?.pc || !sim.game?.spellLoader) return;
		const cur = spells.get().pending;
		spells.set({ ...spells.get(), pending: cur === resRef ? null : resRef });
		gameLog("status", cur === resRef ? "Targeting cancelled." : "Select a target (Esc cancels).");
		draw();
	},
	cast: (resRef, onSelf) => {
		if (!sim?.pc || !sim.game?.spellLoader) return;
		const target = onSelf ? sim.pc : sim.hover && sim.hover !== sim.pc ? sim.hover : sim.pc;
		void castSpellNow(sim.game, sim.pc, resRef, target).then((r) => {
			if (r.ok) {
				gameLog(
					"combat",
					`${sim.pc.name || "You"} cast ${r.name} on ${target.name || target.scriptName || "self"}.`,
				);
				void pushSpells(); // reflect the spent memorized copy
			} else {
				gameLog("status", `Cannot cast: ${r.reason}.`);
			}
			draw();
		});
	},
});

// Overland world map (WMP). The demo ships no WMP, so openWorldMap tries the
// common resrefs and otherwise reports empty; setWorldMap lets a host/e2e
// supply a parsed map. Travel loads the selected area through the normal path.
// World-map MOS raster background (the overland map art), decoded once per
// mapResRef and drawn under the area nodes by WorldMapWindow.
let wmBitmap = null;
let wmBitmapFor = null;
async function ensureWorldMapBitmap(map) {
	const ref = map?.mapResRef;
	if (!ref || !game?.scheduler || wmBitmapFor === ref) return;
	wmBitmapFor = ref;
	wmBitmap = null;
	try {
		const bytes = await game.scheduler.getBytes(ref, TYPE_BY_EXT.mos);
		if (!bytes) return;
		const mos = await parseMos({ name: ref, bytes }, { compression: webCompression });
		const { width, height, rgba } = mos.decode();
		const cv = document.createElement("canvas");
		cv.width = width;
		cv.height = height;
		cv.getContext("2d").putImageData(
			new ImageData(new Uint8ClampedArray(rgba), width, height),
			0,
			0,
		);
		wmBitmap = cv;
	} catch {
		/* nodes-only fallback */
	}
}
async function openWorldMap() {
	worldmap.set({ ...worldmap.get(), open: true });
	if (worldmap.get().map || !game?.scheduler) return;
	for (const ref of ["worldmap", "wmap1", "wmp"]) {
		try {
			const bytes = await game.scheduler.getBytes(ref, TYPE_BY_EXT.wmp);
			if (!bytes) continue;
			const wmp = parseWmp({ name: ref, bytes });
			if (wmp.maps.length) {
				worldmap.set({ ...worldmap.get(), map: wmp.maps[0], selected: null });
				void ensureWorldMapBitmap(wmp.maps[0]);
				return;
			}
		} catch {
			/* try next */
		}
	}
}
async function travelTo(areaResRef, { encounterChance = 0.3 } = {}) {
	worldmap.set({ ...worldmap.get(), open: false });
	if (!areaResRef) return;
	// Overland travel advances the world clock (TRAVEL-02): WMP node
	// distance → hours (documented scale; default 8h without a map), so
	// day/night and schedules progress across the journey.
	const map = worldmap.get().map;
	let hours = 8;
	if (map && sim?.map?.id) {
		const key = (r) => (r ?? "").toUpperCase();
		const from = map.areas.find((a) => key(a.areaResRef) === key(sim.map.id));
		const to = map.areas.find((a) => key(a.areaResRef) === key(areaResRef));
		if (from && to) {
			hours = Math.max(1, Math.min(24, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 50)));
		}
	}
	if (sim?.game) {
		const t = sim.game.time;
		sim.game.gameTime += hours * t.hourSec * t.ticksPerSec;
		gameLog("world", `Travelled ${hours} hours to ${areaResRef}.`);
	}
	await loadArea(areaResRef);
	// Random travel encounter (TRAVEL-02): a chance the journey is ambushed.
	if (sim?.game && sim.map && (sim.game.rng?.() ?? Math.random()) < encounterChance) {
		const foes = spawnAmbush(sim.game, sim.map, 2);
		if (foes.length) {
			gameLog("world", "Ambushed! Hostile creatures attack the party.");
			pushParty();
			draw();
		}
	}
}
bindWorldMapHandlers({
	travel: (r) => void travelTo(r),
	close: () => worldmap.set({ ...worldmap.get(), open: false }),
});
el("open-worldmap")?.addEventListener("click", () => void openWorldMap());

// Cheats (dev scenario testing): teleport party to a clicked point, god mode
// (full HP each tick), instant heal, and unlock every door without a key.
let teleportMode = false;
let godMode = false;
el("cheat-teleport")?.addEventListener("click", () => {
	teleportMode = !teleportMode;
	gameLog("status", teleportMode ? "Click the map to teleport the party." : "Teleport cancelled.");
	draw();
});
el("cheat-god")?.addEventListener("click", (e) => {
	godMode = !godMode;
	e.currentTarget.classList.toggle("grb-cheat-on", godMode);
	gameLog("status", godMode ? "God mode on." : "God mode off.");
});
el("cheat-heal")?.addEventListener("click", () => {
	for (const a of sim?.game?.party ?? []) a.hp = a.hpMax;
	gameLog("status", "Party healed.");
	draw();
});
el("cheat-unlock")?.addEventListener("click", () => {
	for (const d of sim?.map?.doors ?? []) d.setDoorLocked(false);
	gameLog("status", "All doors unlocked.");
	draw();
});
el("cheat-gold")?.addEventListener("click", () => {
	if (!sim?.pc?.inv) return;
	sim.pc.inv.gold += 1000;
	gameLog("status", "+1000 gold.");
	void pushTrade();
	pushChar();
});
el("cheat-potion")?.addEventListener("click", () => {
	if (!sim?.pc?.inv) return;
	addItem(sim.pc.inv, makeStack({ resref: "POTN08", count: 1 }));
	gameLog("status", "Given a healing potion.");
	void pushTrade();
});
el("cheat-rest")?.addEventListener("click", () => {
	if (!sim?.game) return;
	for (const a of sim.game.party) a.movable?.stop?.();
	sim.game.restParty(); // heal + revive + recharge memorized spells
	gameLog("status", "The party rests: healed, revived, spells re-memorized.");
	void pushSpells();
	pushParty();
	pushChar();
	draw();
});
el("cheat-traps")?.addEventListener("click", () => {
	let n = 0;
	for (const ip of sim?.map?.infoPoints ?? []) {
		if (ip.trapped && !ip.trapDetected) {
			ip.trapDetected = 1;
			n++;
		}
	}
	gameLog("status", n ? `Detected ${n} trap(s).` : "No traps detected.");
	draw();
});
el("wait-6h")?.addEventListener("click", () => {
	if (!sim?.game) return;
	const t = sim.game.time;
	sim.game.gameTime += 6 * t.hourSec * t.ticksPerSec;
	gameLog(
		"world",
		`Time advances to hour ${Math.floor(((sim.game.gameTime / t.ticksPerSec) % t.daySec) / t.hourSec)}.`,
	);
	draw();
});

// Item hover tooltip: name + weight/value + a description line (the full
// detail stays on right-click / Shift+F10).
bindItemTip({
	show: (resref, x, y) => {
		void icons?.itemMeta(resref).then(async (meta) => {
			const lines = [`${meta.weight} lb · ${meta.price} gp`];
			const desc = await tlkStr(meta.descIdentified || meta.descUnidentified);
			if (desc) lines.push(desc.length > 90 ? `${desc.slice(0, 90)}…` : desc);
			itemTip.set({ show: true, x, y, name: meta.name, lines });
		});
	},
	hide: () => itemTip.set({ ...itemTip.get(), show: false }),
});

// Use a consumable: apply its ITM usage effects to the PC, consume a charge,
// and refresh the inventory projection (sim is the source of truth, rule 5).
bindItemUse({
	use: (resref) => {
		if (!sim?.pc || !game?.scheduler) return;
		void game.scheduler.getBytes(resref, TYPE_BY_EXT.itm).then((bytes) => {
			if (!bytes) return;
			const itm = parseItm({ name: resref, bytes });
			const idx = sim.pc.inv.items.findIndex(
				(e) => e.resref.toUpperCase() === resref.toUpperCase() && (e.location ?? -1) < 0,
			);
			if (idx < 0) return;
			const r = applyItemUsage(sim.game, sim.pc, itm);
			if (!r.ok) {
				gameLog("status", `Cannot use: ${r.reason}.`);
				return;
			}
			addCastFx(sim.pc.pos, false);
			const entry = sim.pc.inv.items[idx];
			entry.usages[0] = (entry.usages[0] || 1) - 1;
			if (entry.usages[0] <= 0) removeItem(sim.pc.inv, resref, 1);
			gameLog("combat", `Used ${resref}.`);
			itemDetail.set({ ...itemDetail.get(), open: false });
			void pushTrade();
			pushChar();
			draw();
		});
	},
});
if (bootParams.has("game")) {
	const area = bootParams.get("area")?.toUpperCase();
	boot(new HttpFilesystem(bootParams.get("game")), bootParams.get("game"), area);
}

areasEl.addEventListener("change", () => areasEl.value && loadArea(areasEl.value));

async function enableAutosave(filesystem, install) {
	try {
		install.saveKey = await saveInstallKey(filesystem);
		const save = await readSaveSlot(install.saveKey, 0);
		if (game === install && save) el("resume-autosave").hidden = false;
	} catch (error) {
		mainLogger.warning("SaveGame", "Autosave storage is unavailable: {}", error.message);
	}
}

el("resume-autosave").addEventListener("click", async () => {
	const install = game;
	const request = ++areaLoadId;
	const button = el("resume-autosave");
	button.disabled = true;
	try {
		status("Loading autosave…");
		await install.saveQueue.catch(() => {});
		const save = await readSaveSlot(install.saveKey, 0);
		if (!save) throw new Error("The autosave is unavailable");
		if (await loadCheckpoint(save, install, request)) gameLog("world", "Autosave loaded.");
	} catch (error) {
		if (game === install && request === areaLoadId) {
			status(`Autosave could not be loaded: ${error.message}`, true);
		}
	} finally {
		button.disabled = false;
	}
});

async function loadCheckpoint(save, install, request) {
	if (game !== install || request !== areaLoadId) return false;
	const checkpoint = openCampaignSave(save, { rng: createRng(SIM_SEED) });
	if (!install.areas.includes(checkpoint.currentArea)) {
		throw new Error(`${checkpoint.currentArea} is unavailable in this install`);
	}
	const prepared = await prepareAreaView(install.scheduler, checkpoint.currentArea);
	try {
		if (game !== install || request !== areaLoadId) return false;
		if (!(await startSim({ checkpoint, prepared, request }))) return false;
		el("walk").checked = true;
		return true;
	} finally {
		if (prepared.image !== bitmap) {
			prepared.image.close();
			for (const door of prepared.doors.values()) for (const cell of door.cells) cell.image.close();
		}
	}
}

function captureSession(session) {
	const world = session?.game;
	if (!session?.isCampaign) throw new Error("Start or resume a campaign before saving");
	// SaveGameIterator.cpp:453–547. The remaining GemRB eligibility
	// checks are pending. Capture validates the party is gathered.
	if (session.traveling || world.activeDialog || world.cutSceneMode || world.combatCounter) {
		throw new Error("Cannot save during travel, dialogue, a cutscene or combat");
	}
	return captureCampaignSave({
		game: world,
		areas: session.areas.values(),
		selectedParty: session.selectedParty,
		template: session.campaignTemplate,
	});
}

el("export-save").addEventListener("click", async () => {
	const session = sim;
	const install = game;
	try {
		const capture = captureSession(session);
		const area = session.map.id;
		await install.saveReady;
		if (!install.saveKey) throw new Error("Game installation could not be identified");
		const save = await packCampaignSave(capture, webCompression, session.savedArchive);
		const bytes = exportSaveFile(save, install.saveKey);
		const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
		const link = document.createElement("a");
		link.href = url;
		link.download = `BG2-${area}-save.zip`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	} catch (error) {
		if (sim === session) status(`Save export failed: ${error.message}`, true);
	}
});

const saveFileInput = /** @type {HTMLInputElement} */ (el("import-save-file"));
el("import-save").addEventListener("click", () => saveFileInput.click());
saveFileInput.addEventListener("change", async () => {
	const file = saveFileInput.files?.[0];
	saveFileInput.value = "";
	if (!file || !game) return;
	const install = game;
	const request = ++areaLoadId;
	try {
		status("Importing save…");
		await install.saveReady;
		const save = importSaveFile(new Uint8Array(await file.arrayBuffer()), install.saveKey);
		if (await loadCheckpoint(save, install, request)) gameLog("world", "Save imported.");
	} catch (error) {
		if (game === install && request === areaLoadId)
			status(`Save import failed: ${error.message}`, true);
	}
});

// Quick save / load (F2/F3) use save slot 1, mirroring the autosave (slot 0)
// path through the same capture/pack/checkpoint pipeline.
const QUICK_SLOT = 1;
async function quickSave() {
	if (!sim?.isCampaign || !sim.game?.onSaveGame) return;
	try {
		await sim.game.onSaveGame(QUICK_SLOT);
		gameLog("world", "Quick save.");
		el("quick-load").disabled = false;
	} catch (error) {
		status(`Quick save failed: ${error.message}`, true);
	}
}
async function quickLoad() {
	if (!game?.saveKey) return;
	const request = ++areaLoadId;
	try {
		status("Quick loading…");
		await game.saveReady;
		const save = await readSaveSlot(game.saveKey, QUICK_SLOT);
		if (!save) return status("No quick save yet.", true);
		if (await loadCheckpoint(save, game, request)) gameLog("world", "Quick save loaded.");
	} catch (error) {
		if (game && request === areaLoadId) status(`Quick load failed: ${error.message}`, true);
	}
}
el("quick-save")?.addEventListener("click", () => void quickSave());
el("quick-load")?.addEventListener("click", () => void quickLoad());
el("fallen-load")?.addEventListener("click", () => {
	el("fallen").hidden = true;
	void quickLoad();
});
el("fallen-restart")?.addEventListener("click", () => location.reload());

async function prepareAreaView(scheduler, name) {
	const area = await composeAreaView({ scheduler, name });
	const image = await createImageBitmap(
		new ImageData(area.canvas.data, area.canvas.width, area.canvas.height),
	);
	// Rasterize the open-variant door tiles (AreaView.doorArt, core/world/area.js).
	const doors = new Map();
	for (const d of area.doorArt ?? []) {
		let x0 = Infinity;
		let y0 = Infinity;
		let x1 = -Infinity;
		let y1 = -Infinity;
		const cells = [];
		for (const c of d.cells) {
			x0 = Math.min(x0, c.x);
			y0 = Math.min(y0, c.y);
			x1 = Math.max(x1, c.x);
			y1 = Math.max(y1, c.y);
			if (!c.secondary) continue; // no anim[1] → GemRB shows the baked primary tile
			cells.push({
				dx: c.x * TILE_SIZE,
				dy: c.y * TILE_SIZE,
				image: await createImageBitmap(
					// decodeTile rgba is a plain Uint8Array; ImageData needs a
					// Uint8ClampedArray (else the ctor falls to the dimensions
					// overload and rejects TILE_SIZE as ImageDataSettings).
					new ImageData(new Uint8ClampedArray(c.secondary), TILE_SIZE, TILE_SIZE),
				),
			});
		}
		doors.set(d.name, {
			closed: d.closed,
			cells,
			bbox: {
				x: x0 * TILE_SIZE,
				y: y0 * TILE_SIZE,
				w: (x1 - x0 + 1) * TILE_SIZE,
				h: (y1 - y0 + 1) * TILE_SIZE,
			},
		});
	}
	return { area, image, doors };
}

function displayArea(name, { area, image, doors = new Map() }, campaignStart = null) {
	screenFade = null; // a new area clears any lingering screen tint
	el("empty").hidden = true;
	el("ui").hidden = false;
	el("hint").hidden = false;
	el("load-error").hidden = true;
	areasEl.value = name;
	setChip({ area: name });
	pushParty();
	entities = area.entities;
	areaData = { ...area, campaignStart };
	el("entswrap").hidden = false;
	el("hlwrap").hidden = false;
	el("gridwrap").hidden = !area.searchmap;
	searchGrid = sim?.map.searchmap ?? (area.searchmap ? new Searchmap(area.searchmap) : null);
	el("walkwrap").hidden = !area.searchmap;
	if (!area.searchmap) el("walk").checked = false;
	bitmap?.close();
	bitmap = image;
	for (const d of doorArt.values()) for (const c of d.cells) c.image.close();
	doorArt = doors;
	areaLabel = `${name}: ${area.canvas.width}×${area.canvas.height}px`;
	const focus = sim?.pc.pos ?? campaignStart?.pos;
	if (focus) focusCamera(focus);
	else fit();
}

async function loadArea(name, campaignStart = null) {
	if (!game) return;
	const install = game;
	const request = ++areaLoadId;
	stopSim();
	mainLogger.message("UI", "area preview → {}", name);
	status(`Rendering ${name}…`);
	const t0 = platform.time.now();
	try {
		const prepared = await prepareAreaView(install.scheduler, name);
		if (game !== install || request !== areaLoadId) {
			prepared.image.close();
			return;
		}
		displayArea(name, prepared, campaignStart);
		status(
			`${areaLabel} — ${Math.round(platform.time.now() - t0)} ms` +
				(prepared.area.searchmap ? " · walk sim available" : ""),
		);
		gameLog("world", `You enter ${name}.`);
		if (el("walk").checked) startSim();
	} catch (err) {
		if (game === install && request === areaLoadId) status(`${name}: ${err.message}`, true);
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

function focusCamera(pos) {
	const { width, height } = view.getBoundingClientRect();
	// Host viewport policy: show the arrival room plus its surroundings —
	// a wider establishing view than a single room (user: initial zoom was
	// too close). ~1.4× farther out than the old 520×340 framing.
	const scale = Math.min(width / 720, height / 460);
	if (scale <= 0) return;
	camera.scale = scale;
	camera.tx = width / 2 - pos.x * scale;
	camera.ty = height / 2 - pos.y * scale;
	draw();
}

/** Run one overlay draw layer, isolated: a throw in one layer logs once and
 *  skips that layer only, so every overlay toggle stays independently live. */
const layerErrors = new Set();
function layer(name, run) {
	try {
		run();
	} catch (err) {
		const key = `${name}:${err.message}`;
		if (!layerErrors.has(key)) {
			layerErrors.add(key);
			mainLogger.error(`draw layer ${name}: ${err.stack || err}`);
		}
	}
}

// Terrain fog-of-war overlay (FogRenderer::DrawFog, FogRenderer.cpp:60–80):
// a searchmap-resolution canvas rebuilt only when map.fogVersion changes —
// unexplored cells opaque black, explored-but-unseen shrouded, visible clear.
let fogCanvas = null;
let fogSeen = -1;
function refreshFogOverlay() {
	const sm = sim?.map?.searchmap;
	if (!sim?.map?.fogEnabled || !sm) {
		fogCanvas = null;
		fogSeen = -1;
		return;
	}
	if (fogCanvas && fogSeen === sim.map.fogVersion) return;
	if (!fogCanvas || fogCanvas.width !== sm.width || fogCanvas.height !== sm.height) {
		fogCanvas = document.createElement("canvas");
		fogCanvas.width = sm.width;
		fogCanvas.height = sm.height;
	}
	const fctx = fogCanvas.getContext("2d");
	const img = fctx.createImageData(sm.width, sm.height);
	const d = img.data;
	const vis = sim.map.visibleCells;
	const exp = sim.map.exploredCells;
	const n = sm.width * sm.height;
	for (let i = 0; i < n; i++) {
		const o = i * 4;
		d[o] = 0;
		d[o + 1] = 0;
		d[o + 2] = 0;
		d[o + 3] = vis.has(i) ? 0 : exp.has(i) ? 120 : 255;
	}
	fctx.putImageData(img, 0, 0);
	fogSeen = sim.map.fogVersion;
}
function drawFog(ctx) {
	refreshFogOverlay();
	if (!fogCanvas || !bitmap) return;
	ctx.imageSmoothingEnabled = false;
	ctx.drawImage(fogCanvas, 0, 0, bitmap.width, bitmap.height);
}

function draw() {
	const dpr = window.devicePixelRatio || 1;
	const rect = view.getBoundingClientRect();
	if (
		view.width !== Math.round(rect.width * dpr) ||
		view.height !== Math.round(rect.height * dpr)
	) {
		view.width = Math.round(rect.width * dpr);
		view.height = Math.round(rect.height * dpr);
	}
	// follow-party: keep the leader centered as the world moves
	if (el("cam-follow")?.checked && sim?.pc?.pos) {
		camera.tx = rect.width / 2 - sim.pc.pos.x * camera.scale;
		camera.ty = rect.height / 2 - sim.pc.pos.y * camera.scale;
	}
	const sh = shakeOffset();
	camera.tx += sh.x;
	camera.ty += sh.y;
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
		// Door open-variant art (AreaView.doorArt) — part of the area art
		// pass, never a debug overlay: GemRB draws overlay 0 (which holds the
		// door cells) as part of Map::DrawMap before any sprite (Map.cpp:977).
		layer("doors", () => drawDoors(ctx));
		// GemRB terrain fog (FogRenderer::DrawFog): unexplored opaque, explored
		// -but-unseen shrouded, visible clear. Drawn over the art, under sprites.
		layer("fog", () => drawFog(ctx));
		// Canvas z-order law (docs/engine/decisions.md): area art → world
		// overlays (grid) → sprites → system overlays (paths, rings, labels)
		// → ARE debug overlay. All system text/polygons draw above sprites
		// and below the DOM HUD; DOM text (overhead popups) is above all.
		// Each overlay layer is isolated: a bug in one must not blank the
		// others (the toggles are independent features by design).
		layer("grid", () => drawGrid(ctx, rect));
		layer("sim", () => sim && drawSim(ctx));
		layer("entities", () => entities && el("ents").checked && drawEntities(ctx));
		layer("focus", () => drawFocus(ctx));
		layer("castfx", () => drawCastFx(ctx));
		layer("projectiles", () => drawProjectiles(ctx));
		layer("traps", () => drawTraps(ctx));
		layer("ambient", () => drawAmbient(ctx));
		layer("tint", () => drawTint(ctx));
		layer("screenfade", () => drawScreenFade(ctx));
		layer("vignette", () => drawVignette(ctx));
	}
	pushPopups(); // project the frame actually painted by drawSim
	camera.tx -= sh.x;
	camera.ty -= sh.y;
}

// ------------------------------------------------------------- door art

/**
 * Open-state/lock mirror for the renderer, from the sim where one runs
 * (authoritative) or the raw ARE flags in the preview (DOOR_OPEN 1 /
 * DOOR_LOCKED 2, Door.h:18–19 — TileMap::AddDoor copies the Flags dword
 * verbatim, TileMap.cpp:54–65, so a DOOR_OPEN door boots open,
 * AREImporter.cpp:1627–1631).
 * @returns {{open: boolean, locked: boolean}|null}
 */
function doorState(shortName) {
	if (sim) {
		const d = sim.map.doors.find((x) => (x.name ?? "").toUpperCase() === shortName);
		if (d) return { open: d.isDoorOpen(), locked: d.isLocked() };
	}
	const b = entities?.doors?.find((x) => (x.shortName ?? "").toUpperCase() === shortName);
	return b ? { open: (b.flags & 1) !== 0, locked: (b.flags & 2) !== 0 } : null;
}

/**
 * Door open-variant tiles. Door::ToggleTiles sets
 * `tileIndex = State ? !closedIndex : closedIndex` on the door's overlay-0
 * cells (Scriptable/Door.cpp:103–124), and tileIndex 1 selects the secondary
 * frame run (Tile.h:18–50; WEDImporter.cpp:104–132); our floor bake is the
 * primary (anim[0]) run — on BG2's typical DoorClosed=1 doors that run is
 * the OPEN doorway, so the secondary (closed-door art) blits over it while
 * the door is closed (empirically pinned, specs/doors.md §14). Net law:
 * blit iff `isDoorOpen() !== closed`.
 */
function drawDoors(ctx) {
	for (const [name, art] of doorArt) {
		const st = doorState(name);
		if (!st) continue;
		// Tile::GetAnimation() → anim[1] iff ToggleTiles wrote tileIndex 1,
		// and state = State ? !closedIndex : closedIndex (Door.cpp:103–124),
		// i.e. the open variant shows exactly when open !== closed.
		if (st.open === art.closed) continue; // tileIndex 0 → baked primary shows
		for (const c of art.cells) ctx.drawImage(c.image, c.dx, c.dy);
	}
}

// --------------------------------------------------------------- grid dots

// Subtle dots at the PASSABLE searchmap cells — the 16×12 px grid the
// pathfinder and actor footprints actually live on (Region.h:88–90 via
// SEARCHMAP_TILE_*; GemRB reads the same array in PathFinder.cpp). Base
// terrain only: actor stamps (current[]) must not leak into the picture.
// Only useful when the view is room-scaled; it fades out gradually as zoom
// drops and never draws when the whole map fits the viewport.
function drawGrid(ctx, rect) {
	if (!searchGrid || !el("grid").checked || !bitmap) return;
	const s = camera.scale;
	const W = SEARCHMAP_TILE_WIDTH;
	const H = SEARCHMAP_TILE_HEIGHT;
	if (bitmap.width * s <= rect.width && bitmap.height * s <= rect.height) return; // whole map fits: skip
	// Density fade: the grid only makes sense at room scale — one or two rooms
	// filling the viewport (GemRB cell spacing ≥ ~38 screen px, zoom ≥ 2.4×).
	// It fades out linearly between there and 1.2× zoom and is gone below.
	const spacing = W * s;
	const alpha = Math.max(0, Math.min(1, (spacing - 19) / 19)) * 0.34;
	if (alpha < 0.015) return;
	const g = searchGrid;
	const cx0 = Math.max(0, Math.floor(-camera.tx / s / W));
	const cx1 = Math.min(g.width - 1, Math.ceil((rect.width - camera.tx) / s / W));
	const cy0 = Math.max(0, Math.floor(-camera.ty / s / H));
	const cy1 = Math.min(g.height - 1, Math.ceil((rect.height - camera.ty) / s / H));
	const r = 1.1 / s; // ≈1 screen px in world units
	ctx.fillStyle = `rgba(255,255,255,${alpha})`;
	for (let cy = cy0; cy <= cy1; cy++) {
		for (let cx = cx0; cx <= cx1; cx++) {
			if (!(g.base[cy * g.width + cx] & PATH_MAP_FLAGS.PASSABLE)) continue;
			ctx.fillRect(cx * W + W / 2 - r, cy * H + H / 2 - r, 2 * r, 2 * r);
		}
	}
}

// ------------------------------------------------------------- entity overlay

// ARE coordinates share the tilemap pixel grid (64 px tiles), so markers go
// straight onto the world space. Sizes divide out camera.scale so strokes and
// labels keep a constant screen size. Ground items have no position of their
// own (they hang off container piles), so they are not drawn.
function drawEntities(ctx) {
	const k = 1 / camera.scale; // screen-constant factor
	// HUD highlight filters (#hl-*): each ARE entity group has its own toggle;
	// entrances/information-point destinations count as portals, trigger
	// regions and spawn circles as areas, animations as actors.
	const hl = (group) => el(`hl-${group}`).checked;
	ctx.save();
	ctx.globalAlpha = 0.8; // let the world art read through the debug overlay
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
		if (!hl(ip.destination ? "portals" : "areas")) continue;
		stroke(ip.destination ? "#00c8ff" : "#ffb000");
		poly(ip.polygon, ip.bbox.x, ip.bbox.y, ip.bbox.w, ip.bbox.h);
		label(ip.name || ip.destination, ip.bbox.x, ip.bbox.y);
	}
	for (const c of entities.containers) {
		if (!hl("chests")) continue;
		// Chest color law (round 85, same law as doors): locked red, openable
		// orange (GemRB has no "open" state on containers — ARE flags bit 0
		// CONT_LOCKED, see sim/containers.js:15).
		const locked =
			sim?.map.containers.find((x) => x.name === c.name)?.isLocked() ?? ((c.flags ?? 0) & 1) !== 0;
		stroke(locked ? "#ff3030" : "#ffb000");
		poly(c.polygon, c.bbox.x, c.bbox.y, c.bbox.w, c.bbox.h);
		label(`${c.name}${c.itemCount ? ` ×${c.itemCount}` : ""}`, c.pos.x, c.pos.y);
	}
	for (const [name, art] of doorArt) {
		if (!hl("doors")) continue;
		// Door color law (round 85): open = green, openable closed = orange,
		// locked (DOOR_LOCKED 2, Door.h:19 — key-locked or unopenable) = red.
		// Shape = the door's overlay-0 art bbox (the same cells
		// Door::ToggleTiles flips, Scriptable/Door.cpp:103–124).
		const st = doorState(name);
		stroke(st?.locked ? "#ff3030" : st?.open ? "#40ff80" : "#ffb000");
		ctx.strokeRect(art.bbox.x, art.bbox.y, art.bbox.w, art.bbox.h);
		label(name, art.bbox.x, art.bbox.y);
	}
	for (const s of entities.spawns) {
		if (!hl("areas")) continue;
		stroke("#ff4040");
		// Clamp the spawn radius: otherWalkDistance can be huge and drew
		// screen-spanning circles that read as stray lines over the world art.
		const r = Math.min(Math.max(8, s.otherWalkDistance ?? 8), 48);
		ctx.beginPath();
		ctx.arc(s.pos.x, s.pos.y, r, 0, Math.PI * 2);
		ctx.stroke();
		label(`${s.name} (${s.enabled ? "on" : "off"})`, s.pos.x, s.pos.y);
	}
	for (const e of entities.entrances) {
		if (!hl("portals")) continue;
		stroke("#ffffff");
		cross(e.pos.x, e.pos.y, 6 * k);
		label(e.name, e.pos.x, e.pos.y);
	}
	for (const a of entities.actors) {
		if (!hl("actors")) continue;
		if (sim && sim.map.fogEnabled && sim.map.searchmap && !sim.map.isVisible(a.pos)) continue;
		stroke("#ff40ff");
		cross(a.pos.x, a.pos.y, 6 * k);
		// hovered actor's name lives in the chip; don't duplicate it here
		if (a !== sim?.hover) label(a.name || a.creResRef, a.pos.x, a.pos.y);
	}
	for (const an of entities.animations) {
		if (!hl("actors")) continue;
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
const REGEN_TICKS = 30; // host-only PC regeneration: 1 HP / 30 ticks (frame-loop seam note)
const SIM_SEED = 0xc0ffee; // any fixed seed: sim must be reproducible

/** @type {{ x: number, y: number }|null} walk order given before boot finished */
let pendingWalk = null;
let simGen = 0; // invalidates in-flight async boots when the toggle flips

/**
 * @typedef {{
 *   game: Game, map: AreaMap, pc: Scriptable, selectedParty: Set<Scriptable>, booted: any,
 *   areas: Map<string, Awaited<ReturnType<typeof bootArea>>>,
 *   traveling: boolean, travelRegion: ReturnType<AreaMap["findTravelTarget"]>,
 *   gatherRegion: ReturnType<AreaMap["findTravelTarget"]>,
 *   raf: number, last: number, acc: number, face: number
 * }} Sim
 */

async function startSim(resume = null) {
	const install = game;
	if (!resume) stopSim();
	const gen = ++simGen;
	const campaignStart = resume ? null : areaData?.campaignStart;
	const sr = resume ? resume.prepared.area.searchmap : areaData?.searchmap;
	if (!sr) {
		if (resume) throw new Error("The saved area has no searchmap");
		el("walk").checked = false;
		return;
	}
	if (!resume) status(`${areaLabel} — booting area scripts…`);
	const grid = new Searchmap(sr);
	// KEY ids → numeric opcodes, exactly like GemRB loads TRIGGER.ids /
	// ACTION.ids at startup. OBJECT.ids feeds ParseText's GetIdsValue for
	// dialog text selectors (NearestEnemyOf(…), Player1). Missing ids fall
	// back to empty text, so the sim still runs (unbound opcodes just no-op).
	const [triggerIdsText, actionIdsText, objectIdsText, instantIdsText, actSleepIdsText] =
		await Promise.all([
			install.scheduler.getText("TRIGGER", TYPE_BY_EXT.ids).catch(() => ""),
			install.scheduler.getText("ACTION", TYPE_BY_EXT.ids).catch(() => ""),
			install.scheduler.getText("OBJECT", TYPE_BY_EXT.ids).catch(() => ""),
			install.scheduler.getText("INSTANT", TYPE_BY_EXT.ids).catch(() => ""),
			install.scheduler.getText("ACTSLEEP", TYPE_BY_EXT.ids).catch(() => ""),
		]);
	// Thieving tables, loaded once per area boot (GemRB loads them lazily in
	// Core::Bootstrap — Interface.cpp:138–164 ability tables,
	// DisplayMessage.cpp:45–75 STRINGS.2DA, Inventory SLOTTYPE). Missing
	// tables degrade gracefully inside prepareThievingTables. ITEMTYPE.2DA
	// (InitItemTypes, Interface.cpp:2676–2700) is vendored from GemRB's
	// unhardcoded/ tables — GemRB's loader requires it, so it is required
	// here too (equip.js header).
	const twoDa = (n) =>
		install.scheduler
			.getBytes(n, TYPE_BY_EXT["2da"])
			.then((b) => parse2da(new TextDecoder().decode(b), n))
			.catch(() => null);
	const [strmod, strmodex, xpbonus, strings2da, slottype, itemtype] = await Promise.all([
		twoDa("STRMOD"),
		twoDa("STRMODEX"),
		twoDa("XPBONUS"),
		twoDa("STRINGS"),
		twoDa("SLOTTYPE"),
		twoDa("ITEMTYPE"),
	]);
	const scriptRegistry = buildScriptRegistry({
		triggerIdsText,
		actionIdsText,
		objectIdsText,
		instantIdsText,
		actSleepIdsText,
	});
	// Typed IDS tables the opcode prototypes reference (missingIdsTables —
	// law: ParseText.cpp:55–79 GetIdsValue → :30–53 LoadSymbol). GemRB loads
	// them lazily per name; a missing table logs ERROR "Missing IDS file {}
	// for symbol {}!" and yields −1 (ParseText.cpp:43–45). The demo ships
	// boolean.ids ("0 FALSE 1 TRUE"), and `SetInterrupt(FALSE)` in the real
	// AR0603 script text needs it — without the table FALSE parses −1, and a
	// nonzero int0 **enables** interrupts (Actions.cpp:6777), inverting the
	// opcode's meaning. Load every referenced table the disc ships.
	for (const table of missingIdsTables(scriptRegistry)) {
		const text = await install.scheduler
			.getText(table.toUpperCase(), TYPE_BY_EXT.ids)
			.catch(() => "");
		if (text) scriptRegistry.idsTables.set(table, parseIds(text, `${table}.ids`));
	}
	let campaignTemplate = resume?.checkpoint.campaign ?? null;
	if (campaignStart) {
		// GAMImporter.cpp:191–196 loads persistent NPCs from the campaign
		// template. Explicit area previews use only the ARE placements.
		try {
			const bytes = await install.scheduler.getBytes("BALDUR", TYPE_BY_EXT.gam);
			if (bytes) {
				campaignTemplate = parseGam({ name: "BALDUR.GAM", bytes });
			} else {
				mainLogger.warning("Game", "BALDUR.GAM unavailable; campaign NPC roster is empty");
			}
		} catch (error) {
			mainLogger.warning("Game", "Could not load the campaign NPC roster: {}", error.message);
		}
	}
	if (gen !== simGen || game !== install || (resume && resume.request !== areaLoadId)) return false;
	const g =
		resume?.checkpoint.game ??
		new Game({
			rng: createRng(SIM_SEED),
			scriptRegistry,
			campaignRoster: campaignTemplate?.npcs,
			controlStatus: campaignTemplate?.controlStatus,
			cutscenesEnabled: Boolean(campaignStart),
		});
	g.scriptRegistry = scriptRegistry;
	// FeedbackLevel (Interface.h:697) defaults to 0 — engine-faithful
	// silence. DOCUMENTED DEVIATION: this host raises it to
	// FT_ACTIONS|FT_MISC so thieving feedback (lockpicked/bashed/pickpocket
	// lines, DisplayMsgAtLocation FT_MISC/FT_ANY) reaches the log;
	// docs/engine/decisions.md carries the entry.
	g.feedbackLevel = FT_ACTIONS | FT_MISC;
	// DOCUMENTED DEVIATION (host policy — rule 5: host is view, may
	// configure): the engine fallback for the "Subtitles" engine var is OFF
	// (GSUtils.cpp:473 `Get("Subtitles", 0)`), but BG2 ships that var ON via
	// its initvar table (the demo disc carries no initvar.2da, so the
	// fallback would mute a feature the retail game enables). The web host
	// turns subtitles on; the sim default stays false — Node parity.
	g.subtitles = true;
	// Dialog/journal text resolves through game.tlk (dialog.js resolveText);
	// the TLK is loaded from the install root above, outside the KEY, so the
	// host injects it — same adapter pattern as the scheduler.
	g.tlk = install.tlk;
	let booted = null;
	try {
		const opts = { scheduler: install.scheduler, searchmap: grid, log: (m) => g.log.push(m) };
		booted = resume
			? await resume.checkpoint.loadCurrentArea({ ...opts, compression: webCompression })
			: await bootArea({ ...opts, game: g, areaResRef: areasEl.value });
	} catch (err) {
		if (resume) throw err;
		if (gen === simGen) {
			el("walk").checked = false;
			status(`${areaLabel} — area scripts failed: ${err.message}`, true);
		}
		return;
	}
	g.chargenTables = await loadChargenTables(g.tableLoader);
	if (gen !== simGen || game !== install || (resume && resume.request !== areaLoadId)) return false;
	const map = booted.map;
	let pc = g.party[0];
	if (!resume) {
		// The click-to-walk player character: a scriptless party member on top
		// of the scripted world (sprite anims + savegame party land later). Its
		// look and numbers are pseudo-randomized per run by chargen.js rolled on
		// the game RNG stream (user request: "default character / pseudorandomized
		// look/stats") — see packages/sim/src/chargen.js for the BG2 shape and the
		// deviations (no CharGen.py, no CONMOD).
		pc = new Scriptable({ type: TYPE.ACTOR, scriptName: "pc" });
		pc.isPC = true;
		pc.allegiance = EA.PC; // Actions.cpp:3113, the party-join allegiance
		// Level-up numbers come from the disc tables when present — THAC0.2da,
		// hpclass→HPWAR/HPWIZ/HPROC-style tables, strtgold.2da (the LUCommon +
		// CharGenEnd law, sim/levelup.js). g.tableLoader exists by now: bootArea
		// ran above. `game.chargen` keeps the roll so the UI "New hero" button
		// rerolls this PC in place; `game.chargenTables` caches the loader pass.
		const gen0 = makeDefaultPC({ rng: g.rng, tables: g.chargenTables });
		g.chargen = gen0;
		applyChargen(pc, gen0);
		// PC stat table (sim/stats.js StatTable — the Modified[] recomputed every
		// tick by map.js updateEffects): the AC law reads it (ArmorClass::RefreshTotal,
		// CombatInfo.cpp:88–94; combat.js attackRoll), and equipping blocks write
		// into it through the fx queue (sim/equip-effects.js → OpcodeStatMods).
		// Natural armor goes in as the base (Actor::SetNatural → BaseStats[IE_ARMORCLASS],
		// CombatInfo.cpp:106–114); gemrb builds the whole table from the CRE at
		// import — deviation: we seed only AC, every other line still lives on the
		// legacy host fields the UI already reads.
		pc.stats = new StatTable();
		pc.stats.setBase(STAT.AC, gen0.ac);
		pc.stats.setBase(STAT.XP, gen0.xp);
		pc.stats.setBase(STAT.WIS, gen0.stats.wisdom);
		pc.stats.setBase(STAT.VISUALRANGE, 28); // CREImporter.cpp:827, standard visual range
		// MOVEMENTRATE must be seeded once a stats table exists: movable.js
		// speed() prefers stats.getStat over the legacy actor.movementRate
		// fallback (Actor.cpp:403–427), and an unset base reads 0 → frozen
		// player (caught by the walking e2e). Same seed as area-boot.js:300;
		// real value comes from moverate.2da keyed by animId (phase-6).
		pc.stats.setBase(STAT.MOVEMENTRATE, 9);
		// Party inventory (makeInventory → {items, gold} — packages/sim/src/
		// inventory.js): stacks are engine-shaped entries ({resref, usages…}),
		// gold is the party pool steal events pay into. The host places the
		// model on the PC; every mutation goes through inventory.js.
		// pc.inv + the starting kit are created by applyChargen above (makeStack/
		// addItem — packages/sim/src/inventory.js); gold is the party pool steal
		// events pay into. The host places the model on the PC; every mutation
		// goes through inventory.js.
		// An explicit preview uses the first entrance or CENTER as a host
		// convenience (Map.cpp:258–338 supplies the entrance offset). The fresh
		// campaign start is an absolute point (Game.cpp:393–431).
		const bootEntrance = map.entrances[0] ?? null;
		const placement =
			campaignStart ??
			resolveEntrancePlacement(map, {
				entrance: bootEntrance,
				direction: bootEntrance ? 0 : ADIRF.CENTER,
				widthPx: grid.width * SEARCHMAP_TILE_WIDTH,
				heightPx: grid.height * SEARCHMAP_TILE_HEIGHT,
				log: (level, msg, ...args) =>
					mainLogger.log(
						level === "ERROR" ? LOG_LEVEL.ERROR : LOG_LEVEL.WARNING,
						"Map",
						msg,
						...args,
					),
			});
		pc.pos = campaignStart
			? { ...placement.pos }
			: snapToWalkable(map, placement.pos, (level, msg, ...args) =>
					mainLogger.log(
						level === "ERROR" ? LOG_LEVEL.ERROR : LOG_LEVEL.WARNING,
						"Map",
						msg,
						...args,
					),
				);
		pc.oldPos = { ...pc.pos };
		if (placement.face >= 0) pc.facing = placement.face;
		pc.movementRate = 15; // BG2 human: StepTime 566 / (1500/15) = 11.32 px/tick
		pc.circleSize = 1;
		pc.movable = new Movable({ actor: pc, map });
		map.addActor(pc, g); // stamps the searchmap (Map::AddActor → BlockSearchMapFor)
		g.party.push(pc); // Player1/Protagonist selectors resolve through party[]
	}
	// NOTE: the character-window snapshot push happens once `sim` exists
	// (bindTradeUi site below); pushChar reads sim.pc, so it must not run here.
	// Off-screen scripts: the real mechanism is Map::SetPriority
	// (Map.cpp:2395–2430) + Actor::HibernateIfAble (Actor.cpp:8360–8387) —
	// an idle actor hibernates to Priority::Display and runs NO scripts
	// until something wakes it; non-hibernating off-screen actors still get
	// every-3-tick full passes (ForceScriptCheck, Actor.cpp:8389–8397) and
	// on-screen+explored ones every tick (Scriptable.cpp:224–238), with the
	// 16-tick stagger (Scriptable.cpp:189, ported in scriptable.js) spreading
	// the cost. The full hibernate state machine is not ported; the viewer's
	// stand-in is screen containment with a 128 px margin, so actors a hair
	// off the edge keep ticking and the party never sees stutter at the
	// boundary.
	const offscreenGrace = new WeakMap();
	map.runModeFor = (a) => {
		if (a.isPC || g.party.includes(a)) return "run"; // the party always ticks
		// Actor.cpp:8373–8382 keeps an actor with work out of hibernation.
		if (a.currentAction || a.actionQueue.length || a.waitCounter || a.movable?.inMove) {
			offscreenGrace.set(a, a.ticks + STAGGER_TICKS);
			return "run";
		}
		// Approximate ForceScriptCheck (Actor.cpp:8389–8397) with one
		// stagger after work ends. A finished leg can set the variable
		// that starts the next one when the actor has left the viewport.
		if (a.ticks <= (offscreenGrace.get(a) ?? -1)) return "run";
		const sx = a.pos.x * camera.scale + camera.tx;
		const sy = a.pos.y * camera.scale + camera.ty;
		return sx > -128 && sx < view.clientWidth + 128 && sy > -128 && sy < view.clientHeight + 128
			? "run"
			: "display"; // animate, but no scripts/movement (BG2 off-screen idle)
	};
	// Equipment law context (packages/sim/src/equip.js): the ITEMTYPE.2DA
	// slotmatrix × SLOTTYPE per-slot facts. ITEMTYPE is vendored, so the
	// matrix must exist for the equip path to be offered at all; SLOTTYPE
	// rides the demo disc. deriveSlotTypes reads the row-name domain
	// (Interface.cpp:2740–2743): col 0 masks, col 4 EFFECT bands (MAGIC skip
	// at Inventory.cpp:636, the backpack band at :638–640, the hand slots of
	// the WhyCantEquip gate at :2017–2062). Col 5 FLAGS is NOT a slot gate —
	// bit 0 is stealability only (FindStealableItem, Inventory.cpp:2108);
	// the round-77 "equipping any items doesn't work" bug was exactly a
	// FLAGS-bit0 existence gate rejecting armor/belt/boots/cloak/helmet.
	const equipCtx = slottype
		? (() => {
				const { slotTypes, slotEffect, packSlot, handSlot } = deriveSlotTypes(slottype);
				const matrix = itemtype ? buildSlotMatrix(itemtype) : [];
				// Real slot tooltips over the slots.js fallbacks (col 3 =
				// tooltip strref; tlkStr is the async dialog.tlk cache seam).
				for (const [row, cols] of slottype.rows) {
					const strref = Number(cols[3]);
					if (strref > 0) void tlkStr(strref).then((s) => setSlotLabel(Number(row), s));
				}
				/** resref → parsed ITM facts, resolved once per resref: the
				 * header 0x1c itemType plus the equipping feature block
				 * (ITMImporter.cpp:185–188/245–252, core itm.js).
				 * Missing/failed items report -1 and never equip (unknown type
				 * fails CanEquipMask like GemRB's WrongItemType, :2948). */
				const itmCache = new Map();
				const itemFor = (resref) => {
					let entry = itmCache.get(resref);
					if (!entry) {
						entry = {
							itemType: -1,
							flags: 0,
							enchantment: 0,
							equippingEffects: [],
							weapon: null,
							ready: null,
						};
						entry.ready = install.scheduler
							.getBytes(resref, TYPE_BY_EXT.itm)
							.then((bytes) => {
								const itm = parseItm({ name: resref, bytes });
								entry.itemType = itm.itemType;
								// ITM header flags dword (core itm.js): the two-
								// handed / not-for-off-hand bits the WhyCantEquip
								// hand gate reads (Item.h:30/45 via our ctx;
								// deviation note in equip.js — upstream's auto
								// loop sees CREItem.Flags, Inventory.h:89/101).
								entry.flags = itm.flags ?? 0;
								entry.enchantment = itm.enchantment ?? 0;
								entry.equippingEffects = itm.equippingEffects ?? [];
								// The melee extended header the combat rolls with
								// (Item::GetWeaponHeaderNumber, Item.cpp:119–138).
								entry.weapon = findWeaponExtHeader(itm);
							})
							.catch(() => {}); // stays -1: never equippable
						itmCache.set(resref, entry);
					}
					return entry;
				};
				const itemTypeOf = (resref) => itemFor(resref).itemType;
				return {
					inv: pc.inv,
					slotTypes,
					slotEffect,
					packSlot,
					handSlot,
					matrix,
					itemTypeOf,
					itemFlagsOf: (resref) => itemFor(resref).flags,
					itemFor, // equipping-block source for the equip handler
				};
			})()
		: null;
	if (resume) stopSim();
	// Fog default from the dev toggle (off by default); compute sight if enabled.
	map.fogEnabled = el("hl-fog")?.checked ?? false;
	map._fogKey = "";
	map.updateFog(g);
	sim = {
		game: g,
		map,
		pc,
		selectedParty: resume ? booted.selectedParty : new Set([pc]),
		booted,
		isCampaign: Boolean(resume || campaignStart),
		campaignTemplate,
		savedArchive: resume?.checkpoint.archive ?? null,
		// In-memory area swap-out adapter (Game.cpp:745–783). The game
		// keeps one resident map; previews still start an independent session.
		areas: new Map([[map.id, booted]]),
		traveling: false,
		scriptedTravel: new Map(),
		travelRegion: null,
		gatherRegion: null,
		// Thieving law tables (packages/sim/src/thieving.js): STRMOD/STRMODEX
		// bash bonuses, XPBONUS shares, STRINGS.2DA HC→game-strref resolver,
		// SLOTTYPE equip layout (steal-slot search).
		thieving: prepareThievingTables({ strmod, strmodex, xpbonus, strings: strings2da, slottype }),
		// Equip law context (equip.js) — {inv, slotTypes, slotEffect,
		// packSlot, handSlot, matrix, itemTypeOf, itemFlagsOf} or null when
		// SLOTTYPE is missing.
		equip: equipCtx,
		// PC endurance clock (host deviation, decisions.md 2026-11-08): GemRB
		// heals through spells/rest only; our walk-sim has no rest screen, so
		// the viewer regenerates 1 HP every REGEN_TICKS and revives the fallen
		// PC a few seconds after IF_REALLYDIED — a dead demo PC would be a
		// dead-end demo. Documented as a deviation, not engine behavior.
		regen: { tick: 0, deadTicks: 0 },
		raf: 0,
		last: 0,
		acc: 0,
		face: 0,
		paused: false,
		spellHits: [],
		audio: createGameAudio(install.scheduler),
	};
	setChip({ ready: true, paused: sim.paused });
	const liveSession = sim;
	g.onScriptedAreaTransfer = (transfer) => {
		if (sim !== liveSession) return false;
		liveSession.scriptedTravel.set(transfer.actor, transfer);
		return true;
	};
	if (resume) {
		displayArea(map.id, resume.prepared);
		sim.travelRegion = findTravelForParty(sim)?.region ?? null;
	}
	el("export-save").disabled = !sim.isCampaign;
	el("quick-save").disabled = !sim.isCampaign;
	el("quick-load").disabled = !sim.isCampaign;
	if (sim.isCampaign) {
		const session = sim;
		g.onSaveGame = (slot) => {
			const snapshot = captureSession(session);
			// Capture above before the script continues. Serialize and commit
			// in order so two requests for the same slot cannot race.
			const job = install.saveQueue
				.catch(() => {})
				.then(async () => {
					await install.saveReady;
					if (!install.saveKey) throw new Error("Browser save storage is unavailable");
					const save = await packCampaignSave(snapshot, webCompression, session.savedArchive);
					await writeSaveSlot(install.saveKey, slot, save);
					if (slot === 0 && game === install) {
						el("resume-autosave").hidden = false;
						if (sim === session) gameLog("world", "Autosave created.");
					}
				});
			install.saveQueue = job;
			return job;
		};
	}
	const session = sim;
	const hitAnimations = new Map();
	g.onSpellHit = ({ map: hitMap, pos, resref, zOffset }) => {
		if (!hitAnimations.has(resref)) {
			hitAnimations.set(
				resref,
				loadSpellHit(install.scheduler, resref).catch((error) => {
					mainLogger.warning("Sprite", "Spell hit {} could not load: {}", resref, error.message);
					return null;
				}),
			);
		}
		void hitAnimations.get(resref).then((animation) => {
			if (animation && sim === session && session.map === hitMap) {
				session.spellHits.push({ ...animation, pos, zOffset, start: platform.time.now() });
			}
		});
	};
	g.onPlaySound = session.audio.play;
	// Scripted conversations take over the screen exactly as BG2 does:
	// DialogHandler::InitDialog (DialogHandler.cpp:48–127) opens the dialog
	// UI for ANY conversation — however it started — and sets DF_IN_DIALOG.
	// Our panel was only opened by startTalk(); an actor-script
	// StartDialogueNoSet (e.g. AR0602's bridge skit once its See/Range guards
	// are satisfied) set game.activeDialog while the panel stayed closed —
	// and the engine's DF_FREEZE_SCRIPTS hold (game.js:524) left the player
	// movement-locked with nothing to click: the reported boot bug. Mirror
	// the law: any transition of game.activeDialog re-renders the panel, so
	// a scripted conversation surfaces with its speaker, text, and options.
	let activeDialogMirror = g.activeDialog;
	Object.defineProperty(g, "activeDialog", {
		configurable: true,
		enumerable: true,
		get: () => activeDialogMirror,
		set: (next) => {
			if (next === activeDialogMirror) return;
			activeDialogMirror = next;
			void renderDialog(); // opens on start, closes on end (renderDialog re-reads)
		},
	});
	bindTradeUi(); // equip + trade handlers bound after sim exists (idempotent per area)
	// The character windows open by default (vitals) / on `e` (paperdoll), so
	// the snapshot must exist right after boot, not only on first toggle —
	// this is the first site where sim.pc is actually readable.
	pushChar();
	// Engine-path thieving context: pickLockMount/disarmMount (script-actions.js)
	// read world.thieving, and the world passed to queueActions is this game —
	// without this the compiled PickLock/RemoveTraps actions run on the round-69
	// degraded {} tables + identity strings (real sltdisrm/sltlock XP math and
	// STRINGS.2DA HC text were missing on the engine door path since round 71).
	g.thieving = { tables: sim.thieving.tables, strings: sim.thieving.strings };
	// Combat facts → the game log (⚔ tab). The sim only emits model events
	// (packages/sim/src/combat.js seam); the host phrases and paints them.
	g.onCombatEvent = ({ kind, attacker, target, damage, critical }) => {
		const who = (a) => a?.name ?? actorNames.get(a) ?? a?.creResRef ?? a?.scriptName ?? "something";
		if (kind === "hit" || kind === "kill") {
			if (critical) addShake(6); // natural-20 screen shake (Actor.cpp:9914)
		}
		// Overhead combat reads: a gray "miss" / gold "critical!" over the target.
		if (target?.pos && (kind === "miss" || critical)) {
			dmgFx.push({
				id: ++dmgSeq,
				x: target.pos.x,
				y: target.pos.y,
				text: kind === "miss" ? "miss" : "critical!",
				tone: kind === "miss" ? "miss" : "crit",
				since: sim.game.gameTime,
			});
			if (dmgFx.length > 40) dmgFx.shift();
		}
		if (kind === "hit") {
			gameLog("combat", `${who(attacker)} hits ${who(target)} for ${damage} damage.`);
		} else if (kind === "miss") {
			gameLog(
				"combat",
				critical
					? `${who(attacker)} makes a critical mistake at ${who(target)}.`
					: `${who(attacker)} attacks ${who(target)} — miss.`,
			);
		} else if (kind === "kill") {
			gameLog("combat", `${who(target)} falls to ${who(attacker)}.`);
		}
	};
	attachActorSprites(map.actors); // async; dots keep showing until frames land
	// Casts belong in the message window (GemRB prints "X casts Y"). Resolve
	// the SPL identified name once per resref and cache it.
	const spellNames = new Map();
	// StartStore (Actions.cpp:5428) from an NPC script opens the merchant UI.
	g.onStartStore = (resref) => {
		if (resref) void openStore(resref);
	};
	g.onDamage = ({ target, damage }) => {
		if (!target?.pos || !damage) return;
		const heal = damage < 0;
		sim.audio?.cue?.(heal ? "heal" : "hit");
		dmgFx.push({
			id: ++dmgSeq,
			x: target.pos.x,
			y: target.pos.y,
			text: heal ? `+${-damage}` : String(damage),
			heal,
			since: sim.game.gameTime,
		});
		if (dmgFx.length > 40) dmgFx.shift();
	};
	g.onCastSpell = async ({ caster, resRef, target }) => {
		const fx = addCastFx(target?.pos ?? caster?.pos, isHostileTo(caster?.allegiance));
		sim.audio?.cue?.("cast");
		const who = caster?.name ?? actorNames.get(caster) ?? caster?.scriptName ?? "Someone";
		let label = spellNames.get(resRef);
		if (label === undefined) {
			label = resRef;
			try {
				const bytes = await game.scheduler.getBytes(resRef, TYPE_BY_EXT.spl);
				const spl = parseSpl({ name: resRef, bytes });
				const nm = await tlkStr(spl.spellNameIdentified ?? spl.spellName);
				if (nm) label = nm;
				// bloom the spell's own icon at the impact (original art)
				if (fx && spl.spellbookIcon) {
					void loadBamCanvas(spl.spellbookIcon).then((cv) => {
						if (cv) fx.sprite = cv;
					});
				}
			} catch {
				/* keep resref */
			}
			spellNames.set(resRef, label);
		}
		gameLog("combat", `${who} casts ${label}.`);
		// Overhead cue tied to the visible cast burst (world text is DOM).
		if (caster) caster.overHead = { text: `casts ${label}`, since: sim.game.gameTime };
	};
	g.onScreenColor = (c) => setScreenColor(c);
	g.onLevelUp = ({ actor, level }) => {
		gameLog("world", `${actor?.name ?? actor?.scriptName ?? "Someone"} reaches level ${level}!`);
		if (actor?.pos) {
			dmgFx.push({
				id: ++dmgSeq,
				x: actor.pos.x,
				y: actor.pos.y,
				text: `Level ${level}!`,
				xp: true,
				since: sim.game.gameTime,
			});
			if (dmgFx.length > 40) dmgFx.shift();
		}
		sim.audio?.cue?.("heal");
	};
	g.onPartyJoin = (actor) => {
		gameLog("world", `${actorNames.get(actor) ?? actor.scriptName} joined the party.`);
	};
	g.onJournal = () => {
		// reward feedback: a gold "Quest complete" floater when a quest solves
		const solved = (sim?.game?.journal ?? []).filter((e) => e.section === 2).length;
		if (lastSolved != null && solved > lastSolved && sim?.pc) {
			dmgFx.push({
				id: ++dmgSeq,
				x: sim.pc.pos.x,
				y: sim.pc.pos.y,
				text: "Quest complete!",
				xp: true,
				since: sim.game.gameTime,
			});
			if (dmgFx.length > 40) dmgFx.shift();
			gameLog("world", "Quest complete!");
			sim.audio?.cue?.("heal");
		}
		lastSolved = solved;
		void refreshJournal();
	};
	// Script DisplayString() messages route by their DS_* flags (the
	// displayStringCore port of GSUtils.cpp:468–521 passes them verbatim):
	// The browser host resolves TLK references for the Game Log.
	g.onDisplayString = async ({ owner, strref, text, kind, flags, param }) => {
		// GemRB's message window shows the WHOLE conversation plus every
		// scripted line, combat, cast and world change — not just overhead
		// barks. Both participants' lines are kept in the Game Log.
		const nameRef = (flags & DS_NONAME) === 0 ? owner?.longNameStrRef : undefined;
		const [name, line] = await Promise.all([
			nameRef === undefined ? (owner?.name ?? null) : tlkStr(nameRef),
			text || (strref >= 0 ? tlkStr(strref) : null),
		]);
		if (!line || sim?.game !== g) return;
		// DisplayConstantStringValue law (DisplayMessage.cpp:274–280): value
		// messages render "text: value"; the sim carries the number as param.
		const shown = param === undefined ? line : `${line}: ${param}`;
		if (kind === "speaker" || kind === "party") {
			pushMessage({ cat: "dialog", name, text: shown });
			return;
		}
		if (kind === "journal") {
			pushMessage({ cat: "world", name: null, text: shown });
			return;
		}
		pushMessage({ cat: "story", name, text: shown });
	};
	window.__grbSim = sim; // e2e hook
	el("party-ai").checked = Boolean(g.controlStatus & CS_PARTY_AI);
	el("party-ai-wrap").hidden = false;
	// View-side e2e hook: camera (screen↔world maths for click tests), a
	// probe for resolved actor body sprites (WeakMap is not enumerable), and
	// the host-side TLK name cache (rule 5: names never mutate sim actors).
	window.__grbMap = {
		get bitmap() {
			return bitmap;
		},
		fog: () => fogCanvas,
		refreshSpells: () => pushSpells(),
		store: () => storeSession,
		refreshStore: () => refreshMerchant(),
		setWorldMap: (map) => {
			worldmap.set({ ...worldmap.get(), map, open: true, selected: null });
			void ensureWorldMapBitmap(map);
		},
		travel: (r, opts) => travelTo(r, opts),
		ambush: (n = 2) => {
			if (!sim?.game || !sim.map) return 0;
			const foes = spawnAmbush(sim.game, sim.map, n);
			if (foes.length) gameLog("world", "Ambushed! Hostile creatures attack the party.");
			pushParty();
			draw();
			return foes.length;
		},
		worldMapBitmap: () => wmBitmap,
		castCount: () => castCount,
		screenColor: (c) => {
			setScreenColor(c);
			draw();
		},
		screenFadeActive: () => screenFade !== null,
		combatEvent: (kind, critical) => {
			sim?.game?.onCombatEvent?.({ kind, attacker: sim.pc, target: sim.pc, damage: 0, critical });
			draw();
		},
		isDay: () => (sim ? isDay(sim.game) : true),
		walkTo: (wx, wy) => orderWalk(wx * camera.scale + camera.tx, wy * camera.scale + camera.ty),
		setHour: (h) => {
			if (!sim) return;
			const t = sim.game.time;
			sim.game.gameTime = h * t.hourSec * t.ticksPerSec;
			draw();
		},
		damage: (id, n) => {
			const t = sim?.map?.actors.find((a) => a.globalId === id);
			if (t) damageActor(t, n, 0, sim.pc, 0, sim.game);
		},
		projectiles: () => sim?.map?.projectiles?.length ?? 0,
		shoot: (targetId) => {
			if (!sim?.pc || !sim.map) return;
			const target = sim.map.actors.find((a) => a.globalId === targetId) ?? sim.map.actors[0];
			sim.map.addProjectile(
				new Projectile({ def: { speed: 20, extFlags: 0 }, caster: sim.pc, map: sim.map, target }),
			);
			draw();
		},
		actors: () => sim?.map?.actors ?? [],
		pc: () => sim?.pc,
	};
	window.__grbView = {
		camera,
		spriteFrames: (a) => actorSprites.get(a)?.frames?.length ?? 0,
		actorName: (a) => actorNames.get(a) ?? null,
	};
	window.__grbCamera = camera;
	focusCamera(pc.pos);
	status(
		`${areaLabel} — walk sim: ${booted.scriptedActorCount}/${map.actors.length - 1} scripted actor(s) · left click: move · right click: actions`,
	);
	sim.raf = requestAnimationFrame(function frame(t) {
		if (!sim) return;
		sim.raf = requestAnimationFrame(frame);
		const dt = Math.min(500, t - (sim.last || t));
		sim.last = t;
		if (sim.paused || sim.traveling) return; // Hold the sim and animation clocks during pause/loading.
		sim.acc += Math.min(500, dt * tickSpeed);
		const n = Math.floor(sim.acc / SIM_TICK_MS);
		if (n > 0) {
			sim.acc -= n * SIM_TICK_MS;
			const bx = sim.pc.pos.x;
			const by = sim.pc.pos.y;
			const hpAtTick = sim.pc.hp;
			const xpAtTick = sim.pc.xp;
			for (let tick = 0; tick < n && !sim.scriptedTravel.size; tick++) sim.game.worldTick();
			if (godMode) for (const a of sim.game.party) a.hp = a.hpMax;
			if (checkScriptedTravel(sim)) return;
			attachActorSprites(sim.map.actors); // picks up scripted spawns and newly loaded areas
			// PC endurance seam (host deviation — decisions.md 2026-11-08):
			// GemRB HP only moves through spells/rest (no regen anywhere in
			// the core), but the walk-sim demo has no rest screen and a dead
			// PC is a dead-end demo (the AR0601 mephit grove rolls real
			// damage at us), so the host regenerates and revives. 30 engine
			// ticks ≈ 5 s per HP; revive 6 s after IF_REALLYDIED
			// (Scriptable.cpp:199), always to hp 1.
			const regen = sim.regen;
			const pcDead = (sim.pc.internalFlags ?? 0) & IF_REALLYDIED;
			regen.tick += n;
			if (pcDead) {
				if (!regen.deadTicks) gameLog("status", `${sim.pc.name} has fallen.`);
				el("fallen").hidden = false; // loss/restart affordance
				regen.deadTicks += n;
				if (regen.deadTicks >= 36) {
					sim.pc.internalFlags &= ~IF_REALLYDIED;
					sim.pc.hp = 1;
					regen.deadTicks = 0;
					el("fallen").hidden = true;
					gameLog("status", `${sim.pc.name} rises again.`);
				}
			} else {
				el("fallen").hidden = true;
				regen.deadTicks = 0;
				while (regen.tick >= REGEN_TICKS && sim.pc.hp < sim.pc.hpMax && sim.pc.hp > 0) {
					regen.tick -= REGEN_TICKS;
					sim.pc.hp++;
				}
			}
			// keep an open character sheet live (HP regens and falls happen
			// in the frame loop; the sheet is a read-only projection)
			// The always-on player HUD strip reads this store too, so HP must
			// stay live whether or not any window is open.
			if (sim.pc.hp !== hpAtTick || sim.pc.xp !== xpAtTick) pushChar();
			// progression feedback: a gold "+N XP" floater on XP gain (tracked
			// across frames so script- and externally-granted XP both read)
			if (lastXp != null && sim.pc.xp > lastXp) {
				dmgFx.push({
					id: ++dmgSeq,
					x: sim.pc.pos.x,
					y: sim.pc.pos.y,
					text: `+${sim.pc.xp - lastXp} XP`,
					xp: true,
					since: sim.game.gameTime,
				});
				if (dmgFx.length > 40) dmgFx.shift();
			}
			lastXp = sim.pc.xp;
			const dx = sim.pc.pos.x - bx;
			const dy = sim.pc.pos.y - by;
			if (dx !== 0 || dy !== 0) sim.face = Math.atan2(dy, dx);
			// walk-then-act arrival (GameControl.cpp:2313 counterpart): the
			// queued context action runs when the walk ends — stop("arrived")
			// clears Movable.destination, and a blocked/given-up walk clears it
			// too, so destination===null is the single arrival signal.
			if (pendingAction && sim.pc.movable.destination === null) {
				const { target, actionId } = pendingAction;
				pendingAction = null;
				// destination===null is the single arrival signal: the walk
				// parked as close as the nav grid allows. We do NOT re-check
				// inInteractRange here — the grid (12 px cells) can only park
				// within a cell of the requested circle, and GemRB has no
				// range gate at all (GSUtils.cpp:1512), so the queued action
				// simply runs on arrival, exactly like the upstream queue.
				// The INTERACT_RANGE_PX gate applies at order time only.
				executeAction(target, actionId);
			}
			if (!pcDead && !sim.game.activeDialog && !sim.game.cutSceneMode && checkTravel(sim)) return;
		}
		// Draw every display frame: the 10 Hz sim feeds the world, but
		// animation clocks run on wall time (GemRB's GetMilliseconds too),
		// so sprites need ~60 fps rasterisation to look smooth.
		draw();
	});
	if (pendingWalk) {
		const w = pendingWalk;
		pendingWalk = null;
		orderWalk(w.sx, w.sy); // honor a click made while CREs streamed in
	}
	return true;
}

function findTravelForParty({ game: world, map, pc }) {
	const travel = map.findTravelTarget(pc.pos);
	if (travel) return { actor: pc, region: travel };
	for (const actor of world.party) {
		if (
			actor === pc ||
			actor.map !== map ||
			actor.deactivated ||
			actor.internalFlags & IF_REALLYDIED
		)
			continue;
		const region = map.findTravelTarget(actor.pos);
		if (region && region.flags & TRAVEL_PARTY) return { actor, region };
	}
	return null;
}

function checkTravel(session) {
	const crossing = findTravelForParty(session);
	if (!crossing) {
		session.travelRegion = null;
		session.gatherRegion = null;
		return false;
	}
	const { actor, region } = crossing;
	if (region === session.travelRegion) return false;
	// InfoPoint.cpp:74–78 and Map.cpp:357–389. Retry while the party
	// approaches the exit, but show the gather feedback only once.
	if (region.flags & TRAVEL_PARTY && !session.game.canTravelTogether(session.map, actor.pos)) {
		if (region !== session.gatherRegion)
			gameLog("world", "You must gather your party before venturing forth.");
		session.gatherRegion = region;
		return false;
	}
	session.gatherRegion = null;
	session.travelRegion = region;
	void travelToArea(session, region);
	return true;
}

function checkScriptedTravel(session) {
	const queued = session.scriptedTravel;
	if (!queued.size) return false;
	// ActionOverride dispatches each party slot separately. Batch orders
	// for the same area after the tick before the browser loads its assets.
	const { dest } = queued.get(session.pc) ?? queued.values().next().value;
	const transfers = [];
	for (const [actor, transfer] of queued) {
		if (transfer.dest !== dest) continue;
		queued.delete(actor);
		if (actor.map) transfers.push(transfer);
	}
	if (!transfers.length) return false;
	void travelToArea(session, { dest, transfers });
	return true;
}

async function travelToArea(session, { dest, entrance, flags, transfers }) {
	const name = dest.toUpperCase();
	const install = game;
	const { game: world, map: source, pc } = session;
	session.traveling = true;
	status(`Traveling to ${name}…`);
	let prepared;
	try {
		// Map::MoveToNewArea checks the destination before issuing LeaveArea
		// (Map.cpp:265–283). The browser also needs a usable view and nav grid.
		prepared = await prepareAreaView(install.scheduler, name);
		if (sim !== session || game !== install) return;
		let booted = session.areas.get(name);
		if (!booted) {
			if (!prepared.area.searchmap) throw new Error("destination has no searchmap");
			booted = await bootArea({
				scheduler: install.scheduler,
				game: world,
				areaResRef: name,
				areaBytes: await session.savedArchive?.getBytes(`${name}.are`, webCompression),
				searchmap: new Searchmap(prepared.area.searchmap),
				mount: false,
				log: (msg) => world.log.push(msg),
			});
			if (sim !== session || game !== install) return;
		}
		const map = booted.map;
		const log = (level, msg, ...args) =>
			mainLogger.log(level === "ERROR" ? LOG_LEVEL.ERROR : LOG_LEVEL.WARNING, "Map", msg, ...args);
		const showDestination = !transfers || transfers.some(({ actor }) => actor === pc);
		if (transfers) {
			for (const { actor, pos, face, adjust } of transfers) {
				const landing = adjust ? snapToWalkable(map, pos, log, { allowActors: false }) : pos;
				actor.map.moveActorTo(actor, map, { pos: landing, face });
			}
		} else {
			const placement = resolveEntrancePlacement(map, {
				entranceName: entrance,
				widthPx: prepared.image.width,
				heightPx: prepared.image.height,
				log,
			});
			const pos = snapToWalkable(map, placement.pos, log);
			source.moveActorTo(pc, map, { pos, face: placement.face });
			// Map.cpp:335–342 issues the same entrance to each party member.
			if (flags & TRAVEL_PARTY) {
				for (const actor of world.party) {
					if (actor === pc || actor.map !== source) continue;
					const landing = snapToWalkable(map, pos, null, { allowActors: false });
					source.moveActorTo(actor, map, { pos: landing, face: placement.face });
				}
			}
		}
		session.areas.set(name, booted);
		if (!showDestination) {
			pushParty();
			status(`Party member traveled to ${name}.`);
			return;
		}
		// GameControl::ChangeMap closes dialog on switching areas. Clear
		// the other area-local projections while keeping the session hooks.
		closeDialog();
		closeContainerView();
		closeInspect();
		closeCtxMenu();
		pendingAction = null;
		session.hover = null;
		world.addMap(map);
		map.runModeFor = source.runModeFor;
		session.map = map;
		session.spellHits.length = 0;
		session.booted = booted;
		// Arriving inside a region (or failing to load one) should require
		// leaving it before the next attempt, a host guard for async travel.
		session.travelRegion = findTravelForParty(session)?.region ?? null;
		displayArea(name, prepared);
		status(`${areaLabel} — walk sim: ${booted.scriptedActorCount} scripted actor(s)`);
		gameLog(
			"world",
			entrance ? `You travel to ${name} via ${entrance}.` : `You travel to ${name}.`,
		);
	} catch (err) {
		if (sim === session && game === install)
			status(`Travel to ${name} failed: ${err.message}`, true);
	} finally {
		if (prepared && prepared.image !== bitmap) {
			prepared.image.close();
			for (const door of prepared.doors.values()) for (const cell of door.cells) cell.image.close();
		}
		session.traveling = false;
	}
}

function stopSim() {
	simGen++; // invalidate in-flight boots
	setChip({ ready: false, paused: false });
	el("export-save").disabled = true;
	el("quick-save").disabled = true;
	el("quick-load").disabled = true;
	el("party-ai-wrap").hidden = true;
	closeInspect(); // the inspected actor dies with the sim (new area = new actors)
	pendingAction = null; // queued walk-then-act dies with it too
	closeCtxMenu();
	resetTradeUi(); // the paperdoll/chest windows die with the sim too
	char.set({ ...char.get(), snapshot: null }); // the sheet dies with its PC too
	if (!sim) return;
	sim.audio.stop();
	cancelAnimationFrame(sim.raf);
	closeDialog(); // the dialog panel must never outlive its sim
	window.__grbSim = null;
	window.__grbView = null;
	sim = null;
	draw();
}

function selectableParty() {
	return sim.game.party.filter(
		(actor) =>
			actor.map === sim.map && !actor.deactivated && !(actor.internalFlags & IF_REALLYDIED),
	);
}

/** GameControl.cpp:2402 orders movement on the selected group. */
function orderWalk(sx, sy) {
	if (sim?.traveling || sim?.game.cutSceneMode) return false;
	const wx = (sx - camera.tx) / camera.scale;
	const wy = (sy - camera.ty) / camera.scale;
	mainLogger.debug("UI", "walk order → ({}, {})", Math.round(wx), Math.round(wy));
	if (!sim) {
		// boot still streaming ARE/CRE/BCS — hold the order until the world is up
		pendingWalk = { sx, sy };
		status(`walking → (${Math.round(wx)}, ${Math.round(wy)}) · queued, booting area`);
		return false;
	}
	pendingAction = null;
	const actors = selectableParty().filter((actor) => sim.selectedParty.has(actor));
	if (!actors.length) return false;
	let moved = false;
	// Oriented formation (GameControl.cpp:134–238 InitFormation): spread the
	// party perpendicular to the travel direction, staggered behind the leader,
	// so a group moves as a wedge instead of stacking on one point.
	const lead = actors[0].pos ?? { x: wx, y: wy };
	let dx = wx - lead.x;
	let dy = wy - lead.y;
	const len = Math.hypot(dx, dy) || 1;
	dx /= len;
	dy /= len;
	const px = -dy; // perpendicular
	const py = dx;
	const spacing = 3 * SEARCHMAP_TILE_WIDTH;
	for (const [index, actor] of actors.entries()) {
		if (
			!actor.movable ||
			(actor.currentAction &&
				(actor.currentAction.interruptible === false || actor.internalFlags & IF_NOINT))
		)
			continue;
		actor.stop();
		let goal = { x: wx, y: wy };
		if (index) {
			const row = Math.ceil(index / 2);
			const side = index % 2 ? 1 : -1;
			const gx = wx + px * side * row * spacing - dx * row * spacing * 0.6;
			const gy = wy + py * side * row * spacing - dy * row * spacing * 0.6;
			goal = snapToWalkable(sim.map, { x: gx, y: gy }, null);
		}
		if (actor.movable.walkTo(goal)) moved = true;
	}
	walkStatus(wx, wy, moved);
	return moved;
}

/**
 * World-coordinate walk order (GemRB Movable.WalkTo). goalPx = goalDistance:
 * stop within this many px of dest — how walk-then-act parks the PC in
 * reach without overshooting into a container (the queue-then-walk law of
 * GameControl.cpp:2313).
 */
function walkToWorld(wx, wy, goalPx = 0) {
	const ok = sim.pc.movable.walkTo({ x: wx, y: wy }, goalPx);
	walkStatus(wx, wy, ok);
	return ok;
}

function walkStatus(wx, wy, ok) {
	status(
		ok
			? `walking → (${Math.round(wx)}, ${Math.round(wy)}) · ticks ${sim.game.gameTime}`
			: "no walkable path there",
	);
}

// Actor body sprites (view state only — the sim is never mutated, AGENTS.md
// rule 5). Resolved per actor: CRE resref/animId → body BAM (apps/web/sprites
// .js resolution ladder) → stance block (stand = first animated block, walk =
// next; classic BG2 monster BAM layout, see decisions.md) → the cycle matching
// the actor's compass orientation, animated on a GemRB-accurate 15 fps clock
// (Animation::NextFrame port in sprites.js). Clocks and rasters live in these
// view-side entries only.
/** @typedef {{ image: ImageBitmap, x: number, y: number }} RasterFrame */
/**
 * One entry of `SpriteEntry.bams`: `"loading"` while in flight, parsed
 * {bam, layout} on success, `null` when absent from the install.
 * @typedef {"loading" | null | { bam: object, layout: { orientations: number, blocks: number } }} StanceBamSlot
 */
/**
 * @typedef {object} SpriteEntry
 * @property {string} resRef primary body file resref (prefix + "G1", part 0)
 * @property {object | null} bam parsed primary BAM (frame metadata + decodeFrame)
 * @property {{ orientations: number, blocks: number } | null} layout structural cycle grid for the primary BAM (bodyLayout in sprites.js)
 * @property {import("@grb/core").AvatarRow | null} row avatars.2da row driving stance→file selection (null → structural fallback only)
 * @property {Map<string, StanceBamSlot>} bams stance-file resref → parsed BAM (null = absent from install, never retried)
 * @property {Map<string, Promise<StanceBamSlot>>} loadingBams in-flight loadStanceBam promises (renderer and initial load share one)
 * @property {Record<string, any>} anims GemRB Animation clocks, one per stance cycle (createAnimation in sprites.js)
 * @property {Map<string, RasterFrame[] | Promise<RasterFrame[]>>} cycles "resRef:firstFrame" → frames (pending = Promise)
 * @property {RasterFrame[] | null} last last frames array actually drawn (fallback while a new orientation decodes)
 * @property {RasterFrame | null} drawnFrame current frame, for head-level overlays
 * @property {RasterFrame[] | null} frames eagerly decoded READY-stance cycle (probe anchor for `__grbView.spriteFrames`)
 */
/** @type {WeakMap<object, SpriteEntry | null>} */
const actorSprites = new WeakMap();

/** Host-side display-name cache: TLK long name, else CRE resref, else null. */
const actorNames = new WeakMap();

/** Kick off async sprite + name resolution for all ARE-placed actors (idempotent). */
function attachActorSprites(actors) {
	for (const a of actors) {
		if (!actorNames.has(a)) {
			actorNames.set(a, null); // claim; resolve once
			void tlkStr(a.longNameStrRef ?? -1).then((s) => actorNames.set(a, s ?? a.creResRef ?? null));
		}
		if (actorSprites.has(a)) continue;
		actorSprites.set(a, null); // claim: resolve once, null = keep the dot
		loadActorSprite(a)
			.then((s) => actorSprites.set(a, s))
			.catch((err) => {
				mainLogger.error(
					"Sprite",
					"actor {} (cre {}) sprite load threw: {}",
					a.scriptName || a.name || `#${a.globalId ?? "?"}`,
					a.creResRef || "?",
					err.message,
				);
				// (engine errors stay in the debug console — the game log is
				// for world events only, per its stated purpose)
				actorSprites.set(a, null);
			});
	}
}

/**
 * Load (once) a stance-file BAM into `entry.bams`: `"loading"` while in
 * flight, parsed slot on success, `null` when the install lacks the file
 * (never retried — the renderer falls back to the structural scan).
 * @returns {Promise<StanceBamSlot>}
 */
async function loadStanceBam(entry, resRef) {
	if (entry.bams.has(resRef)) {
		const done = entry.bams.get(resRef);
		if (done !== "loading") return done;
		// The renderer's fire-and-forget already started this load: hand back
		// its promise so a waiting caller actually waits for the parse.
		return entry.loadingBams.get(resRef) ?? Promise.resolve(null);
	}
	entry.bams.set(resRef, "loading");
	const p = (async () => {
		const bytes = await game.scheduler.getBytes(resRef, TYPE_BY_EXT.bam).catch(() => null);
		/** @type {StanceBamSlot} */
		let slot = null;
		if (bytes) {
			const bam = await parseBam({ name: resRef, bytes }, { compression: webCompression });
			slot = { bam, layout: bodyLayout(bam.cycles.length) };
		}
		entry.bams.set(resRef, slot);
		return slot;
	})();
	entry.loadingBams.set(resRef, p);
	return p;
}

/**
 * The BAM cycle to animate for a stance + facing. Law path first: the
 * avatars row's animation type decides which file and cycle
 * (`stanceAnimRef`, CharAnimations.cpp:1245 GetAnimResRef dispatcher;
 * docs/engine/specs/avatar-animation.md). Returns null while the stance
 * file is still loading (the actor keeps its previous frames) or when the
 * law points at a cycle the file lacks — the latter falls through to the
 * structural block scan so creatures stay visible (deviation: GemRB would
 * draw nothing, AnimationFactory.cpp:26–38).
 * @returns {{ bam: object, resRef: string, cycle: { firstFrame: number, framesCount: number }, once: boolean } | null}
 */
function stanceCycleFor(entry, stance, facing) {
	if (entry.row) {
		const st = avatarStance(entry.row, stance);
		const ref = stanceAnimRef(entry.row, st, facing);
		if (ref) {
			const slot = entry.bams.get(ref.resRef);
			if (slot === undefined) {
				void loadStanceBam(entry, ref.resRef);
				return null; // keep last frames while the stance file loads
			}
			if (slot && slot !== "loading") {
				const c = slot.bam.cycles[ref.cycle];
				const logical = slot.bam.logicalFrameCount ?? slot.bam.frames.length;
				if (c && c.framesCount > 0 && c.firstFrame + c.framesCount <= logical) {
					return { bam: slot.bam, resRef: ref.resRef, cycle: c, once: stancePlaysOnce(st) };
				}
				// law points at an empty/dead cycle — fall to structural scan
			}
			// slot === null: file absent from the install → structural scan
		}
		// weapon-dependent stances + unported types → structural scan
	}
	const fb = cycleForStance(entry.bam, stance, facing, entry.layout);
	if (!fb) return null;
	return { bam: entry.bam, resRef: entry.resRef, cycle: fb.cycle, once: fb.once };
}

async function loadActorSprite(actor) {
	const who = () => actor.scriptName || actor.name || `#${actor.globalId ?? "?"}`;
	// Every resolver failure reports WHERE (area resRef from the dropdown,
	// set before streaming starts) and WHICH (actor, CRE, anim, position),
	// and dedupes per actor instance — not per resRef — so one shadow thief
	// cannot silence its eleven siblings (user request: every failed
	// resolver visible in the debug console).
	const where = () =>
		`@${(areasEl?.value || "?").toUpperCase()} pos(${Math.round(actor.pos?.x ?? actor.x ?? 0)},${Math.round(actor.pos?.y ?? actor.y ?? 0)})`;
	const body = await resolveActorBody(game.scheduler, actor);
	if (!body) {
		mainLogger.once(
			`sprite-nobody:${actor.globalId}`,
			LOG_LEVEL.WARNING,
			"Sprite",
			"{} {}: no body animation (animId {}, creResRef {}) — stays a dot",
			who(),
			where(),
			actor.animId ?? "?",
			actor.creResRef || "(none)",
		);
		return null;
	}
	/** @type {SpriteEntry} */
	const entry = {
		resRef: body.resRef,
		bam: null,
		layout: null,
		row: body.row ?? null,
		// Body palette for decodeFrame (SetupColors, CharAnimations.cpp:496–553):
		// null → embedded BAM palette (PALETTE "1"), Palette → paperdoll
		// (PALETTE "0", the BG2 creature case — rainbow fix).
		palette: await bodyPaletteFor(game.scheduler, body.row, actor.colors),
		bams: new Map(),
		loadingBams: new Map(),
		anims: {},
		cycles: new Map(),
		last: null,
		drawnFrame: null,
		frames: null,
	};
	// Primary body file (part-0 bare torso `prefixG1`) doubles as a stance
	// file for several animation types, so it lives in the stance map too.
	const slot = await loadStanceBam(entry, body.resRef);
	if (!slot || slot === "loading") {
		mainLogger.once(
			`sprite-nobam:${actor.globalId}`,
			LOG_LEVEL.WARNING,
			"Sprite",
			"{} {}: body {} (animId {}, creResRef {}) — BAM not found in install — stays a dot",
			who(),
			where(),
			body.resRef,
			actor.animId ?? "?",
			actor.creResRef || "(none)",
		);
		return null;
	}
	entry.bam = slot.bam;
	entry.layout = slot.layout;
	// GemRB stance law (CharAnimations.cpp:1245 GetAnimResRef + per-type
	// suffix laws via stanceCycleFor): standing actors use stance READY
	// (Actor.cpp:10713), walking ones WALK — for the ported types they live
	// in different files (e.g. MGLCG1 vs MGLCG11), which fixes the old
	// "standing monster plays the walk art" artifact.
	let first = stanceCycleFor(entry, STANCE.READY, actor.facing ?? 0);
	if (!first && entry.row) {
		// The law for this facing points at a stance file we have not loaded
		// yet (orient > 9 selects the "E" half of LR/LR3/TWENTYTWO files,
		// CharAnimations.cpp:1322/:1430/:2107). Await it once so the actor
		// does not have to wait a frame just to exist.
		const ref = stanceAnimRef(entry.row, avatarStance(entry.row, STANCE.READY), actor.facing ?? 0);
		if (ref && ref.resRef !== body.resRef) {
			await loadStanceBam(entry, ref.resRef);
			first = stanceCycleFor(entry, STANCE.READY, actor.facing ?? 0);
		}
	}
	if (!first) {
		mainLogger.once(
			`sprite-nostand:${actor.globalId}`,
			LOG_LEVEL.WARNING,
			"Sprite",
			"{} {}: body {} ({} cycles; animId {}, creResRef {}) has no READY cycle — stays a dot",
			who(),
			where(),
			body.resRef,
			slot.bam.cycles.length,
			actor.animId ?? "?",
			actor.creResRef || "(none)",
		);
		return null;
	}
	// Eagerly decode the READY cycle at the actor's facing so the first draw
	// has frames immediately and the `__grbView.spriteFrames` probe is stable.
	entry.frames = await decodeCycleFrames(entry, first);
	mainLogger.debug(
		"Sprite",
		"{} → {} ({} cycles; avatars {}{} → READY {} cycle {}, {} frames decoded)",
		who(),
		body.resRef,
		slot.bam.cycles.length,
		body.row ? `type ${body.row.animType}` : "(no row)",
		body.row ? ` ${body.row.prefixes[0]}` : "",
		first.resRef,
		first.cycle.firstFrame,
		entry.frames?.length ?? 0,
	);
	return entry;
}

/**
 * Decode (cache) the real frames of one BAM cycle as ImageBitmaps. Cycle
 * entries index the FLT (BAMImporter.cpp:233); Bam.decodeFrame resolves
 * logical→physical. Placeholder 1×1 slots (MFIEG1 ships ~5/6 of its slots
 * empty) and corrupt slots drop individual frames instead of failing the cycle.
 * Cached per "resRef:firstFrame" because one entry now spans several BAMs.
 * @param {SpriteEntry} entry
 * @param {{ bam: object, resRef: string, cycle: { firstFrame: number, framesCount: number } }} resolved
 * @returns {RasterFrame[] | Promise<RasterFrame[]>}
 */
function decodeCycleFrames(entry, resolved) {
	const key = `${resolved.resRef}:${resolved.cycle.firstFrame}`;
	const cached = entry.cycles.get(key);
	if (cached) return cached;
	const p = (async () => {
		const out = [];
		const filterPlaceholders = entry.row?.animType !== AV_TYPE.BIRD;
		for (let i = 0; i < resolved.cycle.framesCount; i++) {
			try {
				// Paperdoll palette for PALETTE "0" bodies, else the BAM's own
				// V1 palette (entry.palette, SetupColors CharAnimations.cpp:496–553).
				const f = resolved.bam.decodeFrame(
					resolved.cycle.firstFrame + i,
					entry.palette ?? undefined,
				);
				// ABIRG1 includes opaque flight frames only four pixels wide.
				if (filterPlaceholders && (f.w < 5 || f.h < 5)) continue;
				const image = await createImageBitmap(
					new ImageData(new Uint8ClampedArray(f.rgba), f.w, f.h),
				);
				out.push({ image, x: f.x, y: f.y }); // anchor: frame.x/y is the feet hotspot
			} catch {
				/* corrupt frame pointer — skip this frame, keep the cycle */
			}
		}
		if (out.length < resolved.cycle.framesCount) {
			mainLogger.debug(
				"Sprite",
				"{} cycle {} decoded {} of {} frames (placeholder/corrupt slots skipped)",
				resolved.resRef,
				resolved.cycle.firstFrame,
				out.length,
				resolved.cycle.framesCount,
			);
		}
		return out;
	})();
	entry.cycles.set(key, p);
	void p.then((frames) => entry.cycles.set(key, frames));
	return p;
}

/**
 * Pick the frame to draw for one actor right now: stance from sim state
 * (dead → DIE plays once and holds; moving → WALK; else READY), file +
 * cycle from the avatars law via stanceCycleFor (CharAnimations.cpp:1245;
 * docs/engine/specs/avatar-animation.md), GemRB 15 fps clock per stance
 * (Animation.cpp:78–121 — see advanceAnimation in sprites.js). Once-stance
 * clocks (DIE/ATTACK/…, CharAnimations.cpp:1030–1056) stop on the last
 * frame; looping ones (READY/WALK) wrap. While a new cycle is still loading
 * or decoding the actor keeps animating on the previous cycle's frames.
 * @returns {RasterFrame | null} null → dot fallback
 */
function actorFrameToDraw(entry, actor, walking, now) {
	// Movable.cpp:49–91: death is a sticky stance write; we mirror the view
	// side of that (the sim owns hp/dead, we only pick art for it).
	const stance = actor.dead ? STANCE.DIE : walking ? STANCE.WALK : STANCE.READY;
	const resolved = stanceCycleFor(entry, stance, actor.facing ?? 0);
	let frames = null;
	if (resolved) {
		const hit = entry.cycles.get(`${resolved.resRef}:${resolved.cycle.firstFrame}`);
		frames = Array.isArray(hit) ? hit : null;
		if (!frames && hit === undefined) void decodeCycleFrames(entry, resolved);
	}
	if (!frames) frames = entry.last; // motion continuity while loading
	if (!frames || frames.length === 0) return null;
	entry.last = frames;
	const key = resolved ? `${resolved.resRef}:${resolved.cycle.firstFrame}` : `none:${stance}`;
	let anim = entry.anims[key];
	if (!anim || anim.count !== frames.length) {
		anim = createAnimation({
			count: frames.length,
			once: resolved ? resolved.once : false,
			rng: Math.random, // Animation.cpp:19 random start
		});
		entry.anims[key] = anim;
	}
	const idx = advanceAnimation(anim, now);
	return frames[idx % frames.length];
}

// Canvas z-order inside the sim layer (per the draw() order comment):
// sprites → world markers → system text. The ARE debug overlay (drawEntities)
// runs after this whole function, so debug polys/labels sit above everything
// the sim draws — and the DOM HUD stays above all of it.
async function loadSpellHit(scheduler, resref) {
	const vvc = await scheduler.getBytes(resref, TYPE_BY_EXT.vvc);
	let bamRef = resref;
	let fps = 15;
	let x = 0;
	let y = 0;
	let z = 0;
	let sequences = [0];
	if (vvc) {
		// ScriptedAnimation.cpp:192–270. This draw path supports the
		// unrotated, blended, one-shot VVC phases used by spell hits.
		const reader = new BinaryReader(vvc, resref);
		if (reader.readText(8) !== "VVC V1.0") return null;
		bamRef = reader.readResRef();
		x = reader.seek(0x28).readI32();
		y = reader.readI32();
		fps = Math.min(30, reader.seek(0x34).readU32() || 15);
		z = reader.seek(0x4c).readI32();
		const start = reader.seek(0x68).readI32() - 1;
		const hold = reader.readI32() - 1;
		const end = reader.seek(0x90).readI32() - 1;
		sequences = hold < 0 && end < 0 ? [Math.max(start, 0)] : [start, hold, end];
	}
	const bytes = await scheduler.getBytes(bamRef, TYPE_BY_EXT.bam);
	if (!bytes) return null;
	const bam = await parseBam({ name: bamRef, bytes }, { compression: webCompression });
	const entry = { cycles: new Map() };
	const frames = [];
	for (const index of sequences) {
		const cycle = bam.cycles[index];
		if (cycle) frames.push(...(await decodeCycleFrames(entry, { bam, resRef: bamRef, cycle })));
	}
	return frames.length ? { frames, fps, x, y, z } : null;
}

function drawSim(ctx) {
	const k = 1 / camera.scale; // screen-constant factor
	const pc = sim.pc;
	const mv = pc.movable;
	const now = platform.time.now();
	const highlightEnemies = el("hl-enemies").checked;
	const highlightActors = el("hl-actors").checked;
	ctx.save();

	// --- phase 1: sprites (bottom system layer, above art + grid dots) ---
	// Actor::Draw uses the same stance/orientation body path for party and
	// NPC actors (Actor.cpp:8670–8848). Unresolved bodies keep debug markers.
	// Draw order = ascending Pos.y: GemRB's depth key is the feet-row on
	// screen (SelectObject Map.cpp:88–92; queues sorted by Pos.y
	// SortQueues Map.cpp:2465–2471 and walked top→bottom GetNextActor
	// Map.cpp:790–808), so actors lower on screen paint over higher ones.
	const spriteOrder = [...sim.map.actors].sort((a, b) => a.pos.y - b.pos.y);
	const fogOn = Boolean(sim.map.searchmap) && sim.map.fogEnabled;
	for (const a of spriteOrder) {
		if (a.deactivated) continue; // Deactivate calls Hide (Actions.cpp:2799).
		const partyActor = a === pc || a.isPC;
		// Map.cpp:1053: creatures outside the party's sight are not drawn
		// (birds/dead excepted). Party always visible; dev fog toggle reveals.
		if (!partyActor && fogOn && !sim.map.isVisible(a.pos)) continue;
		const entry = actorSprites.get(a);
		const hostile = isHostileTo(a.allegiance);
		if (
			!(a.internalFlags & IF_REALLYDIED) &&
			(partyActor || (hostile ? highlightEnemies : highlightActors))
		) {
			drawGroundCircle(ctx, a, entry?.row?.circleSize ?? a.circleSize ?? 1, k, hostile);
		}
		const walking = Boolean(a.movable?.inMove && !isImmobile(a));
		const f = entry ? actorFrameToDraw(entry, a, walking, now) : null;
		if (entry) entry.drawnFrame = f;
		if (f) {
			drawActorFrame(ctx, f, a.pos, mirrorsBodyFacing(entry.row, a.facing ?? 0));
		} else {
			ctx.fillStyle = partyActor ? "#39ff5a" : "#4dd2ff";
			ctx.beginPath();
			ctx.arc(a.pos.x, a.pos.y, partyActor ? 5 : 4, 0, Math.PI * 2);
			ctx.fill();
			if (a === pc) {
				ctx.lineWidth = 2 * k;
				ctx.strokeStyle = "#0c0";
				ctx.stroke();
				ctx.strokeStyle = "#39ff5a";
				ctx.beginPath();
				ctx.moveTo(a.pos.x, a.pos.y);
				ctx.lineTo(a.pos.x + Math.cos(sim.face) * 12, a.pos.y + Math.sin(sim.face) * 12);
				ctx.stroke();
			}
		}
	}
	for (let i = sim.spellHits.length - 1; i >= 0; i--) {
		const hit = sim.spellHits[i];
		const frame = hit.frames[Math.floor(((now - hit.start) * hit.fps) / 1000)];
		if (!frame) {
			sim.spellHits.splice(i, 1);
			continue;
		}
		ctx.save();
		ctx.globalCompositeOperation = "lighter";
		drawActorFrame(
			ctx,
			frame,
			{
				x: hit.pos.x + hit.x,
				y: hit.pos.y + hit.y - hit.z - hit.zOffset,
			},
			false,
		);
		ctx.restore();
	}
	// --- phase 2: world markers (paths, destination rings, exits) ---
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
	for (const a of sim.map.actors) {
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

	// --- phase 3: system text (name labels, hover HP) — top of the canvas ---
	// Name above every actor: TLK long name, CRE resref fallback (BG2 shows
	// no labels on un-hovered creatures; this is a test-host affordance).
	ctx.textAlign = "center";
	ctx.font = `${11 * k}px ui-sans-serif, system-ui`;
	for (const a of sim.map.actors) {
		if (a === pc || a.isPC || a === sim.hover) continue; // hovered name lives in the chip
		const name = actorNames.get(a);
		if (!name) continue;
		const up = labelAnchor(a) + 2; // hotspot height above the feet (world px)
		ctx.fillStyle = "rgba(0,0,0,0.55)"; // halo keeps glyphs readable on art
		ctx.fillText(name, a.pos.x + 1 * k, a.pos.y - up - 1 * k);
		ctx.fillStyle = "rgba(232,232,232,0.8)";
		ctx.fillText(name, a.pos.x, a.pos.y - up);
	}
	// The hovered actor's name + HP live only in the DOM chip (no canvas
	// duplication); the chip is the single graphical readout.
	updateActorTip(sim.hover);
	ctx.restore();
}

function drawGroundCircle(ctx, actor, size, k, hostile) {
	if (size <= 0) return;
	// Selectable.cpp:20–28/55–58 gives the world-space radii. The viewer
	// uses live allegiance and user colors rather than the ground-circle
	// sprites and special state colors in Actor.cpp:475–528.
	const radius = size === 1 ? 3 : (size - 1) * 4;
	const ea = actor.allegiance;
	let color = "#ffaf40";
	if (!ea || ea === EA.INANIMATE) color = "#a9a9a9";
	else if (hostile) color = "#ff5353";
	else if (ea <= EA.GOODCUTOFF) color = "#78ffaf";
	const selected = sim.selectedParty.has(actor);
	ctx.strokeStyle = color + (selected ? "f2" : "b3");
	ctx.lineWidth = (selected ? 2 : 1.25) * k;
	ctx.beginPath();
	ctx.ellipse(actor.x, actor.y, radius * 4, radius * 3, 0, 0, 2 * Math.PI);
	ctx.stroke();
}

/** Sprite hotspot height (px above the feet) for head-level text anchors. */
function labelAnchor(actor) {
	const f = actorSprites.get(actor)?.drawnFrame;
	return f ? f.y + 4 : 15; // dots keep the old offset
}

// BG2 shows the hovered creature's health bar; record the picked actor so
// drawSim can paint it and e2e can assert the pick. Proximity radius stands
// in for GemRB's sprite-rectangle pick until sprite anims land.
function pickActorWorld({ x, y }) {
	let best = null;
	let bestD = 12 / camera.scale; // screen-constant tolerance
	for (const a of sim.map.actors) {
		if (a.hp === undefined) continue;
		const d = Math.hypot(a.pos.x - x, a.pos.y - y);
		if (d <= bestD) {
			best = a;
			bestD = d;
		}
	}
	return best;
}
function pickActor(offsetX, offsetY) {
	return pickActorWorld({
		x: (offsetX - camera.tx) / camera.scale,
		y: (offsetY - camera.ty) / camera.scale,
	});
}
/** Screen px of the last viewport mousemove; the Ctrl+D cheat key
 * (GameControl.cpp OnCheatKeyRelease 'd') re-derives overMe from it. */
let lastMouse = null;
view.addEventListener("mousemove", (e) => {
	if (!sim) return;
	lastMouse = { x: e.offsetX, y: e.offsetY };
	const best = pickActor(e.offsetX, e.offsetY);
	sim.hover = best;
	// GemRB cursor law (GameControl.cpp:1385–1462): the pointer shape reflects
	// the hovered target — attack / talk / door / container / travel / inspect.
	// While a spell is pending, the cursor is the casting/attack shape.
	platform.input.setCursor(
		teleportMode || spells.get().pending
			? CURSOR.travel
			: cursorFor(pickTarget(e.offsetX, e.offsetY)),
	);
});

// ── Hover cursors (GemRB IE_CURSOR_* as palette SVG cursors) ─────────────────
function svgCursor(svg, hx = 3, hy = 3) {
	return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") ${hx} ${hy}, auto`;
}
const CURSOR = {
	attack: svgCursor(
		`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><path d="M4 4l12 12M16 4L4 16" stroke="#ff5a4e" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="12" r="8" fill="none" stroke="#ff5a4e" stroke-width="2"/></svg>`,
		12,
		12,
	),
	talk: svgCursor(
		`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><path d="M4 4h16v11H10l-5 4v-4H4z" fill="#ffd76a" stroke="#1a1a1a" stroke-width="1.5"/></svg>`,
	),
	door: svgCursor(
		`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect x="6" y="3" width="12" height="18" rx="1" fill="#c9a227" stroke="#1a1a1a" stroke-width="1.5"/><circle cx="15" cy="12" r="1.6" fill="#1a1a1a"/></svg>`,
	),
	container: svgCursor(
		`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect x="4" y="8" width="16" height="11" rx="2" fill="#c9a227" stroke="#1a1a1a" stroke-width="1.5"/><path d="M4 12h16" stroke="#1a1a1a" stroke-width="1.5"/><rect x="10" y="10" width="4" height="4" fill="#1a1a1a"/></svg>`,
	),
	travel: svgCursor(
		`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8" fill="none" stroke="#69c8ff" stroke-width="2.5"/><path d="M12 6v8M8.5 10.5L12 14l3.5-3.5" stroke="#69c8ff" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`,
		12,
		12,
	),
	inspect: svgCursor(
		`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="10" cy="10" r="6" fill="none" stroke="#e8e0d0" stroke-width="2.5"/><path d="M14.5 14.5L20 20" stroke="#e8e0d0" stroke-width="3" stroke-linecap="round"/></svg>`,
	),
};
function cursorFor(target) {
	if (!target || target.kind === "point") return "";
	if (target.kind === "actor") {
		const a = target.actor;
		if (sim && selectableParty().includes(a)) return "";
		const d = defaultActionFor(sim?.pc, target);
		if (d?.id === "attack") return CURSOR.attack;
		if (d?.id === "talk") return CURSOR.talk;
		return CURSOR.inspect;
	}
	if (target.kind === "door") return CURSOR.door;
	if (target.kind === "container") return CURSOR.container;
	if (target.kind === "region" || target.kind === "travel") return CURSOR.travel;
	return CURSOR.inspect;
}

// ── Left-click inspect: highlight + Game Log comment + world hint ───────────
let focusTarget = null;
const objTip = el("obj-tip");
function describeTarget(target) {
	if (!target) return null;
	if (target.kind === "actor") {
		const a = target.actor;
		const hostile = isHostileTo(a.allegiance);
		return {
			title: a.name || a.scriptName || "creature",
			detail: `${a.hp}/${a.hpMax} HP · ${hostile ? "hostile" : "friendly"}`,
		};
	}
	if (target.kind === "door") {
		const d = target.door;
		return {
			title: d.name || d.scriptName || "door",
			detail: `${d.isLocked() ? "locked" : "unlocked"} · ${d.isDoorOpen() ? "open" : "closed"}`,
		};
	}
	if (target.kind === "container") {
		const c = target.container;
		return { title: c.name || "container", detail: c.flags & 1 ? "locked" : "unlocked" };
	}
	if (target.kind === "region" || target.kind === "travel") {
		const r = target.region;
		return {
			title: r.name || r.scriptable?.name || (target.kind === "travel" ? "exit" : "region"),
			detail: r.dest ? `leads to ${r.dest}` : "info region",
		};
	}
	return null;
}
function setFocusTarget(target) {
	focusTarget = target;
	const info = describeTarget(target);
	if (!info) {
		objTip.hidden = true;
		draw();
		return;
	}
	gameLog("status", `${info.title} — ${info.detail}`);
	objTip.replaceChildren();
	const head = document.createElement("div");
	head.className = "tip-head";
	head.textContent = info.title;
	const sub = document.createElement("div");
	sub.className = "tip-sub";
	sub.textContent = info.detail;
	objTip.append(head, sub);
	objTip.hidden = false;
	draw();
}
function drawFocus(ctx) {
	if (!focusTarget || !sim) return;
	const pos =
		focusTarget.pos ??
		focusTarget.actor?.pos ??
		focusTarget.door?.pos ??
		focusTarget.container?.pos;
	if (!pos) return;
	const k = 1 / camera.scale;
	ctx.save();
	ctx.strokeStyle = "#ffd76a";
	ctx.lineWidth = 1.5 * k;
	ctx.setLineDash([4 * k, 3 * k]);
	ctx.beginPath();
	ctx.arc(pos.x, pos.y, 16 * k, 0, Math.PI * 2);
	ctx.stroke();
	ctx.restore();
	// anchor the DOM chip above the highlight
	const sx = pos.x * camera.scale + camera.tx;
	const sy = (pos.y - 26) * camera.scale + camera.ty;
	objTip.style.left = `${sx}px`;
	objTip.style.top = `${sy}px`;
}

// ── Cast burst visuals (canvas) ──────────────────────────────────────────────
// Spell effects are world raster (pixels-vs-DOM law): a brief expanding ring +
// glow at the target when a spell lands. Host-side presentation only; the sim
// remains the source of truth (rule 5). GemRB draws spell projectiles/overlays
// from PRO/BAM; this is a lightweight web-native burst until those land.
let castFx = [];
let castFxPumping = false;
let castCount = 0;
// Damage floaters: world-space numbers that rise + fade (DOM popups). Keyed by
// a monotonic id; aged against the sim clock so they pause with the world.
let dmgFx = [];
let dmgSeq = 0;
let lastXp = null;
let lastSolved = null;
// Critical-hit screen shake (GemRB Actor.cpp:1572/:9914 "Critical Hit Screen
// Shake"): a brief decaying camera jitter on a natural-20 hit/kill.
let shakeT0 = 0;
let shakeMag = 0;
function addShake(m) {
	shakeT0 = platform.time.now();
	shakeMag = Math.max(shakeMag, m);
}
function shakeOffset() {
	const dt = platform.time.now() - shakeT0;
	if (dt > 300 || shakeMag <= 0) return { x: 0, y: 0 };
	const m = shakeMag * (1 - dt / 300);
	return { x: (Math.random() * 2 - 1) * m, y: (Math.random() * 2 - 1) * m };
}
// Screen color fade (GemRB Color:BriefRGB/DarkenRGB, FXOpcodes.cpp:2490–2512,
// global location 0xff): a brief additive flash or a persistent darkening tint.
let screenFade = null;
function setScreenColor({ mode, color, speed }) {
	screenFade = {
		mode,
		r: (color >> 16) & 0xff,
		g: (color >> 8) & 0xff,
		b: color & 0xff,
		t0: platform.time.now(),
		speed,
	};
}
function drawScreenFade(ctx) {
	if (!screenFade) return;
	const dt = platform.time.now() - screenFade.t0;
	let alpha;
	if (screenFade.mode === "add") {
		const life = 800;
		if (dt > life) {
			screenFade = null;
			return;
		}
		alpha = 0.35 * (1 - dt / life);
	} else {
		alpha = 0.4; // persistent darken until cleared
	}
	const dpr = window.devicePixelRatio || 1;
	const rect = view.getBoundingClientRect();
	ctx.save();
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.fillStyle = `rgba(${screenFade.r},${screenFade.g},${screenFade.b},${alpha})`;
	ctx.fillRect(0, 0, rect.width, rect.height);
	ctx.restore();
}
function pumpCastFx() {
	if (!castFx.length) {
		castFxPumping = false;
		return;
	}
	draw();
	requestAnimationFrame(pumpCastFx);
}
function addCastFx(pos, hostile = false, sprite = null) {
	if (!pos) return null;
	castCount++;
	const fx = { x: pos.x, y: pos.y, t0: platform.time.now(), hostile, sprite };
	castFx.push(fx);
	if (!castFxPumping) {
		castFxPumping = true;
		requestAnimationFrame(pumpCastFx);
	}
	return fx;
}
function drawCastFx(ctx) {
	if (!castFx.length) return;
	const now = platform.time.now();
	castFx = castFx.filter((f) => now - f.t0 < 700);
	const k = 1 / camera.scale;
	for (const f of castFx) {
		const t = (now - f.t0) / 700;
		const alpha = 1 - t;
		const r = (6 + t * 26) * k;
		ctx.save();
		ctx.globalAlpha = alpha * 0.9;
		ctx.strokeStyle = f.hostile ? "#ff5a4e" : "#78ffaf";
		ctx.lineWidth = 2 * k;
		ctx.beginPath();
		ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
		ctx.stroke();
		ctx.globalAlpha = alpha * 0.25;
		ctx.fillStyle = f.hostile ? "#ff5a4e" : "#78ffaf";
		ctx.beginPath();
		ctx.arc(f.x, f.y, r * 0.7, 0, Math.PI * 2);
		ctx.fill();
		// original spell icon blooms at the impact (asset law), fading out
		if (f.sprite) {
			ctx.globalAlpha = alpha;
			ctx.imageSmoothingEnabled = false;
			const s = 1 + t * 0.6;
			ctx.drawImage(
				f.sprite,
				f.x - (f.sprite.width * s) / 2,
				f.y - (f.sprite.height * s) / 2,
				f.sprite.width * s,
				f.sprite.height * s,
			);
		}
		ctx.restore();
	}
}

// ── Live projectile rendering (canvas) ───────────────────────────────────────
// GemRB draws projectiles from PRO/BAM (Projectile.cpp); until that art lands
// we render each intact sim projectile as an oriented bolt + trail (host
// presentation only, rule 5). Positions come straight from map.projectiles.
// Projectile sprite cache: decode the .pro's BAM (frame 0) to a canvas so
// flights use the original art (asset law); falls back to the vector bolt.
const projSprites = new Map();
async function loadBamCanvas(resref) {
	if (!resref || !game?.scheduler) return null;
	try {
		const bytes = await game.scheduler.getBytes(resref.toUpperCase(), TYPE_BY_EXT.bam);
		if (!bytes) return null;
		const bam = await parseBam({ name: resref, bytes }, { compression: webCompression });
		const f = bam.decodeFrame(0);
		if (!f || f.w < 2 || f.h < 2) return null;
		const cv = document.createElement("canvas");
		cv.width = f.w;
		cv.height = f.h;
		cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(f.rgba), f.w, f.h), 0, 0);
		return cv;
	} catch {
		return null;
	}
}
function projSprite(resref) {
	if (!resref || !game?.scheduler) return null;
	const key = resref.toUpperCase();
	if (projSprites.has(key)) return projSprites.get(key);
	projSprites.set(key, null); // loading
	void loadBamCanvas(key).then((cv) => {
		if (cv) projSprites.set(key, cv);
	});
	return null;
}
function drawProjectiles(ctx) {
	const list = sim?.map?.projectiles;
	if (!list?.length) return;
	const k = 1 / camera.scale;
	for (const p of list) {
		if (!p.intact) continue;
		const dx = p.pos.x - p.origin.x;
		const dy = p.pos.y - p.origin.y;
		const len = Math.hypot(dx, dy) || 1;
		const ux = dx / len;
		const uy = dy / len;
		ctx.save();
		// trail
		ctx.strokeStyle = "rgba(120,200,255,.5)";
		ctx.lineWidth = 1.5 * k;
		ctx.beginPath();
		ctx.moveTo(p.pos.x - ux * 14 * k, p.pos.y - uy * 14 * k);
		ctx.lineTo(p.pos.x, p.pos.y);
		ctx.stroke();
		const sprite = projSprite(p.def?.bamRes1);
		if (sprite) {
			// original BAM art, oriented along travel
			ctx.translate(p.pos.x, p.pos.y);
			ctx.rotate(Math.atan2(dy, dx));
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
		} else {
			ctx.fillStyle = "#9fd8ff";
			ctx.beginPath();
			ctx.arc(p.pos.x, p.pos.y, 2.5 * k, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}
}

// ── Ambient dust motes (canvas) ──────────────────────────────────────────────
// A few dozen slow-drifting warm motes give the dungeon air and depth without
// obscuring the art. Deterministic per-index drift (no RNG churn), low alpha.
const MOTES = Array.from({ length: 36 }, (_, i) => ({
	px: (i * 137.5) % 1,
	py: (i * 61.8) % 1,
	sp: 0.4 + ((i * 7) % 10) / 14,
	ph: (i * 0.7) % 6.28,
	r: 0.8 + ((i * 3) % 5) / 4,
}));
function drawAmbient(ctx) {
	const dpr = window.devicePixelRatio || 1;
	const r = view.getBoundingClientRect();
	const t = platform.time.now() / 1000;
	ctx.save();
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	for (const m of MOTES) {
		const x = ((m.px + t * 0.008 * m.sp) % 1) * r.width;
		const y = ((m.py + Math.sin(t * 0.3 + m.ph) * 0.02 + t * 0.004 * m.sp) % 1) * r.height;
		const a = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(t * 0.8 + m.ph));
		ctx.globalAlpha = a;
		ctx.fillStyle = "#d8b47a";
		ctx.beginPath();
		ctx.arc(x, y, m.r, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();
}

// ── Atmospheric vignette (canvas) ────────────────────────────────────────────
// A subtle radial edge-darkening gives the world spatial depth and draws the
// eye to the party at center, without obscuring the art (host presentation).
function drawVignette(ctx) {
	const dpr = window.devicePixelRatio || 1;
	const r = view.getBoundingClientRect();
	ctx.save();
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	const g = ctx.createRadialGradient(
		r.width / 2,
		r.height / 2,
		Math.min(r.width, r.height) * 0.35,
		r.width / 2,
		r.height / 2,
		Math.max(r.width, r.height) * 0.75,
	);
	g.addColorStop(0, "rgba(0,0,0,0)");
	g.addColorStop(1, "rgba(0,0,0,0.32)");
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, r.width, r.height);
	ctx.restore();
}

// ── Trap detection highlight (canvas) ────────────────────────────────────────
// "find traps" outlines trapped regions: red until detected, green after
// (GemRB shows detected traps via the thief's FindTraps skill). Host overlay.
function drawTraps(ctx) {
	if (!sim?.map || !el("hl-traps")?.checked) return;
	const k = 1 / camera.scale;
	for (const ip of sim.map.infoPoints ?? []) {
		if (!ip.trapped || !ip.bbox) continue;
		ctx.save();
		ctx.strokeStyle = ip.trapDetected ? "#78ffaf" : "#ff5a4e";
		ctx.lineWidth = 1.5 * k;
		ctx.setLineDash([5 * k, 3 * k]);
		ctx.strokeRect(ip.bbox.x, ip.bbox.y, ip.bbox.w, ip.bbox.h);
		ctx.restore();
	}
}

// ── Day/night ambient tint (canvas) ──────────────────────────────────────────
// GemRB reloads area visuals on the day/night rollover (per-area light tables);
// the sim has no per-area light data, so the host applies a subtle global night
// tint (documented deviation). Screen-space overlay above the world raster.
function drawTint(ctx) {
	if (!sim || !el("hl-tint")?.checked || isDay(sim.game)) return;
	const dpr = window.devicePixelRatio || 1;
	const r = view.getBoundingClientRect();
	ctx.save();
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.fillStyle = "rgba(8, 12, 40, 0.28)";
	ctx.fillRect(0, 0, r.width, r.height);
	ctx.restore();
}

// ── Mini actor info on mouse hover ───────────────────────────────────────────
// User request: mini character/NPC info (hp / race / hostility / …) visible by
// just hovering. Deviation, stated per the parity law: upstream GemRB has
// tooltips only for GUI-chrome content — the Tooltip widget (GUI/Tooltip.h:35,
// built by Interface::CreateTooltip Interface.cpp:1973, hung on the
// WindowManager WindowManager.cpp:37, content fed from tooltips.2da
// ItemMgr.h:29 via Item.h:123, plus worldmap points of interest
// WorldMap.h:66) — world-space actors get no tooltip anywhere in the tree.
// The hovered creature's HP bar is a canvas affordance we ported earlier.
// This DOM chip above the head is therefore a web-native convenience, but
// every byte it shows is live sim state: hp/hpMax (Actor stats), race/class
// from the parsed CRE via the IDS tables, and the hostility verdict from the
// same law the interaction cursor uses (isHostileTo ≡ GameControl.cpp:1435,
// isTalkable ≡ :1462).
const actorTip = el("actor-tip");
function actorTipLines(a) {
	// Minimal graphical readout: name, one HP bar, one colored status line.
	// No duplicated canvas label/bar, no raw class/EA ids or THAC0 noise.
	const lines = [];
	lines.push([
		"tip-head",
		actorNames.get(a) ?? a.shortName ?? a.scriptName ?? a.creResRef ?? `#${a.globalId}`,
	]);
	if (a.hp !== undefined) {
		lines.push([
			"tip-hp",
			`${Math.max(0, Math.round(a.hp))}/${a.hpMax ?? "?"}`,
			[Math.max(0, Math.round(a.hp)), a.hpMax ?? 0],
		]);
	}
	const ea = a.allegiance ?? 0;
	const hostile = isHostileTo(ea);
	const status = hostile ? "hostile" : isTalkable(ea) ? "talkable" : "friendly";
	const ac = a.stats?.getSignedStat(STAT.AC) ?? a.ac;
	const meta = ac !== undefined ? ` · AC ${ac}` : "";
	lines.push([
		hostile ? "tip-bad" : hostile === false && isTalkable(ea) ? "tip-ok" : "tip-sub",
		`● ${status}${meta}`,
	]);
	return lines;
}
/** Rebuild only when the rendered content actually changed (draw runs at rAF). */
let tipKey = "";
function updateActorTip(a) {
	if (!sim || !a || a === sim.pc) {
		actorTip.hidden = true;
		tipKey = "";
		return;
	}
	const lines = actorTipLines(a);
	const key = `${a.globalId}|${lines.map((l) => l.join(":")).join("|")}`;
	if (key !== tipKey) {
		tipKey = key;
		actorTip.replaceChildren();
		for (const [cls, text, bar] of lines) {
			const div = document.createElement("div");
			if (cls) div.className = cls;
			if (bar) {
				// tip-hp: graphical bar (health-tinted) + compact numeric readout.
				const prog = document.createElement("progress");
				prog.value = bar[0];
				prog.max = bar[1] || 1;
				const frac = bar[1] ? bar[0] / bar[1] : 0;
				prog.className = frac <= 0.25 ? "hp-low" : frac <= 0.5 ? "hp-mid" : "hp-ok";
				const num = document.createElement("span");
				num.className = "tip-num";
				num.textContent = text;
				div.append(prog, num);
			} else {
				div.textContent = text;
			}
			actorTip.append(div);
		}
	}
	// Head-anchored projection: the same world→screen transform the hover HP
	// bar paints with (phase 3), lifted above the name glyph.
	const sx = a.pos.x * camera.scale + camera.tx;
	const sy = (a.pos.y - labelAnchor(a) - 12) * camera.scale + camera.ty;
	actorTip.hidden = false;
	const r = view.getBoundingClientRect();
	const w = actorTip.offsetWidth;
	const h = actorTip.offsetHeight;
	actorTip.style.left = `${Math.max(2, Math.min(sx - w / 2, r.width - w - 2))}px`;
	actorTip.style.top = `${Math.max(2, sy - h)}px`;
}

// ── Interaction model ──────────────────────────────────────────────────────
// The decision law lives in the sim (packages/sim/src/interaction.js, the
// port of GemRB's GUI cursor + Handle* chain: hostile→Attack :1435/:2285,
// talkable→Talk :1462/:2282, container→Pick :2294/:1993, door→HandleDoor
// :2036–2064, walk-first for
// things you are not touching :2313). The host only projects it: the popup
// menu is DOM, the set of actions is engine state. Deviations (documented in
// docs/engine/specs/interaction.md): right button opens the action menu
// and drags the map. Container actions gate on INTERACT_RANGE_PX, walking into reach first
// (GemRB has no range check, GSUtils.cpp:1512; walk-then-act was its answer
// to the same problem). Doors bypass that gate: their ToggleDoor/PickLock/
// BashDoor opcodes walk the actor themselves (Actions.cpp:2651/2563/6633),
// which is how upstream issues them anyway.
/** {target, actionId} queued when an action is issued out of reach. */
let pendingAction = null;
/** Screen px of the most recent viewport click / menu point; the chest
 * window appears here (user request: "chest loot can appear near the
 * mouse click"), carried through the queued walk-then-act path too. */
let lastClick = null;

function pickTarget(offsetX, offsetY) {
	const wx = (offsetX - camera.tx) / camera.scale;
	const wy = (offsetY - camera.ty) / camera.scale;
	return hoverTarget({ map: sim.map, pos: { x: wx, y: wy }, pickActor: pickActorWorld });
}

function targetPos(target) {
	if (target.kind === "actor") return target.actor.pos;
	return target.container?.pos ?? target.door?.pos;
}

/**
 * GameControl::HandleDoor (GameControl.cpp:2036–2064) projected onto the
 * engine action queue. Upstream: normal-mode door click stamps TRIGGER_CLICKED
 * (0x70) on the door with the actor's globalID (:2048–2051), then queues
 * NIDSpecial9() = ToggleDoor with int0Parameter = door->GetGlobalID()
 * (:2056–2060); Attack mode queues BashDoor (:2045–2047) and Pick mode
 * TryToPick → PickLock on the door object (:1830–1836, RemoveTraps when
 * trapped AND detected — queued as the real removetraps opcode since round 74).
 * Unlike the container seam these verbs run through the real engine opcodes
 * (script-actions ToggleDoor/PickLock/BashDoor/RemoveTraps, rounds 71+74) — dispatch is by
 * lowercased name ("toggledoor" has no ACTION.ids entry, scriptable.js
 * handlerFor); the object operand is the classic selector layout (id at
 * fields[0]) game.resolveObject accepts, which scans map.doors (round 69).
 * No host walk gate: each opcode walks itself via MoveNearerTo within
 * MAX_OPERATING_DISTANCE 40 px (Actions.cpp:2651/2513/2563/6633) — closer to
 * upstream than the container path's :2313 host-side walk-first.
 */
function orderDoor(door, actionId) {
	const label = door.scriptName || "door";
	const base = { int0: 0, int1: 0, int2: 0, str0: "", str1: "", objects: [] };
	if (actionId === "open") {
		door.addTrigger(TRIGGER_CLICKED, sim.pc.globalId); // :2048–2051
		sim.pc.queueActions([{ ...base, name: "toggledoor", int0: door.globalId }], sim.game);
		status(`door → ${label}`);
		return;
	}
	if (actionId === "lockpick") {
		sim.pc.queueActions(
			[{ ...base, name: "picklock", object: { fields: [door.globalId] } }],
			sim.game,
		);
		status(`pick lock → ${label}`);
		return;
	}
	if (actionId === "bash") {
		sim.pc.queueActions(
			[{ ...base, name: "bashdoor", object: { fields: [door.globalId] } }],
			sim.game,
		);
		status(`bash door → ${label}`);
		return;
	}
	if (actionId === "disarm") {
		// Round 74: the menu verb queues the real RemoveTraps opcode
		// (Actions.cpp:2439–2518, ACTION.ids 28) instead of calling the
		// host seam directly — the engine self-walks (MoveNearerTo 40 px),
		// gates on Trapped && TrapDetected, runs Highlightable::TryDisarm
		// (spring-on-fail included) and SetWaits. The previous direct
		// tryDisarm duck-type was the documented round-73 deviation.
		sim.pc.queueActions(
			[{ ...base, name: "removetraps", object: { fields: [door.globalId] } }],
			sim.game,
		);
		status(`disarm → ${label}`);
		return;
	}
}

/** Run an action now (assumed in range or movement-independent). */
function executeAction(target, actionId) {
	if (actionId === "move") return; // the walk order was the action itself
	if (actionId === "attack") {
		orderAttack(target.actor);
		return;
	}
	if (actionId === "talk") {
		sim.hover = target.actor;
		void startTalk();
		return;
	}
	if (target.kind === "door") {
		orderDoor(target.door, actionId);
		return;
	}
	// Thieving law executes in the sim model (packages/sim/src/thieving.js,
	// the port of Highlightable/Container + Actions.cpp TryPickLock :171–213,
	// TryBashLock :134–167, TryDisarm :270–316, Pickpockets :4647–4790,
	// UseContainer :5820–5862). The host supplies the seam objects (tables,
	// RNG, strings resolver, steal-slot search) and projects the result
	// events; triggers are recorded, see consumeThieving (deviation).
	const c = target.container;
	const tctx = {
		actor: sim.pc,
		rng: sim.game.rng,
		tables: sim.thieving.tables,
		strings: sim.thieving.strings,
		feedback: sim.game.feedbackLevel,
		partySize: sim.game.party.length || 1,
	};
	if (actionId === "open") {
		// GemRB UseContainer tail (Actions.cpp:5820–5862): TryUnlock first —
		// no key → ContLocked (FT_MISC) and stop; otherwise the container's
		// script gets TRIGGER_OPENED (trapped) or TRIGGER_HARMLESS_OPENED
		// (0x9d), then TriggerTrap runs. openContainer models the law.
		const r = openContainer(c, { ...tctx, party: sim.game.party });
		consumeThieving(r);
		if (r.ok) {
			c.opened = true; // our addition: open state for the view
			gameLog("trade", `opened ${c.name || "container"} · ${c.items.length} item(s)`);
			openContainerView(c, lastClick);
		} else {
			gameLog("status", `locked: ${c.name || "container"} (lock difficulty ${c.lockDifficulty})`);
		}
		return;
	}
	if (actionId === "lockpick") {
		const r = tryPickLock(c, tctx);
		consumeThieving(r);
		status(
			r.ok
				? `picked · ${c.name || "container"} unlocked`
				: `picked failed (difficulty ${c.lockDifficulty})`,
		);
		return;
	}
	if (actionId === "disarm") {
		const r = tryDisarm(c, tctx);
		consumeThieving(r);
		gameLog("status", r.ok ? `disarmed · trap gone` : `disarm failed · trap sprang (if any)`);
		return;
	}
	if (actionId === "bash") {
		const r = tryBashLock(c, tctx);
		consumeThieving(r);
		status(
			r.ok
				? `bashed open · ${c.name || "container"}`
				: `bash failed (difficulty ${c.lockDifficulty})`,
		);
		return;
	}
	if (actionId === "steal") {
		const r = pickpocket({ sender: sim.pc, victim: target.actor, ...tctx, findSlot: stealSlot });
		consumeThieving(r, target.actor);
		status(
			r.ok
				? `stole ${r.gold > 0 ? `${r.gold} gold` : "an item"}`
				: r.reason === "evil"
					? "cannot steal from that"
					: r.reason === "nothing"
						? "nothing worth stealing"
						: r.noticed
							? `spotted! ${target.actor.name ?? "victim"}`
							: "nothing stolen",
		);
		return;
	}
	gameLog("status", `${actionId}: mechanics not ported`);
}

/**
 * FindStealableItem seam (Actions.cpp:4692) over the victim's CRE inventory:
 * itemSlots 38→item indices (0xffff empty) + equip slots from the SLOTTYPE
 * layout. CRE record flags stand in for ITM header flags (deviation — real
 * ITM flags land with the inventory UI round).
 */
function stealSlot(victim) {
	const layout = sim.thieving.slot;
	const cre = victim?.cre;
	if (!layout || !cre) return -1;
	const slotCount = 39; // BG2 SLOT_MAX
	const items = new Array(slotCount).fill(null);
	const slots = cre.itemSlots ?? [];
	for (let s = 0; s < slotCount; s++) {
		const i = slots[s];
		if (i !== undefined && i !== 0xffff && i >= 0 && i < (cre.items?.length ?? 0))
			items[s] = cre.items[i];
	}
	const eq = equippedSlots(cre, layout);
	return findStealableItem({
		rng: sim.game.rng,
		items,
		slotFlags: layout.slotFlags,
		slotCount,
		equippedSlot: eq.equipped,
		shieldSlot: eq.shield,
	});
}

/**
 * Consume thieving result events (sim returns plain data — ported model has
 * no audio/target-mode subsystems, so sounds, verbal lines, autopause and
 * UI resets are recorded, not executed). Display events reuse the engine
 * message seam: the TLK resolves the strref and the message window paints
 * it, exactly like a script DisplayString projection. Triggers are recorded
 * only — GroundContainer is not a Scriptable, so no container script exists
 * to receive them (documented deviation, docs/engine/specs/thieving.md).
 */
function consumeThieving(result, victim = null) {
	// World-log phrasing helper: TLK display name once cached, else resref.
	const who = (a) => a?.name ?? actorNames.get(a) ?? a?.creResRef ?? a?.scriptName ?? "the victim";
	const subject = victim ? who(victim) : "the container";
	for (const ev of result.events ?? []) {
		switch (ev.kind) {
			case "display":
				sim.game.onDisplayString?.({
					owner: sim.pc,
					strref: ev.strref,
					text: null,
					kind: "msg",
					flags: ev.flags,
				});
				break;
			case "xp":
				sim.game.log.push(`xp +${ev.individual} (share of ${ev.xp})`);
				gameLog("world", `+${ev.individual} XP (shared ${ev.xp})`);
				gameLog("status", `You gain ${ev.individual} XP (shared ${ev.xp}).`);
				pushChar();
				break;
			case "steal-gold":
				addGold(sim.pc.inv, ev.amount); // party pool (Game::GoldTotal analogue)
				sim.game.log.push(`steal: ${ev.amount} gold`);
				gameLog("trade", `You lift ${ev.amount} gold from ${subject}.`);
				void pushTrade();
				pushChar();
				break;
			case "steal-item":
				// Host-side AddSlotItem (thieving.js deviation 5): the sim
				// already spliced the entry off the victim's CRE items; the
				// stack rides into the party inventory (usages[0]=count per
				// Inventory.cpp:550).
				addItem(
					sim.pc.inv,
					makeStack({
						resref: ev.item?.resRef ?? "??????",
						count: stackCount(ev.item),
						expired: ev.item?.expired ?? 0,
						flags: ev.item?.flags ?? 0,
					}),
				);
				sim.game.log.push(`steal: ${ev.item?.resRef ?? "?"} (slot ${ev.slot})`);
				gameLog(
					"trade",
					`You steal ${ev.item?.resRef ?? "an item"} from ${subject} (slot ${ev.slot}).`,
				);
				void pushTrade();
				pushChar();
				break;
			case "attacked":
				// BG2 Actions.cpp:4730–4736 AttackedBy: victim turns hostile on
				// the thief. The demo HUD already treats every non-party actor
				// as hostile, so this is recorded; hostility tables land with
				// the combat round.
				sim.game.log.push(`attacked: victim turns hostile on the thief`);
				gameLog("status", `${subject} turns hostile on your theft!`);
				break;
			default:
				// sound / verbal / autopause / ui — recorded only (no subsystem)
				sim.game.log.push(
					`thieving ${ev.kind}${ev.name ? ` ${ev.name}` : ""}${ev.id ? ` ${ev.id}` : ""}`,
				);
		}
	}
	for (const t of result.triggers ?? []) {
		sim.game.log.push(
			`trigger 0x${t.id.toString(16)} param ${t.param} (no container script listener yet)`,
		);
	}
}

// ── inventory & trade (chest) UI ─────────────────────────────────────────────
// The paperdoll/chest projection: pc.inv and the container's items (sim
// model, @grb/sim inventory.js) are the truth; the Preact windows render
// host-pushed view-ready stacks — TLK names and PNG icons resolved by
// apps/web/icons.js through the real ITM→BAM pipeline (host-resolves-text
// law, same as tlkStr for messages). Transfer handlers below are the only
// code path that moves stacks, and only via inventory.js functions — the
// host never splices model arrays itself (AGENTS.md rule 5).
// Deviation: BG2's paperdoll is a 40-slot grid with equipment slots and
// mouse drag-drop, and closing a container runs CloseContainer (Actions.cpp)
// against the container script; GroundContainer is not a Scriptable here,
// so close is view-only. Equipment and drop-to-ground land with their own
// rounds; see docs/engine/specs/inventory.md.

/** @type {object | null} the container whose chest window is open */
let activeContainer = null;

/** Placement-hint sequence: a window adopts {x,y,seq} only when seq is new,
 * so re-opening a chest at a new click re-places it even after drags. */
let hintSeq = 0;

/** @returns {Promise<{resref: string, count: number, name: string, url: string|null}[]>} */
async function tradeStacks(items) {
	return Promise.all(
		items.map(async (it) => {
			const meta = await icons.itemMeta(it.resref);
			return {
				resref: it.resref,
				count: stackCount(it),
				name: meta.name,
				url: await icons.iconUrl(meta.icon),
				weight: meta.weight ?? 0,
			};
		}),
	);
}

/** Push the current inventory + container models into the trade store. */
async function pushTrade() {
	if (!icons || !sim?.pc?.inv) {
		trade.set({ invOpen: false, container: null, invStacks: [], gold: 0, equipped: [] });
		return;
	}
	const inv = sim.pc.inv;
	const c = activeContainer;
	// equipable view: which backpack entries the slot matrix says may be worn
	// anywhere (CanEquipMask law, Interface.cpp:2972); the -1 cache miss in
	// itemTypeOf reads as "not yet equippable", the async fill fixes it.
	const ctx = sim.equip;
	/** ITM parses still in flight this pass; one re-push once they land so the
	 * equipable badge (and first-click equip) see real itemTypes. */
	const pending = [];
	const stacks = await Promise.all(
		inv.items
			// Backpack grid shows pack entries only (location < 0): BG2's
			// inventory screen splits carried items from worn slots — an
			// equipped entry lives in the paperdoll store below, never back
			// in the grid (its reappearance here let the probe re-equip the
			// same sword on every badge click, 2026-11-10). `idx` keeps the
			// raw inv.items index for the put/equip verbs (the UI position
			// renumbers now that worn entries are hidden).
			.map((it, i) => ({ it, i }))
			// (location is optional in the entry model; chargen omits it)
			.filter(({ it }) => (it.location ?? -1) < 0)
			.map(async ({ it, i }) => {
				const meta = await icons.itemMeta(it.resref);
				let equipable = false;
				if (ctx?.matrix) {
					const t = ctx.itemTypeOf(it.resref);
					if (t === -1) {
						// cold cache: re-push once the ITM header resolves
						pending.push(ctx.itemFor(it.resref).ready); // fills cache
					} else {
						equipable = canEquipType(ctx.matrix, t, SLOT_ANY);
					}
				}
				return {
					idx: i,
					resref: it.resref,
					count: stackCount(it),
					name: meta.name,
					url: await icons.iconUrl(meta.icon),
					weight: meta.weight ?? 0,
					equipable,
				};
			}),
	);
	const weight = stacks.reduce((a, s) => a + (s.weight ?? 0) * s.count, 0);
	// Equipped strip / char-sheet tiles: paperdoll slots that hold an entry.
	const eq = ctx ? equippedBySlot(inv) : {};
	const equipped = [];
	for (const [slotStr, entry] of Object.entries(eq)) {
		const slot = Number(slotStr);
		const meta = await icons.itemMeta(entry.resref);
		equipped.push({
			slot,
			label: slotLabel(slot),
			resref: entry.resref,
			name: meta.name,
			url: await icons.iconUrl(meta.icon),
		});
	}
	equipped.sort((a, b) => a.slot - b.slot);
	trade.set({
		...trade.get(),
		invStacks: stacks,
		equipped,
		gold: inv.gold,
		weight,
		container: c ? { name: c.name || "container", stacks: await tradeStacks(c.items) } : null,
	});
	if (pending.length) {
		void Promise.all(pending).then(() => pushTrade()); // one badge refresh pass
	}
}

/** Push the character sheet snapshot from live PC state (rule 5: read-only). */
/**
 * Write a chargen roll onto an actor — the boot path (fresh PC) and the "New
 * hero" button (reroll the live PC in place) share this seam so both stay
 * identical. Model fields only (rule 5: no presentation here); the host
 * re-pushes its stores after. Worn items die with the inventory rebuild, so
 * their equip effects are torn down first (removeEquipEffects, slot default
 * SLOT_ALL, sim/equip-effects.js:118).
 */
function applyChargen(pc, gen) {
	removeEquipEffects({ owner: pc }); // before the kit swap: no orphaned fx
	pc.name = gen.name;
	pc.animId = gen.animId; // human paperdoll body 0x6100/0x6110 (AVATARS.2DA)
	pc.sex = gen.sex;
	pc.colors = gen.colors; // 7 color bytes [metal,minor,major,skin,leather,armor,hair]
	pc.hp = gen.hpMax;
	pc.hpMax = gen.hpMax; // per-class HP law (sim/levelup.js), no CON bonus (CONMOD.2DA absent)
	pc.ac = gen.ac;
	pc.thac0 = gen.thac0;
	pc.numAttacks = gen.numAttacks;
	pc.level = gen.level;
	pc.xp = gen.xp;
	pc.className = gen.class;
	pc.classId = { mage: 1, fighter: 2, thief: 4 }[gen.class]; // BG2 CLASS.IDS
	pc.spells = gen.spells; // mage innate list; engine state, projected by windows
	// Explicit model stats (thieving.js seam — never the legacy ×10 CRE
	// bytes): strength feeds the bash bonus (strengthBonus col 2,
	// Interface.cpp:3955–3970); level feeds XP tables (XPBONUS.2DA); the
	// thieving spread keeps lockpick/bash/disarm/steal exercisable (thief
	// only since round 83; others hold zeros).
	pc.strength = gen.stats.strength;
	pc.dexterity = gen.stats.dexterity;
	pc.constitution = gen.stats.constitution;
	pc.intelligence = gen.stats.intelligence;
	pc.wisdom = gen.stats.wisdom;
	pc.charisma = gen.stats.charisma;
	pc.strengthExtra = 0;
	pc.thieving = gen.thieving;
	// Natural armor goes in as the base (Actor::SetNatural →
	// BaseStats[IE_ARMORCLASS], CombatInfo.cpp:106–114). On boot pc.stats is
	// seeded just below this call; on reroll the table survives and only the
	// AC line is rewritten.
	pc.stats?.setBase(STAT.AC, gen.ac);
	pc.stats?.setBase(STAT.XP, gen.xp);
	pc.stats?.setBase(STAT.WIS, gen.stats.wisdom);
	// Party inventory (makeInventory → {items, gold} — packages/sim/src/
	// inventory.js): stacks are engine-shaped entries, gold is the party
	// pool. Fresh roll ⇒ clear + refill, worn entries included.
	if (!pc.inv) pc.inv = makeInventory();
	pc.inv.items.length = 0;
	for (const it of gen.items) addItem(pc.inv, makeStack({ resref: it.resref, count: it.count }));
	pc.inv.gold = gen.gold;
}

function pushChar() {
	const pc = sim?.pc;
	if (!pc) {
		char.set({ ...char.get(), snapshot: null });
		return;
	}
	char.set({
		...char.get(),
		snapshot: {
			name: pc.name ?? "player",
			class: pc.className ?? "thief",
			level: pc.level ?? 1,
			xp: pc.xp ?? 0,
			hp: pc.hp,
			hpMax: pc.hpMax,
			// Effective AC: the stat table's Modified line (natural base +
			// whatever the worn items feed through the fx queue;
			// ArmorClass::RefreshTotal, CombatInfo.cpp:88–94).
			ac: pc.stats ? pc.stats.getSignedStat(STAT.AC) : pc.ac,
			thac0: pc.thac0,
			// Doubled encoding (CREImporter.cpp:1302–1305): APR = stored/2.
			// Read the Modified stat first so haste/equipment APR effects
			// show up live (applyHasteApr writes past the clamp); the field
			// is the boot fallback for actors with no seeded slot.
			attacks: `${pc.stats?.getSignedStat(STAT.APR) || pc.numAttacks || 0}/2`,
			gold: pc.inv?.gold ?? 0,
			stats: {
				strength: pc.strength,
				dexterity: pc.dexterity,
				constitution: pc.constitution,
				intelligence: pc.intelligence,
				wisdom: pc.wisdom,
				charisma: pc.charisma,
			},
			thieving: pc.thieving ?? null,
			portrait: recordPortraits.get(pc) ?? null,
		},
	});
	if (recordPortraits.has(pc)) return;
	// Portrait resolves off the critical path (CRE BMP via portraits.js).
	const portraitService = portraits;
	void portraitService?.portraitUrl(pc.creResRef).then(async (original) => {
		const url = original ?? (await portraitService.placeholderUrl(true));
		if (!url || sim?.pc !== pc) return;
		recordPortraits.set(pc, url);
		const cur = char.get();
		if (cur.snapshot) char.set({ ...cur, snapshot: { ...cur.snapshot, portrait: url } });
	});
}

async function pushSpells() {
	const pc = sim?.pc;
	if (!pc) {
		spells.set({ ...spells.get(), known: [], memorized: [] });
		return;
	}
	let cre = pc.cre;
	if (!cre && pc.creResRef && game?.scheduler) {
		try {
			const b = await game.scheduler.getBytes(pc.creResRef, TYPE_BY_EXT.cre);
			cre = parseCre({ name: pc.creResRef, bytes: b });
		} catch {
			cre = null;
		}
	}
	const known = [];
	for (const sp of cre?.knownSpells ?? []) {
		let name = sp.resRef;
		let url = null;
		try {
			const b = await game.scheduler.getBytes(sp.resRef, TYPE_BY_EXT.spl);
			const spl = parseSpl({ name: sp.resRef, bytes: b });
			name = (await tlkStr(spl.spellNameIdentified ?? spl.spellName)) || sp.resRef;
			url = (await icons?.iconUrl(spl.spellbookIcon)) ?? null;
		} catch {
			/* keep resref */
		}
		known.push({ resRef: sp.resRef, level: sp.level, name, url });
	}
	known.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
	const memoList = cre?.memorizedSpells ?? [];
	const memorized = memoList.map((m) => m.resRef ?? m);
	// a resRef is "spent" when every memorized copy has been cast (flags bit0=0)
	const spent = [
		...new Set(
			memorized.filter((r) => !memoList.some((m) => (m.resRef ?? m) === r && (m.flags ?? 1) & 1)),
		),
	];
	// castSpellNow delivers the SPL payload through the world spellLoader;
	// available once an area (and thus the loader) is booted.
	spells.set({
		...spells.get(),
		known,
		memorized,
		spent,
		castable: Boolean(sim?.game?.spellLoader),
	});
}
function toggleSpellbook(open = !spells.get().open) {
	autoPauseOnOpen(open);
	spells.set({ ...spells.get(), open });
	if (open) void pushSpells();
}
function toggleMap(open = !mapUi.get().open) {
	autoPauseOnOpen(open);
	mapUi.set({ ...mapUi.get(), open });
}

// P8 auto-pause preference: opening a management panel pauses only if the
// user opted in; never auto-resume a game that was already paused.
function autoPauseOnOpen(open) {
	if (open && prefs.get().autoPause && sim && !sim.paused) {
		sim.paused = true;
		setChip({ paused: true });
	}
}

function toggleChar(open = !char.get().open) {
	autoPauseOnOpen(open);
	char.set({ ...char.get(), open });
	if (open) pushChar();
}

// The equipment paperdoll (#equip) has its own toggle, independent of the
// character sheet (user request 2026-11-09).
function toggleEquip(open = !char.get().equipOpen) {
	autoPauseOnOpen(open);
	char.set({ ...char.get(), equipOpen: open });
	if (open) pushChar();
}

// Equip actions bound once at boot (the windows call them through the store;
// sim/equip.js owns the law, we project results into the game log).
/** World-event line when equipment moves the armor class (status category).
 * GemRB prints nothing for equipping stat bonuses — deviation: the user
 * asked the game log to carry world state, and the AC line moving is the
 * visible half of the equipping-effect law we just ported. */
function announceArmorClassChange(owner, before) {
	const after = owner.stats?.getSignedStat(STAT.AC);
	if (before === undefined || after === undefined || after === before) return;
	gameLog("status", `Your armor class becomes ${after}.`);
}

/** The equip/unequip recompute pass: the same resetStats→refresh→endPass the
 * worldTick runs (map.js updateEffects, Map.cpp:1602–1609), preceded by the
 * UpdateOnMove sweep (Map.cpp:424, sim/map.js updateScripts) that removes
 * JUST_EXPIRED tombstones. Without the sweep, an unequipped item's bonus
 * would ride one extra refresh pass (the tombstone law, effects.js); GemRB's
 * per-tick Cleanup guarantees it is gone within the same tick, so we pay the
 * sweep up front and the sheet/log land the true AC on the click's beat. */
function refreshEquipPass(owner) {
	owner.fxqueue?.cleanup();
	sim.map.updateEffects(sim.game);
}

let syncWeaponDice = null; // set by bindTradeUi to the melee-dice re-deriver

function bindTradeUi() {
	// The PC's melee dice follow the equipped weapon: GemRB swings the main-
	// hand item's melee extended header (GetCombatDetails ← Item::
	// GetWeaponHeaderNumber, Item.cpp:119–138; bonuses applied at Actor.cpp:
	// 6994–7004) and falls back to the fist item when nothing suitable is
	// carried (:7125–7133). Deviations: we re-derive on equip/unequip clicks
	// instead of per-attack, and the main hand is sim/equip.js
	// equippedMainHand's selection (no CRE equipped word / dual wield).
	// Projection is the same combat.js weaponInfoFromHeader the boot path
	// uses, so range/rechargeFlags/altDice cannot drift between the two
	// writers (audit P09). Null dice leave combat.attackRoll on its FIST.
	const syncEquippedWeapon = async (owner) => {
		const ctx = sim?.equip;
		if (!ctx || !owner) return;
		const { slot: mainSlot, entry: carried } = equippedMainHand(ctx);
		const item = carried ? ctx.itemFor(carried.resref) : null;
		// The header table only exists after the ITM parse (cached promise).
		await item?.ready?.catch(() => {});
		owner.weapon = weaponInfoFromHeader(item?.weapon, carried?.resref, item);
		// Dual-wield: project the off-hand weapon (null for a shield / empty).
		const { entry: off } = equippedOffHand(ctx, mainSlot);
		const offItem = off ? ctx.itemFor(off.resref) : null;
		await offItem?.ready?.catch(() => {});
		owner.offhandWeapon = weaponInfoFromHeader(offItem?.weapon, off?.resref, offItem);
	};
	// The "New hero" reroll re-derives the melee dice too; expose the seam
	// without hoisting the whole trade binder.
	syncWeaponDice = syncEquippedWeapon;
	bindEquipHandlers({
		equip: async (index) => {
			const ctx = sim?.equip;
			if (!ctx) return gameLog("status", "equipment tables unavailable");
			const target = ctx.inv.items[index]; // capture before the move
			if (!target) return;
			// The ITM facts must resolve before the slot law runs: equip.js
			// reads itemType synchronously (equipEntry, Inventory.cpp:586's
			// CanEquipMask on the loaded item), the parse here is async.
			// GemRB's AddSlotItem never runs on a half-loaded item; our seam
			// is awaiting entry.ready before dispatch. Without this the FIRST
			// click on any not-yet-cached item saw itemType -1 → "cannot be
			// equipped" (the equip-never-works report).
			const entry = ctx.itemFor(target.resref);
			await entry.ready;
			if (ctx.inv.items[index] !== target) return; // stale click
			const r = autoEquip({ ...ctx, index });
			if (!r.ok) {
				void icons
					.itemMeta(target.resref)
					.then((m) => gameLog("status", `${m.name} cannot be equipped`));
				return;
			}
			void (async () => {
				const m = await icons.itemMeta(target.resref);
				gameLog("world", `equipped ${m.name} → ${slotLabel(r.slot)}`);
				gameLog("trade", `You equip ${m.name} (${slotLabel(r.slot)}).`);
				if (r.swapped) {
					const s = await icons.itemMeta(r.swapped.resref);
					gameLog("trade", `${s.name} goes back to your backpack.`);
				}
				// Equipping feature block → the wearer's fx queue (Inventory::
				// AddSlotEffects, Inventory.cpp:173–200 via Item.cpp:45–108; law
				// in sim/equip-effects.js). The slot's effects go first even
				// when the new item carries none — GemRB's EquipItem removes
				// the outgoing item's slot effects (RemoveSlotEffects, :205–214)
				// before adding the incoming one's.
				const owner = sim.pc;
				const acBefore = owner.stats?.getSignedStat(STAT.AC);
				removeEquipEffects({ owner, slot: r.slot });
				if (entry.equippingEffects.length) {
					applyEquipEffects({
						owner,
						effects: entry.equippingEffects,
						resref: target.resref,
						slot: r.slot,
						game: sim.game,
					});
				}
				// Immediate recompute (the same Map::UpdateEffects pass the
				// worldTick would run, Map.cpp:1602–1609) so the sheet/log land
				// the new AC on the click's beat, not a tick later.
				refreshEquipPass(owner);
				announceArmorClassChange(owner, acBefore);
				await syncEquippedWeapon(owner); // combat dice follow the slot
				await pushTrade();
				pushChar();
			})();
		},
		unequip: (slot) => {
			const ctx = sim?.equip;
			if (!ctx) return;
			const r = unequipSlot({ inv: ctx.inv, slot });
			if (!r.ok) return;
			void (async () => {
				const m = await icons.itemMeta(r.entry.resref);
				gameLog("world", `unequipped ${m.name}`);
				gameLog("trade", `You unequip ${m.name} (${slotLabel(slot)}).`);
				// The slot's equipping effects leave with the item
				// (RemoveSlotEffects → RemoveEquippingEffects, Inventory.cpp:
				// 205–214 → EffectQueue.cpp:1396–1408).
				const owner = sim.pc;
				const acBefore = owner.stats?.getSignedStat(STAT.AC);
				removeEquipEffects({ owner, slot });
				refreshEquipPass(owner);
				announceArmorClassChange(owner, acBefore);
				await syncEquippedWeapon(owner); // the slot's dice leave with it
				await pushTrade();
				pushChar();
			})();
		},
		// "⌖ center pair": the user asked the two trade panes to always be
		// findable — bumping centerSeq asks windows.jsx to snap them to a
		// centered left/right pair (web convenience, no GemRB precedent).
		center: () => {
			trade.set({
				...trade.get(),
				chestHint: null,
				invHint: null,
				centerSeq: trade.get().centerSeq + 1,
			});
		},
	});
}

function openContainerView(c, at = null) {
	activeContainer = c;
	// Chest appears at the click that opened it (user request); a fresh seq
	// each open so windows.jsx adopts the new hint even when it was dragged.
	const seq = ++hintSeq;
	trade.set({
		...trade.get(),
		invOpen: true,
		chestHint: at ? { x: at.x, y: at.y, seq } : null,
		invHint: at ? { x: Math.max(8, at.x - 380), y: at.y, seq } : null,
	});
	bindTradeHandlers({
		take: (i) => {
			const r = takeFromContainer(c, sim.pc.inv, i);
			void (async () => {
				if (r) {
					const m = await icons.itemMeta(r.resref);
					gameLog(
						"trade",
						`You take ${stackCount(r)} × ${m.name} from ${c.name || "the container"}.`,
					);
				}
				await pushTrade();
				pushChar();
			})();
		},
		put: (i) => {
			const r = putIntoContainer(sim.pc.inv, c, i);
			void (async () => {
				if (r) {
					const m = await icons.itemMeta(r.resref);
					gameLog(
						"trade",
						`You place ${stackCount(r)} × ${m.name} into ${c.name || "the container"}.`,
					);
				}
				await pushTrade();
				pushChar();
			})();
		},
		close: closeContainerView,
	});
	void pushTrade();
}

function closeContainerView() {
	if (activeContainer) activeContainer.opened = false; // view state (our addition)
	activeContainer = null;
	trade.set({ ...trade.get(), container: null });
}

/** Trade windows die with the sim (new area → new synthetic PC, new map). */
function resetTradeUi() {
	closeContainerView();
	trade.set({ invOpen: false, container: null, invStacks: [], gold: 0 });
}

function toggleInventory() {
	const open = !trade.get().invOpen;
	autoPauseOnOpen(open);
	trade.set({ ...trade.get(), invOpen: open });
	if (open) void pushTrade();
}

/**
 * Issue an action on a target: run it when in reach, otherwise order the
 * walk first and run it on arrival — GemRB GameControl.cpp:2313 creates the
 * movement before queueing the action.
 */
function performAction(target, actionId) {
	if (!sim?.pc || sim.traveling || sim.game.cutSceneMode) return;
	pendingAction = null; // a new order drops the previous queued one
	if (target.kind === "region") {
		const actor = selectableParty().find((member) => sim.selectedParty.has(member));
		if (actor) sim.map.clickRegion(target.region, actor, sim.game);
		return;
	}
	if (target.kind === "door") {
		// Doors bypass the INTERACT_RANGE_PX host walk gate: the door
		// opcodes walk the actor themselves (see orderDoor), exactly as
		// HandleDoor queues them regardless of distance (:2036–2064).
		if (actionId === "move") walkToWorld(target.door.pos.x, target.door.pos.y);
		else executeAction(target, actionId);
		return;
	}
	const pos = targetPos(target);
	if (inInteractRange(sim.pc.pos, pos)) {
		executeAction(target, actionId);
		return;
	}
	pendingAction = { target, actionId };
	if (!walkToWorld(pos.x, pos.y, INTERACT_RANGE_PX)) {
		pendingAction = null;
		return;
	}
	// keep the plain walk status shape (e2e matches "walking → … ticks N")
	status(
		`walking → (${Math.round(pos.x)}, ${Math.round(pos.y)}) to ${actionId} · ticks ${sim.game.gameTime}`,
	);
}

// --- context action menu ---------------------------------------------------
// Right-click opens an HTML popup of availableActions(). GemRB BG2 has no
// popup menu — the TargetMode buttons in its control bar present the same
// Talk/Attack/Pick verbs (GameControl.cpp:2282–2294); the menu is the web
// float-menu presentation (PST HAS_FLOAT_MENU precedent) of the same sim law.
const ctxMenu = el("ctx-menu");
function closeCtxMenu() {
	ctxMenu.hidden = true;
	ctxMenu.replaceChildren();
}
function openCtxMenu(sx, sy, target) {
	closeCtxMenu();
	const actions = availableActions({ actor: sim.pc, target });
	if (target.kind === "actor") {
		actions.push({ id: "inspect", label: "Inspect", enabled: true }); // web affordance
	}
	for (const a of actions) {
		const b = document.createElement("button");
		b.dataset.action = a.id;
		b.textContent = a.label;
		b.disabled = !a.enabled;
		if (a.reason) b.title = a.reason; // the GemRB refusal, grayed (IE_CURSOR_GRAY)
		b.addEventListener("click", () => {
			closeCtxMenu();
			if (!a.enabled) return;
			lastClick = { x: sx, y: sy };
			if (a.id === "inspect") openInspect(target.actor);
			else if (a.id === "move") orderWalk(sx, sy);
			else performAction(target, a.id);
		});
		ctxMenu.append(b);
	}
	ctxMenu.hidden = false;
	// Clamp inside the stage (the view fills it inset:0, so canvas offsets
	// are stage offsets).
	const r = view.getBoundingClientRect();
	const w = ctxMenu.offsetWidth;
	const h = ctxMenu.offsetHeight;
	ctxMenu.style.left = `${Math.max(4, Math.min(sx, r.width - w - 4))}px`;
	ctxMenu.style.top = `${Math.max(4, Math.min(sy, r.height - h - 4))}px`;
}
window.addEventListener("pointerdown", (e) => {
	if (!(e.target === view && e.button === 2) && !ctxMenu.hidden && !ctxMenu.contains(e.target))
		closeCtxMenu();
	if (itemDetail.get().open && !e.target.closest?.(".grb-item-detail"))
		itemDetail.set({ ...itemDetail.get(), open: false });
});

// --- creature inspector ---------------------------------------------------
// Debug affordance (web-native): i-on-hover / left-click / right-click menu
// opens the #inspect window with a snapshot of the actor's parsed CRE +
// live sim state (creature-info.js), refreshed twice a second while open so
// HP/effect/position rows prove the "shown/updated" halves of the pipeline.
let inspectActor = null;
/** @type {Map<string, {symbolOf: (v: number) => string|undefined}>|null} */
let inspectIds = null;
function inspectSnapshot() {
	if (!inspectActor) return;
	const alive = Boolean(sim?.map.actors.includes(inspectActor));
	inspect.set({
		open: true,
		snapshot: creatureSnapshot(inspectActor, {
			tlk: (id) => tlkCache.get(id) ?? null,
			ids: inspectIds ?? undefined,
			alive,
		}),
	});
}
function closeInspect() {
	inspectActor = null;
	inspect.set({ open: false, snapshot: null });
}
function openInspect(actor) {
	if (!actor) return;
	inspectActor = actor;
	if (actor.longNameStrRef >= 0) void tlkStr(actor.longNameStrRef).then(() => inspectSnapshot());
	if (!inspectIds && game)
		void loadIdsTables(game).then((t) => {
			inspectIds = t;
			inspectSnapshot();
		});
	inspectSnapshot();
}
setInterval(() => {
	if (inspectActor && inspect.get().open) inspectSnapshot();
}, 500);

// --- party + action docks (P3, spec §8/§9) -------------------------------
// Projections pushed from sim state; clicks return through bindDockHandlers
// so dock, canvas clicks and the context menu share one law.
function pushParty() {
	if (!sim) {
		party.set({ members: [] });
		return;
	}
	const members = selectableParty().map((a) => ({
		id: a.globalId,
		name: a.name ?? a.shortName ?? `#${a.globalId}`,
		hp: a.hp ?? 0,
		hpMax: a.hpMax ?? 0,
		selected: sim.selectedParty.has(a),
		protagonist: a === sim.pc,
		dead: (a.hp ?? 0) <= 0,
		sleep: Boolean(a.stats?.stateGet(STATE_SLEEP)),
		held: Boolean(a.stats?.stateGet(STATE_HELPLESS)),
		poison: Boolean(a.stats?.stateGet(0x4000)), // STATE_POISONED (ie_stats.h)
		url: partyPortraits.get(a) ?? null,
	}));
	party.set({ members });
	for (const m of members) {
		if (m.url) continue;
		const actor = sim.game.party.find((p) => p.globalId === m.id);
		const portraitService = portraits;
		void portraitService?.portraitUrl(actor?.creResRef).then(async (original) => {
			const url = original ?? (actor === sim?.pc ? await portraitService.placeholderUrl() : null);
			if (!url) return;
			if (!sim?.game.party.includes(actor)) return;
			partyPortraits.set(actor, url);
			const cur = party.get();
			const mine = cur.members.find((x) => x.id === m.id);
			if (!mine || mine.url === url) return;
			party.set({ members: cur.members.map((x) => (x.id === m.id ? { ...x, url } : x)) });
		});
	}
}

bindDockHandlers({
	selectAll() {
		// GUICommon.py:92–93 / Game.cpp:575: the web host selects the
		// eligible party in its current area.
		if (!sim || sim.traveling || sim.game.cutSceneMode || sim.game.activeDialog) return;
		sim.selectedParty = new Set(selectableParty());
		pushParty();
		draw();
	},
	stop() {
		// ActionsWindow.py:1231–1234 sends Stop only to selected actors.
		if (!sim || sim.traveling || sim.game.cutSceneMode || sim.game.activeDialog) return;
		for (const actor of selectableParty()) {
			if (!sim.selectedParty.has(actor) || !actor.stopPlayerOrder()) continue;
			// A cancelled walk must not dispatch its browser interaction on arrival.
			if (actor === sim.pc) pendingAction = null;
		}
		draw();
	},
	select(id, additive) {
		const actor = sim?.game.party.find((p) => p.globalId === id);
		if (!sim || !actor) return;
		if (additive) {
			const next = new Set(sim.selectedParty);
			if (next.has(actor)) next.delete(actor);
			else next.add(actor);
			sim.selectedParty = next;
		} else {
			sim.selectedParty = new Set([actor]);
		}
		pushParty();
		draw();
	},
	center(id) {
		const actor = sim?.game.party.find((p) => p.globalId === id);
		if (!actor) return;
		camera.tx = view.clientWidth / 2 - actor.x * camera.scale;
		camera.ty = view.clientHeight / 2 - actor.y * camera.scale;
		draw();
	},
});
setInterval(() => {
	if (sim) pushParty();
}, 500);
// GameControl.cpp:1803–1807 issues a direct NIDSpecial3 command, which
// binds to Attack (GameScript.cpp:828). CommandActor replaces the previous
// order and path (Actor.cpp:3808–3814). Our menu orders the protagonist.
function orderAttack(target) {
	const pc = sim?.pc;
	if (!pc || target === pc) return;
	if (pc.currentAction && (pc.currentAction.interruptible === false || pc.internalFlags & IF_NOINT))
		return;
	pc.stop();
	pc.movable?.stop();
	mainLogger.message(
		"UI",
		"attack order → {} (#{})",
		target.scriptName || target.name || "?",
		target.globalId,
	);
	pc.queueActions(
		[
			{
				id: 3,
				name: "attack",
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
// sim loop's ticks until the conversation ends; keys drive the talk window
// (DialogHandler.cpp 1–9/Enter/Esc, below). The window itself is a regular
// .grb-win on the Preact layer (ui/overlays.jsx DialogWindow, id #dlg — the
// AGENTS.md "next focus: migrate #dlg onto the window layer" is done): wide
// and bottom-centred by default, draggable + resizable, geometry persisted
// (user request 2026-11-08, replaces the earlier speaker-anchored
// click-through panel). The speaker anchor is still pushed into the store
// (screenPosOf) for hosts that want it; its buttons own their clicks like in
// every other window now.
let dlgGen = 0; // discards a stale async render when the dialog swaps/ends
let choosingDialog = null;

/** Actor position in stage px (screen = world × scale + t; see pointer code). */
function screenPosOf(actor) {
	const p = actor?.pos;
	return p
		? {
				x: Math.round(p.x * camera.scale + camera.tx),
				y: Math.round(p.y * camera.scale + camera.ty),
			}
		: null;
}

async function renderDialog() {
	const session = sim?.game.activeDialog ?? null;
	const gen = ++dlgGen;
	if (!session || session.ended) {
		if (dialog.get().open) gameLog("dialog", "conversation ended.");
		dialog.set({ ...dialog.get(), open: false, options: [], auto: null });
		return;
	}
	const text = await session.currentText();
	const opts = await session.options();
	if (gen !== dlgGen || sim?.game.activeDialog !== session) return; // superseded
	const auto = session.autoOption();
	// The panel shows the current state. onDisplayString records both sides.
	dialog.set({
		open: true,
		speaker: {
			...creatureIdentity(session.target, {
				tlk: (id) => tlkCache.get(id) ?? null,
				ids: inspectIds ?? undefined,
			}),
			url: null,
		},
		text: text ?? "(…)",
		options: opts.slice(0, 9).map((o) => ({ slot: o.slot, text: o.text ?? "(…)" })),
		// GetDialogOptions (DialogHandler.cpp:195–226): numbered 1–9 keys map
		// to the text options; the top textless transition is the auto option
		// (Enter picks it), and with none BG2's reply bar still ends in the
		// hardcoded "exit dialogue" entry (DialogChoose(-1), :442–445).
		auto: auto ? { kind: auto.kind, slot: auto.slot } : { kind: "end", slot: -1 },
		anchor: screenPosOf(session.target),
		seq: dialog.get().seq + 1,
	});
	// Portrait resolves off the critical path so the reply guard (busy until
	// seq bump) never waits on BMP decode; a stale gen drops the update.
	void portraits?.portraitUrl(session.target?.creResRef).then((url) => {
		if (!url || gen !== dlgGen || sim?.game.activeDialog !== session) return;
		const cur = dialog.get();
		if (cur.speaker) dialog.set({ ...cur, speaker: { ...cur.speaker, url } });
	});
}

async function chooseDialogOption(slot) {
	const session = sim?.game.activeDialog;
	if (!session || session.ended || choosingDialog === session) return;
	choosingDialog = session;
	try {
		await session.chooseOption(slot);
		await renderDialog();
		if (journal.get().open) void refreshJournal();
	} finally {
		if (choosingDialog === session) choosingDialog = null;
	}
}

async function startTalk() {
	if (!sim?.pc || sim.traveling || sim.game.cutSceneMode) return;
	const active = sim.game.activeDialog;
	if (active && !active.ended) return;
	const target = sim.hover;
	if (!target || target === sim.pc)
		return gameLog("status", "nothing to talk to (hover a creature)");
	if (!target.dialogResRef || /^(?:none|0|\*)$/i.test(target.dialogResRef.trim())) {
		return gameLog("status", `${target.shortName ?? `#${target.globalId}`} has nothing to say`);
	}
	const session = await openDialog({ game: sim.game, speaker: sim.pc, target, talkCount: true });
	if (!session) return gameLog("status", `dialog "${target.dialogResRef}" not found`);
	gameLog("dialog", `You begin a conversation with ${target.shortName ?? `#${target.globalId}`}.`);
	status(
		`talking to ${target.shortName ?? `#${target.globalId}`} · 1-9 reply · enter cont/exit · esc ends`,
	);
	await renderDialog();
}

function closeDialog() {
	dlgGen++; // cancel in-flight renders
	if (sim?.game.activeDialog) sim.game.activeDialog.end();
	if (dialog.get().open) gameLog("dialog", "conversation ended.");
	dialog.set({ ...dialog.get(), open: false, options: [], auto: null });
}
bindDialogHandlers({ act: chooseDialogOption, close: closeDialog });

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
	autoPauseOnOpen(open);
	journal.set({ ...journal.get(), open });
	if (open) void refreshJournal();
}

// Clock.py:10–26 binds the HUD clock to the same pause toggle as Space.
function togglePause() {
	if (!sim || sim.game.activeDialog) return;
	sim.paused = !sim.paused;
	setChip({ paused: sim.paused });
	status(sim.paused ? "PAUSED" : "resumed");
}
el("pause-ind").addEventListener("click", togglePause);

// While a dialog is open the viewport hotkeys are off (GemRB routes keys to the GUIWindow).
window.addEventListener("keydown", (e) => {
	if (e.defaultPrevented || (e.key !== "Escape" && isFieldKeyTarget(e.target))) return;
	// P8 help overlay unwinds first, then item detail (Esc law).
	if (e.key === "Escape" && help.get().open) {
		help.set({ open: false });
		return;
	}
	// P6 item detail unwinds first (spec §12.3 / Esc law).
	if (e.key === "Escape" && itemDetail.get().open) {
		itemDetail.set({ ...itemDetail.get(), open: false });
		return;
	}
	// Help is available even before a game loads.
	if (e.key === "?") {
		e.preventDefault();
		help.set({ open: true });
		return;
	}
	if (!sim) return;
	if (!e.repeat) {
		mainLogger.debug(
			"UI",
			"key {} (dialog {}",
			e.key,
			sim.game.activeDialog && !sim.game.activeDialog.ended ? "open" : "closed",
		);
	}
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
	// Ctrl+D cheat key (round 75): GameControl::OnCheatKeyRelease 'd'
	// (GameControl.cpp:945–952), reached through OnKeyRelease's Ctrl gate
	// (:1155–1157) behind core->CheatEnabled() (:888). Deviation: our web
	// host is the debug build — cheat mode is always on, so any Ctrl+D
	// routes here (upstream Ctrl+anything else is other cheat keys,
	// unported). Law: overMe ≡ our pickTarget(lastMouse); a ST_DOOR first
	// gets TryDetectSecret(256, lastActorID) (:949, lastActorID ≡ our PC),
	// then everything gets DetectTrap(256, lastActorID) (:951). Skill 256
	// is the no-clamp sentinel (thieving.js:227): 128 + roll(1..128) beats
	// any 8-bit difficulty — cheat mode finds every detectable trap. The
	// hover law already swallows invisible doors (GameControl.cpp:1385–1390),
	// mirroring upstream's cursor.
	if (e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "d") {
		e.preventDefault(); // Ctrl+D is the browser's bookmark key
		const t = lastMouse ? pickTarget(lastMouse.x, lastMouse.y) : null;
		const over = t?.kind === "door" ? t.door : t?.kind === "container" ? t.container : null;
		if (!over) {
			status("cheat detect: nothing under the cursor");
			return;
		}
		const actorId = sim.pc?.globalId ?? 0;
		const foundSecret = t.kind === "door" ? over.tryDetectSecret(256, actorId) : false; // :949
		const r = detectTrap(over, {
			skill: 256,
			actorId,
			rng: sim.game.rng,
			feedback: sim.game.feedbackLevel,
			strings: sim.thieving.strings,
		}); // :951
		for (const tr of r.triggers) over.addTrigger?.(tr.id, tr.param);
		consumeThieving({ events: r.events });
		status(
			foundSecret
				? `cheat detect: secret door found (${t.door.scriptName || t.door.name})`
				: r.detected
					? `cheat detect: trap found (${over.scriptName || over.name || t.kind})`
					: "cheat detect: nothing found",
		);
		return;
	}
	if (e.key === "j" || e.key === "J") {
		e.preventDefault();
		toggleJournal();
		return;
	}
	if (e.key === "Escape" && !ctxMenu.hidden) {
		closeCtxMenu();
		return;
	}
	if (e.key === "Escape" && journal.get().open) {
		toggleJournal(false);
		return;
	}
	if (e.key === "Escape" && inspect.get().open) {
		closeInspect();
		return;
	}
	if (e.key === "Escape" && trade.get().container) {
		closeContainerView();
		return;
	}
	if (e.key === "Escape" && trade.get().invOpen) {
		toggleInventory();
		return;
	}
	if (e.key === "Escape" && spells.get().pending) {
		spells.set({ ...spells.get(), pending: null });
		gameLog("status", "Targeting cancelled.");
		draw();
		return;
	}
	// The character sheet / paperdoll close last among these: the vitals
	// window is open by default (user request 2026-11-09), so a gameplay
	// window that was just opened (chest, backpack) must take precedence.
	if (e.key === "Escape" && char.get().open) {
		toggleChar(false);
		return;
	}
	if (e.key === "Escape" && char.get().equipOpen) {
		toggleEquip(false);
		return;
	}
	if (e.code === "Space") {
		e.preventDefault(); // the page must not scroll
		togglePause();
		return;
	}
	if (e.key === "t" || e.key === "T") {
		e.preventDefault();
		if (!sim.hover || sim.traveling || sim.game.cutSceneMode) return;
		const point = screenPosOf(sim.hover);
		openCtxMenu(point.x, point.y, { kind: "actor", actor: sim.hover });
		(
			ctxMenu.querySelector('[data-action="talk"]:enabled') ?? ctxMenu.querySelector("button")
		)?.focus();
		return;
	}
	// Inspector hotkey: i toggles the window; when closed, it opens on the
	// creature under the cursor (sim.hover, set by mousemove). GemRB has no
	// such key — a web-native inspection affordance.
	if (e.key === "i" || e.key === "I") {
		e.preventDefault();
		if (inspect.get().open) closeInspect();
		else if (sim.hover) openInspect(sim.hover);
		return;
	}
	// Paperdoll hotkey: g toggles the inventory window. BG2 binds I, which
	// this viewer already uses for the inspector — deviation noted in
	// docs/engine/specs/inventory.md. With a container open the two windows
	// form the trade view: click a chest stack to take it, click an
	// inventory stack to put it back.
	if (e.key === "g" || e.key === "G") {
		e.preventDefault();
		toggleInventory();
		return;
	}
	// Character sheet hotkey: c (web-native; BG2 reaches the sheet through
	// the portrait "examine" button). Live stats of the pseudo-random PC.
	if (e.key === "c" || e.key === "C") {
		e.preventDefault();
		toggleChar();
		return;
	}
	// Equipment paperdoll hotkey: e — its own independent toggle (user
	// request 2026-11-09); BG2 folds the paperdoll into the inventory
	// screen, which this viewer splits into #inv (g) and #equip (e).
	if (e.key === "e" || e.key === "E") {
		e.preventDefault();
		toggleEquip();
		return;
	}
	// P8: help overlay (?)
	if (e.key === "?") {
		e.preventDefault();
		help.set({ open: true });
		return;
	}
	// P7: spellbook (B) and map (M) — web-native keys (BG2 reaches these
	// from the action bar); documented deviation.
	if (e.key === "b" || e.key === "B") {
		e.preventDefault();
		toggleSpellbook();
		return;
	}
	if (e.key === "m" || e.key === "M") {
		e.preventDefault();
		toggleMap();
		return;
	}
	if (e.key === "F2") {
		e.preventDefault();
		void quickSave();
		return;
	}
	if (e.key === "F3") {
		e.preventDefault();
		void quickLoad();
		return;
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
	let gesture = null;

	function pointerPoint(event) {
		const rect = view.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	function cancelGesture(event) {
		if (gesture?.pointerId !== event.pointerId) return;
		gesture = null;
		el("sel-rect").hidden = true;
		view.classList.remove("dragging");
	}

	// Mouse schema (user law): left-drag / right-drag = pan the map; left-click
	// selects a party member or highlights an interactive object / info region
	// and reports it (Game Log + world hint); right-click on open ground moves
	// the party, on a target opens the action menu (go/steal/fight/inspect/…).
	// GemRB GameControl mouse law (GameControl.cpp:2164–2350): left = default
	// action (attack/talk/open/loot/move/select), left-drag = selection rect,
	// left double-click = center viewport, middle = pan, right = cancel target
	// mode / float-menu (web convenience). See docs/engine/specs/interaction.md.
	const selRectEl = el("sel-rect");
	function showSelRect(a, b) {
		const x = Math.min(a.x, b.x);
		const y = Math.min(a.y, b.y);
		selRectEl.style.left = `${x}px`;
		selRectEl.style.top = `${y}px`;
		selRectEl.style.width = `${Math.abs(a.x - b.x)}px`;
		selRectEl.style.height = `${Math.abs(a.y - b.y)}px`;
		selRectEl.hidden = false;
	}
	function selectInRect(a, b) {
		const x0 = Math.min(a.x, b.x);
		const x1 = Math.max(a.x, b.x);
		const y0 = Math.min(a.y, b.y);
		const y1 = Math.max(a.y, b.y);
		const next = new Set();
		for (const m of selectableParty()) {
			const sx = m.pos.x * camera.scale + camera.tx;
			const sy = m.pos.y * camera.scale + camera.ty;
			if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) next.add(m);
		}
		if (next.size) sim.selectedParty = next;
		pushParty();
		draw();
	}
	view.addEventListener("pointerdown", (event) => {
		if (gesture || (event.button !== 0 && event.button !== 1 && event.button !== 2)) return;
		const start = pointerPoint(event);
		gesture = {
			start,
			last: start,
			button: event.button,
			pointerId: event.pointerId,
			dragged: false,
		};
		view.setPointerCapture(event.pointerId);
	});
	view.addEventListener("pointermove", (event) => {
		if (gesture?.pointerId !== event.pointerId) return;
		const point = pointerPoint(event);
		if (!gesture.dragged && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < 4)
			return;
		const firstDrag = !gesture.dragged;
		gesture.dragged = true;
		if (firstDrag) {
			closeCtxMenu();
			view.classList.add("dragging");
		}
		if (gesture.button === 1 || gesture.button === 2) {
			// middle or right drag pans the viewport (user: right-drag moves the
			// map; middle also pans, GameControl.cpp:1537/2266)
			camera.tx += point.x - gesture.last.x;
			camera.ty += point.y - gesture.last.y;
			draw();
		} else if (gesture.button === 0) {
			// left drag draws the party selection rect (GameControl.cpp:1559)
			showSelRect(gesture.start, point);
		}
		gesture.last = point;
	});
	view.addEventListener("pointerup", (event) => {
		if (gesture?.pointerId !== event.pointerId || gesture.button !== event.button) return;
		const point = pointerPoint(event);
		const { button, dragged, start } = gesture;
		cancelGesture(event);
		selRectEl.hidden = true;
		if (button === 1) return; // middle only pans
		if (button === 2 && dragged) return; // right-drag pans, no menu
		if (button === 0 && dragged) {
			selectInRect(start, point); // left-drag = MakeSelection
			return;
		}
		if (sim?.traveling || sim?.game.cutSceneMode) return;

		// Teleport cheat: the next click moves the whole party to that point.
		if (teleportMode && sim) {
			teleportMode = false;
			const wx = (point.x - camera.tx) / camera.scale;
			const wy = (point.y - camera.ty) / camera.scale;
			for (const a of sim.game.party) {
				a.movable?.stop?.();
				a.pos = { x: wx, y: wy };
				a.movable?.stamp?.();
			}
			gameLog("status", `Party teleported to (${wx | 0}, ${wy | 0}).`);
			draw();
			return;
		}

		// Targeting mode: a pending spell consumes the next click as its target.
		const pending = spells.get().pending;
		if (pending && sim) {
			const t = pickTarget(point.x, point.y);
			const target = t?.kind === "actor" ? t.actor : sim.pc;
			spells.set({ ...spells.get(), pending: null });
			void castSpellNow(sim.game, sim.pc, pending, target).then((r) => {
				if (r.ok) {
					gameLog(
						"combat",
						`${sim.pc.name || "You"} cast ${r.name} on ${target.name || target.scriptName || "self"}.`,
					);
				} else gameLog("status", `Cannot cast: ${r.reason}.`);
				draw();
			});
			return;
		}

		if (button === 0) {
			if (event.detail === 2) {
				focusCamera({
					x: (point.x - camera.tx) / camera.scale,
					y: (point.y - camera.ty) / camera.scale,
				});
				return;
			}
			if (!sim) return;
			const target = pickTarget(point.x, point.y);
			if (target?.kind === "actor" && selectableParty().includes(target.actor)) {
				const a = target.actor;
				if (event.shiftKey) {
					const next = new Set(sim.selectedParty);
					next.has(a) ? next.delete(a) : next.add(a);
					sim.selectedParty = next;
				} else {
					sim.selectedParty = new Set([a]);
				}
				pushParty();
				draw();
				return;
			}
			// Left-click = the GemRB default action for the cursor target
			// (GameControl.cpp:2282–2332): attack hostile, talk neutral, open
			// door/container, use region; plain ground = move.
			const def = target ? defaultActionFor(sim.pc, target) : null;
			if (def) {
				performAction(target, def.id);
				setFocusTarget(target.kind !== "point" ? target : null);
			} else {
				setFocusTarget(null);
				orderWalk(point.x, point.y);
			}
			return;
		}

		// Right-click: cancel an active target mode first (GameControl.cpp:2252),
		// else the float-menu (web convenience) on a target / move on ground.
		if (spells.get().pending) {
			spells.set({ ...spells.get(), pending: null });
			return;
		}
		if (!sim) {
			if (el("walk").checked) orderWalk(point.x, point.y);
			return;
		}
		const target = pickTarget(point.x, point.y);
		if (target && target.kind !== "point") openCtxMenu(point.x, point.y, target);
		else orderWalk(point.x, point.y);
	});
	view.addEventListener("pointercancel", (event) => {
		if (gesture?.pointerId === event.pointerId && gesture.button === 2) closeCtxMenu();
		cancelGesture(event);
	});
	view.addEventListener("lostpointercapture", cancelGesture);
	view.addEventListener("contextmenu", (event) => event.preventDefault());
}

el("ents").addEventListener("change", () => {
	mainLogger.debug("UI", "toggle entities = {}", el("ents").checked);
	draw();
});
el("party-ai").addEventListener("change", (event) => {
	if (!sim) return;
	// GUIScripts/MenuWindow.py:286–304 toggles the original Party AI flag.
	const world = sim.game;
	world.controlStatus = event.target.checked
		? world.controlStatus | CS_PARTY_AI
		: world.controlStatus & ~CS_PARTY_AI;
});
el("walk").addEventListener("change", () => {
	mainLogger.message("UI", "walk sim = {} ({} engine ticks/sec)", el("walk").checked, 60);
	el("walk").checked ? startSim() : stopSim();
});
el("grid").addEventListener("change", () => {
	mainLogger.debug("UI", "toggle grid dots = {}", el("grid").checked);
	draw();
});
for (const g of ["portals", "actors", "enemies", "chests", "areas"]) {
	el(`hl-${g}`).addEventListener("change", () => {
		mainLogger.debug("UI", "toggle highlight {} = {}", g, el(`hl-${g}`).checked);
		draw();
	});
}
window.addEventListener("resize", draw);

// Live reload for the dev server only: scripts/dev-web.js defines __GRB_DEV__
// as true; production builds define it as false and esbuild folds this away.
// esbuild's serve exposes an SSE stream at /esbuild emitting "change" events.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	new EventSource("/esbuild").addEventListener("change", () => location.reload());
}
