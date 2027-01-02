// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GameControl.cpp core/GUI/GameControl.h
// Purpose: GameControl implementation for game controls and interface behavior.
// Readiness: 99% (partial)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the state slice of GemRB core/GUI/GameControl.h +
// GameControlDefs.h (round 430, wave 7 — partial). The game-control state:
// dialogue flags (DF_*), ScreenFlags, TargetMode, scroll bits, zoom, spell
// targeting, and the flag accessors (SetTargetMode/SetScreenFlags/
// SetDialogueFlags/InDialog/SetDisplayText).
//
// Stage: the state, the flag accessors, the targeting actions and (draw-move milestone 5,
// 2026-11-20) the input handlers — OnMouseOver/Down/Drag/Up/WheelScroll, OnGlobalMouseMove,
// OnKeyPress/Release, DispatchEvent, UpdateCursor and WillDraw — are ported. The host turns
// its pointer/keyboard events into GemRB events; WindowManager routes them through this
// View exactly as upstream does. Formation/reticle drawing is engine law (r1143).
//
// Deviations: EnumBitset<ScreenFlags> becomes a numeric bitmask; cursor sprites arrive as
// the cursorAt service (core->Cursors, Interface.h:376).

import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import {
	angleFromPoints,
	left,
	plotEllipse,
	rotatePoint,
} from "@gemrb-js/formats/core/Geometry.js";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags, setBits } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef, resRefEquals, variableEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { getOrient } from "@gemrb-js/formats/core/Orientation.js";
import { Point, Region, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { ColorBlack, ColorGreen } from "@gemrb-js/formats/core/RGBAColor.js";
import { roll as coreRoll, RAND } from "@gemrb-js/formats/core/RNG.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { DAMAGE } from "../../includes/damages.js";
import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { HCStrings } from "../../includes/strrefs.js";
import { GUIColors } from "../DisplayMessage.js";
import { SpecialSpell } from "../GameData.js";
import { moveBetweenAreasCore } from "../GameScript/GSUtils.js";
// Interface::HasFeature (Interface.cpp:1398–1401) — the canonical store, the default for an unset seam (UE-UA-5)
import {
	cheatEnabled,
	hasFeature as coreHasFeature,
	EventFlags,
	getConfig,
	getDictionary,
	getDisplayMessage,
	getFogRenderer,
	getGuiScriptEngine,
	getMessageTextArea,
	getScrollCursorSprite,
	getTextFont,
	getWindowManager,
	inCutSceneMode,
	getString as interfaceGetString,
} from "../Interface.js";
import { CoreSettings } from "../InterfaceConfig.js";
import { MOD_TYPE, UI_NOAURA, UI_NOCHARGE, UI_SILENT } from "../Scriptable/Actor.js";
import { CONT_DISABLED } from "../Scriptable/Container.js";
import { DOOR_FOUND, DOOR_HIDDEN, DOOR_SECRET } from "../Scriptable/Door.js";
import { IF, TRIGGER, TriggerEntry } from "../Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "../Searchmap.js";
import { TileProperty } from "../TileProps.js";
import {
	ControllerButton,
	EventType,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	MOUSE_DRAG_RADIUS,
	modState,
	mouseDown,
	mouseEventFromTouch,
	numFingersDown,
} from "./EventMgr.js";
import { DF, ScreenFlags, SK, TargetMode } from "./GameControlDefs.js";
import { globalColorCycle } from "./GUIAnimation.js";
import { getControl, getWindow } from "./GUIScriptInterface.js";
import { View, ViewFlags } from "./View.js";
import { CursorFeedback } from "./WindowManager.js";

export { GEM_KEY, GEM_MB, GEM_MOD } from "./EventMgr.js";

// GameControlDefs.h blocks live in their own module (r1708, one home per header).
export { DF, ScreenFlags, SK, TargetMode };

const EF_RESETTARGET = 2048; // Interface.h:167
const DNJ_BIRD = 3; // Actor.h:75–78 — DNJ_BIRD = DNJ_FIT(1) | DNJ_UNHINDERED(2)
const DEBUG_SHOW_CONTAINERS = 0x02; // Map.h:230
const DEBUG_SHOW_DOORS = 0x04; // Map.h:231
const DEBUG_SHOW_DOORS_SECRET = 0x08; // Map.h:232
const DEBUG_SHOW_DOORS_DISABLED = 0x10; // Map.h:233
const DEBUG_SHOW_SEARCHMAP = 0x20; // Map.h:235
const DEBUG_SHOW_MATERIALMAP = 0x40; // Map.h:236
const DEBUG_SHOW_HEIGHTMAP = 0x80; // Map.h:237
const DEBUG_SHOW_LIGHTMAP = 0x100; // Map.h:238
const DEBUG_SHOW_MAPS_ALL =
	DEBUG_SHOW_SEARCHMAP | DEBUG_SHOW_MATERIALMAP | DEBUG_SHOW_HEIGHTMAP | DEBUG_SHOW_LIGHTMAP;
const DEBUG_SHOW_WALLS = 0x0200; // Map.h:240
const DEBUG_SHOW_WALLS_ANIM_COVER = 0x0400; // Map.h:241
const DEBUG_SHOW_WALLS_ALL = DEBUG_SHOW_WALLS | DEBUG_SHOW_WALLS_ANIM_COVER; // Map.h:242
const DEBUG_SHOW_FOG_UNEXPLORED = 0x0800; // Map.h:243
const DEBUG_SHOW_FOG_INVISIBLE = 0x1000; // Map.h:244
const DEBUG_SHOW_FOG_ALL = DEBUG_SHOW_FOG_UNEXPLORED | DEBUG_SHOW_FOG_INVISIBLE; // Map.h:245
const DEBUG_SHOW_INFOPOINTS = 0x01; // Map.h:229

/** ActorDump (GameControl.h:145–146). */
export const ActorDump = Object.freeze({ Anims: 0, Stats: 1 });

/** ScriptableType (Scriptable.h:106–111) — the `Type` values the cheat keys branch on. */
const ST_ACTOR = 0;
const ST_DOOR = 4;
const ST_CONTAINER = 5;

/** GameControl::TestSpell (GameControl.cpp:78) — the hardcoded ctrl-c spell. */
const TEST_SPELL = "SPWI207";

// EffectRefs of the ctrl-r / ctrl-y cheat effects (GameControl.cpp:890–892).
const healRef = { name: "CurrentHPModifier", opcode: -1 };
const damageRef = { name: "Damage", opcode: -1 };

// OnCheatKeyRelease's function-static debug-flag cyclers (GameControl.cpp:904–920):
// one shared index per overlay family for the process lifetime.
const fogFlags = [0, DEBUG_SHOW_FOG_ALL, DEBUG_SHOW_FOG_INVISIBLE, DEBUG_SHOW_FOG_UNEXPLORED];
const wallFlags = [
	0,
	DEBUG_SHOW_WALLS_ALL,
	DEBUG_SHOW_DOORS_SECRET,
	DEBUG_SHOW_DOORS_DISABLED,
	DEBUG_SHOW_WALLS,
	DEBUG_SHOW_WALLS_ANIM_COVER,
];
const mapFlags = [
	0,
	DEBUG_SHOW_SEARCHMAP,
	DEBUG_SHOW_MATERIALMAP,
	DEBUG_SHOW_HEIGHTMAP,
	DEBUG_SHOW_LIGHTMAP,
];
let fogFlagIdx = 0;
let wallFlagIdx = 0;
let mapFlagIdx = 0;

/** PrintCollection (GameControl.cpp:883–887) — upstream `fmt::println`; the engine has
 * no stdout, so a debug dump goes to the log (the `dumpActorInfo` convention). Every
 * Variables map exposes `entries()`/iterable pairs; a plain object falls back to its
 * keys. Rule-12 log when the container cannot be enumerated at all. */
function printCollection(name, container) {
	let lines = [];
	if (container) {
		if (typeof container[Symbol.iterator] === "function") {
			for (const [key, value] of container) lines.push(`${key}=${value}`);
		} else if (typeof container.entries === "function") {
			for (const [key, value] of container.entries()) lines.push(`${key}=${value}`);
		} else if (typeof container === "object") {
			lines = Object.entries(container).map(([key, value]) => `${key}=${value}`);
		}
	}
	Log(LogLevel.MESSAGE, "GameControl", `${name} (${lines.length}):\n${lines.join("\n")}`);
}

// Scroll direction bits (GameControl.h:71–74).
export const SCROLL_LEFT = 1 << 0;
export const SCROLL_RIGHT = 1 << 1;
export const SCROLL_UP = 1 << 2;
export const SCROLL_DOWN = 1 << 3;

/** core->GetGUIScriptEngine()->RunFunction(module, fn, params); a missing engine is logged. */
function runGUIFunction(module, fn, params = []) {
	const engine = getGuiScriptEngine();
	if (!engine) {
		Log(LogLevel.ERROR, "GameControl", "RunFunction({}, {}): no GUI script engine", module, fn);
		return null;
	}
	return engine.runFunction(module, fn, params);
}

/** FORMATIONSIZE (GameControl.cpp:41) — ten offsets per formation row. */
export const FORMATION_SIZE = 10;

const formationRows = new WeakMap();
let noTableRows = null;

/** Read formatio.2da into formation rows (GameControl.cpp:52–66): each row is ten
 * `Point(x, y)` pairs from consecutive columns; a missing table yields the single
 * all-zero fallback row upstream emplaces. */
function readFormationRows(table) {
	const zero = () => Array.from({ length: FORMATION_SIZE }, () => new Point(0, 0));
	if (!table) return [zero()];
	const rows = [];
	for (let i = 0; i < table.getRowCount(); i++) {
		const row = zero();
		for (let j = 0; j < FORMATION_SIZE; j++) {
			row[j] = new Point(table.queryFieldSigned(i, j * 2), table.queryFieldSigned(i, j * 2 + 1));
		}
		rows.push(row);
	}
	return rows.length ? rows : [zero()];
}

/**
 * Formations::GetFormation (GameControl.cpp:70–88) — the canonical home of the law.
 * Upstream keeps a process-global singleton built from `gamedata->LoadTable("formatio")`;
 * the port takes the loaded table and caches per table identity, so a game with its own
 * table and a test with a synthetic one cannot see each other's rows.
 *
 * @param {object|null} table loaded formatio 2DA (or null when the game has none)
 * @param {number} formation requested index; clamped to the last row (GameControl.cpp:73)
 * @returns {{x: number, y: number}[]} ten offsets
 */
export function getFormation(table, formation) {
	// A WeakMap cannot hold `null`, and "no table" is a real state (a game without
	// formatio.2da), so that one fallback row is cached on its own.
	let rows;
	if (table) {
		rows = formationRows.get(table);
		if (!rows) {
			rows = readFormationRows(table);
			formationRows.set(table, rows);
		}
	} else {
		noTableRows ??= readFormationRows(null);
		rows = noTableRows;
	}
	return rows[Math.min(formation, rows.length - 1)];
}

/** The formation offsets for one index. `services.getFormation` is the loader seam
 * boot supplies; without it the engine reads `formatio.2da` itself through
 * `gameData`, so the law never depends on a host stand-in (rule 13). A plain
 * function, not a method, because callers may invoke the API on a duck-typed
 * receiver (the formation tests do). */
function formationRow(services, formation) {
	if (typeof services?.getFormation === "function") return services.getFormation(formation) ?? [];
	const gameData = services?.gameData ?? services?.game?.svc?.().gameData ?? null;
	return getFormation(gameData?.loadTable?.("formatio", true) ?? null, formation);
}

/**
 * PulsateBorder's body (GameControl.cpp:1315–1326) — a party member's portrait button
 * pulses while hovered, and its border comes back on only when the member is not
 * selected (`if (!selected) btn->EnableBorder(0, enable); btn->EnablePulsating(enable);`).
 * Pulled out of the method so the law is pin-able without a live GUI registry; the
 * `dynamic_cast<Button>` upstream is the structural filter below.
 *
 * @param {object|null} actor the hovered actor (upstream's captured `lastActor`)
 * @param {boolean} enable false when the hover leaves
 * @param {object|null} button the party member's portrait button, resolved by the caller
 */
export function pulsatePortraitBorder(actor, enable, button) {
	if (!actor?.InParty) return;
	// upstream's `GetControl<Button>` dynamic_cast. The structural test stands in for
	// `instanceof Button`: importing Button.js here closes a module cycle
	// (GameControl → Button → Control → Interface → GameControl) and `Button` is then in
	// its temporal dead zone. Only a Button carries these two methods
	// (Button.cpp:151–158, 380–388).
	if (typeof button?.enablePulsating !== "function" || typeof button?.enableBorder !== "function")
		return;
	if (!actor.isSelected?.()) button.enableBorder(0, enable);
	button.enablePulsating(enable);
}

/** The arrow keys' scrolling in real time (KEYSCROLL-3). */
const VIEW_SCROLL = {
	FRAME_MS: 1000 / 60, // the keyboard setting is the distance for one frame at 60 a second
	START: 0.25, // the share of full speed a key press starts with
	RAMP_MS: 800, // how long a key is held before full speed
	MAX_FRAME_MS: 100, // a frame that hung must not throw the view across the area
};

/** How long a locator arrow points at who was hurt: three seconds of the game's clock (LOCATOR-1). */
const LOCATOR_TICKS = 45;

/**
 * Port deviation (rule 25; ELSEWHERE-1): a click is meant for the members in the area that is shown.
 * Upstream also sends a selected member who is in another area to the same place on that map
 * (GameControl.cpp:2435–2480).
 */
const isHere = (game, actor) => {
	const area = game?.getCurrentArea?.();
	const there = actor?.getCurrentArea?.();
	return Boolean(actor) && (!area || !there || there === area);
};

/** GameControl (GameControl.h:44–101) — the world View and its control state. */
export class GameControl extends View {
	static DebugFlags = 0; // GameControl.h:89
	static DebugPropVal = 0; // GameControl.h:90

	/**
	 * CanLockFocus (GameControl.h:140) — **`return true` unconditionally.** The base view answers
	 * `!(flags & (IgnoreEvents|Disabled))` (`View.js:196`), and entering a dialog or a cutscene sets
	 * `IgnoreEvents` (`GameControl.cpp:2739,2819`), so the world view lost the focus in exactly the
	 * moments it must keep it: with `keyView` null and no `gameWin` event proxy
	 * (`Interface.cpp:878–882`) `DispatchKey` reached neither `GameControl::OnKeyPress` nor the
	 * hotkeys, so Space stopped pausing, `=`/digits stopped selecting and ESC fell through to
	 * `Window::OnKeyPress`'s arm that hides the game window (KEY30-1, r2122).
	 */
	canLockFocus() {
		return true;
	}

	/** GameControl (GameControl.cpp:100–134) — always-run default, a fresh target mode
	 * and the empty battle-UI state. */
	constructor(frame = new Region(), services = {}) {
		super(frame);
		this.services = services;
		// the dialog handler (host-injected) — Protagonist/Gabber read its speaker
		this.dialogHandler = services.dialogHandler ?? null;
		this.lastActorID = 0;
		this.trackerID = 0;
		this.distance = 0;
		this.highlighted = [];
		// Port addition: the two BG2:EE Reveal Details inputs are independent.
		this.revealDetails = false;
		this.tabReveal = false;
		this.isSelectionRect = false;
		this.isFormationRotation = false;
		this.gameClickPoint = new Point(0, 0);
		this.screenMousePos = new Point(0, 0);
		this.touchDownPos = new Point(0, 0);
		this.viewport = new Region();
		this.updateVPTimer = true;
		this.formationBaseAngle = 0.0;
		this.targetMode = TargetMode.None;
		this.lastCursor = 0;
		this.cursorIndex = null;
		this.pointerOverWorld = true;
		this.vpVector = new Point(0, 0);
		this.numScrollCursor = 0;
		this.cutSceneBreakable = false;
		this.cutSceneBrokenAt = null; // the game time of the break
		this.screenFlags = 1 << ScreenFlags.CenterOnActor; // EnumBitset default
		this.scrollKeysActive = 0;
		this.scrollKeysDown = 0;
		this.viewScroll = null; // what `scrollStep` carries from frame to frame while the view scrolls
		this.DialogueFlags = DF.FREEZE_SCRIPTS;
		this.DisplayText = "";
		this.DisplayTextTime = 0;
		// GameControl.cpp:103 — `AlwaysRun = core->GetDictionary().Get("Always Run", 0)`.
		// The ctor hard-coded false, so GUIOPT's checkbox wrote a variable the control never
		// read (wave 19 W19-S5-04).
		this.AlwaysRun = Boolean(getDictionary().get("Always Run", 0));
		// GameControl.cpp:108–110 — `int lookup = core->GetDictionary().Get("Center", 0);
		// if (lookup) screenFlags.Set(ScreenFlags::AlwaysCenter);`
		if (getDictionary().get("Center", 0)) this.screenFlags |= 1 << ScreenFlags.AlwaysCenter;
		this.user = null;
		this.zoomLevel = 16; // 100%
		// DebugPropVal (GameControl.h) — the property the map debug overlay shows;
		// ctrl+6 clears it when it leaves the map overlay family (GameControl.cpp:1149).
		this.debugPropVal = 0;
		this.overMe = null;
		this.spellName = "";
		this.spellOrItem = 0; // -1 = item, otherwise the spell type
		this.spellSlot = 0;
		this.spellIndex = 0;
		this.spellCount = 0;
		// GameControl.cpp:105 — the ctor calls ResetTargetMode (:2694–2697)
		this.resetTargetMode();
	}

	/**
	 * core->config.EdgeScrollOffset — GameControl.cpp:1711 reads it straight off the config on
	 * every move (InterfaceConfig.h:79 defaults it to 5), so the port reads boot's live config
	 * seam each time instead of copying it into the control (wave-15 W15-12: a host wanting a
	 * different offset changes the config, never the control). A hand-built control falls back
	 * to the CoreSettings default — `0` would make `mask.expandAllSides(-0)` leave the mask
	 * equal to the frame, so OnGlobalMouseMove could never set a scroll vector (wave-14 S5-08).
	 */
	get edgeScrollOffset() {
		return this.services.edgeScrollOffset ?? new CoreSettings().EdgeScrollOffset;
	}

	/**
	 * View::SetFrameSize seam: the control's frame follows the presentation surface (in
	 * the engine's logical pixels); the viewport takes the frame size, scaled by the zoom
	 * (ScaleViewport, GameControl.cpp:2509–2522), keeping its centre.
	 */
	setFrameSize(w, h) {
		this.frame.w = w;
		this.frame.h = h;
		const cx = this.viewport.x + Math.trunc(this.viewport.w / 2);
		const cy = this.viewport.y + Math.trunc(this.viewport.h / 2);
		const scale = this.getScalePercent();
		this.viewport.w = Math.trunc((w * scale) / 100);
		this.viewport.h = Math.trunc((h * scale) / 100);
		this.viewport.x = cx - Math.trunc(this.viewport.w / 2);
		this.viewport.y = cy - Math.trunc(this.viewport.h / 2);
	}

	/** GetMainSelectedActor (GameControl.cpp:83–88): the first selected PC, else the first selected.
	 * — verified, unit-tested (r1857-gamecontrol-unmentioned.test.js). */
	getMainSelectedActor() {
		const game = this.services.game;
		return game?.getFirstSelectedPC?.(false) ?? game?.selected?.[0] ?? null;
	}

	/** GetTalkInitiator (GameControl.cpp:2564–2583): only party members and familiars start talks.
	 * — verified, unit-tested (r1857-gamecontrol-unmentioned.test.js). */
	getTalkInitiator() {
		const game = this.services.game;
		if (this.services.hasFeature?.(GFFlags.PROTAGONIST_TALKS))
			return game?.getPC?.(0, false) ?? null;
		let source = game?.getFirstSelectedPC?.(false) ?? null;
		if (!source) {
			// check also for familiars
			source =
				(game?.selected ?? []).find((npc) => npc.getBase(IE.IE_EA) === IE.EA_FAMILIAR) ?? null;
		}
		return source;
	}

	/** GetTargetMode (GameControl.h:166). */
	getTargetMode() {
		return this.targetMode;
	}

	/**
	 * SetTargetMode (GameControl.cpp:2685–2693). The mode also installs the action
	 * cursor on the portrait window (`GetWindow(0, "PORTWIN")` → `Window::SetCursor`),
	 * which WindowManager::DrawCursor then reads through its normal priority chain
	 * (WindowManager.cpp:509–517): upstream has no separate cursor channel. The window
	 * resolves through the "PORTWIN" alias PortraitWindow.py registers (:261), so with
	 * no portrait window loaded — headless runs, or before the CHU HUD opens — there is
	 * nothing to install and the standard arrow stays.
	 */
	setTargetMode(mode) {
		this.targetMode = mode;
		getWindow(0, "PORTWIN")?.setCursor(this.getTargetActionCursor(mode));
	}

	/** SetScreenFlags (GameControl.h:167). */
	getScreenFlags() {
		return this.screenFlags;
	}

	/** SetScreenFlags (GameControl.cpp:2808–2814). */
	setScreenFlags(value, mode) {
		const updated = setBits(this.screenFlags, 1 << value, mode);
		if (updated === null) return false;
		this.screenFlags = updated;
		// GameControl.cpp:2808–2814 — SetBits returns true for any valid mode,
		// even when the bit was already in the requested state.
		return true;
	}

	/** GetDialogueFlags (GameControl.h:170). */
	getDialogueFlags() {
		return this.DialogueFlags;
	}

	/** SetDialogueFlags (GameControl.cpp:2816–2820). */
	setDialogueFlags(value, mode) {
		const updated = setBits(this.DialogueFlags, value, mode);
		if (updated !== null) this.DialogueFlags = updated;
		const ignore =
			this.DialogueFlags & DF.IN_DIALOG || this.screenFlags & (1 << ScreenFlags.Cutscene);
		this.setFlags(ViewFlags.IgnoreEvents, ignore ? BitOp.OR : BitOp.NAND);
	}

	/** InDialog (GameControl.h:171). */
	inDialog() {
		return !!(this.DialogueFlags & DF.IN_DIALOG);
	}

	/** SetDisplayText (GameControl.cpp:2915–2919,2915–2918) — the second span is the
	 * HCStrings overload, which delegates. */
	setDisplayText(text, time) {
		// GameControl.cpp:2915–2918 — the HCStrings overload resolves through
		// core->GetString(text, STRING_FLAGS::NONE); `getHCString` is that seam
		// (audit-pause-2026-12-12 PAU-6).
		let shown = text;
		if (typeof text === "number") {
			const getHCString = this.services.getHCString;
			if (!getHCString) {
				Log(
					LogLevel.WARNING,
					"GameControl",
					"SetDisplayText: no getHCString seam for HCStrings {}",
					text,
				);
				shown = "";
			} else {
				shown = getHCString(text) ?? "";
			}
		}
		this.DisplayTextTime = time;
		this.DisplayText = shown;
	}

	/** SetTracker (GameControl.cpp:94–98). */
	setTracker(actor, dist) {
		this.trackerID = actor.getGlobalID();
		this.distance = dist;
	}

	/** ClearMouseState (GameControl.cpp:249–254). */
	clearMouseState() {
		this.isSelectionRect = false;
		this.isFormationRotation = false;
		this.cursorIndex = null;
	}

	/**
	 * ConvertPointFromScreen (GameControl.cpp:2949–2960): screen pixels to game pixels at
	 * the zoom. At 100%, View's conversion includes the owning window's origin.
	 */
	convertPointFromScreen(p) {
		const scale = this.getScalePercent();
		if (scale === 100) return super.convertPointFromScreen(p);
		return new Point(Math.trunc((p.x * scale) / 100), Math.trunc((p.y * scale) / 100));
	}

	/** GameMousePos (GameControl.cpp:1690–1693). */
	gameMousePos() {
		const conv = this.convertPointFromScreen(this.screenMousePos);
		return new Point(this.viewport.origin.x + conv.x, this.viewport.origin.y + conv.y);
	}

	/** Viewport (GameControl.cpp:1830–1833). */
	getViewport() {
		return this.viewport;
	}

	/** ToggleAlwaysRun (GameControl.cpp:2920–2924). */
	toggleAlwaysRun() {
		this.AlwaysRun = !this.AlwaysRun;
		// `core->GetDictionary().Set("Always Run", AlwaysRun)` (GameControl.cpp:2923) — the same
		// Interface dictionary the ctor reads; the unsupplied `setDictionary` seam meant the
		// write went nowhere (wave 19 W19-S5-04).
		getDictionary().set("Always Run", this.AlwaysRun);
	}

	/** SetCutSceneMode (GameControl.cpp:2728–2741): the cursor feedback is taken
	 * down to MOUSE_NONE while cutting, restored from core->config.MouseFeedback. */
	setCutSceneMode(active) {
		const wm = this.services.windowManager ?? getWindowManager();
		if (active) {
			this.screenFlags |= 1 << ScreenFlags.Cutscene;
			this.vpVector = new Point(0, 0);
			wm?.setCursorFeedback(CursorFeedback.MOUSE_NONE);
		} else {
			this.screenFlags &= ~(1 << ScreenFlags.Cutscene);
			wm?.setCursorFeedback(getConfig()?.MouseFeedback ?? CursorFeedback.MOUSE_ALL);
		}
		this.setFlags(ViewFlags.IgnoreEvents, active || this.inDialog() ? BitOp.OR : BitOp.NAND);
	}

	/** CurrentArea (GameControl.cpp:2822) — the game's current area, injected. */
	getCurrentArea() {
		return this.services.getCurrentArea?.() ?? null;
	}

	/** GetLastActor (GameControl.cpp:2831–2839). */
	getLastActor() {
		const area = this.getCurrentArea();
		return area ? (area.getActorByGlobalID(this.lastActorID) ?? null) : null;
	}

	/** GetOverheadOffset (GameControl.cpp:2926–2933). */
	getOverheadOffset() {
		const actor = this.getLastActor();
		return actor ? actor.overHead.getHeightOffset() : 0;
	}

	// IsDisabled is View::IsDisabled (View.cpp:150–152) — the control's own Disabled flag.
	// A host-era `services.isDisabled` OR-arm lived here; nothing ever supplied it, so the
	// read was a constant false and the stand-in is gone (rule 13, wave 19 W19-S5-05).

	/** IsAnimated (GameControl.h:154) — always redraw unless disabled. */
	isAnimated() {
		return !this.isDisabled();
	}

	/** SetLastActor (GameControl.cpp:2841–2859). */
	setLastActor(lastActor) {
		if (this.lastActorID) {
			const area = this.getCurrentArea();
			if (!area) return;
			const current = area.getActorByGlobalID(this.lastActorID);
			if (current) current.setOver(false);
			this.lastActorID = 0;
		}
		if (lastActor) {
			this.lastActorID = lastActor.getGlobalID();
			lastActor.setOver(true);
		}
	}

	/** IsOverLastActor (GameControl.cpp:2861–2865). */
	isOverLastActor(pos) {
		const lastActor = this.lastActorID !== 0 ? this.getLastActor() : null;
		return (
			!!lastActor &&
			lastActor.isOver({ x: pos.x + this.viewport.origin.x, y: pos.y + this.viewport.origin.y })
		);
	}

	/** GetHoverObject (GameControl.cpp:2867–2871). */
	getHoverObject() {
		const lastActor = this.lastActorID !== 0 ? this.getLastActor() : null;
		return lastActor !== null ? lastActor : this.overMe;
	}

	/** GetScalePercent (GameControl.cpp:2944–2947). */
	getScalePercent() {
		return 20 + this.zoomLevel * 5;
	}

	/** SetScalePercent (GameControl.cpp:2935–2941). */
	setScalePercent(level, force) {
		const oldScale = this.getScalePercent();
		const value = Math.min(Math.max(level, 25), 160);
		this.zoomLevel = Math.floor((value - 20) / 5);
		this.scaleViewport(force ? oldScale : 100);
	}

	/** ApplyKeyScrolling (GameControl.cpp:2539–2556) — verified, unit-tested (r1613-gamecontrol-keyscroll.test.js): the held arrow keys set the scroll vector. */
	applyKeyScrolling() {
		this.vpVector = new Point(0, 0);
		const keyScrollSpd = this.services.getDictionary?.("Keyboard Scroll Speed", 64) ?? 64;
		if (this.scrollKeysActive & SK.LEFT) this.vpVector.x = -1 * keyScrollSpd;
		else if (this.scrollKeysActive & SK.RIGHT) this.vpVector.x = keyScrollSpd;
		if (this.scrollKeysActive & SK.UP) this.vpVector.y = -1 * keyScrollSpd;
		else if (this.scrollKeysActive & SK.DOWN) this.vpVector.y = keyScrollSpd;
		if (!this.scrollKeysActive) this.viewScroll = null;
	}

	/**
	 * How far the view moves in this frame. Port deviation (owner directive 2026-12-24, KEYSCROLL-3
	 * and EDGESPEED-3): upstream moves by the whole vector on every drawn frame (GameControl.cpp:435).
	 * Here the vector is the distance for one frame of the rate it was made for, so the speed does not
	 * depend on the frames drawn. A held key also speeds up from a quarter of it. Without a clock the
	 * step is upstream's.
	 */
	scrollStep() {
		const now = this.services.getMilliseconds?.();
		if (now === undefined) return this.vpVector;
		const keys = this.scrollKeysActive !== 0;
		const frameMs = (keys ? null : this.services.getScrollFrameMs?.()) ?? VIEW_SCROLL.FRAME_MS;
		if (this.viewScroll?.keys !== keys)
			this.viewScroll = { keys, last: now - frameMs, held: 0, restX: 0, restY: 0, moved: false };
		const state = this.viewScroll;
		const elapsed = Math.min(Math.max(now - state.last, 0), VIEW_SCROLL.MAX_FRAME_MS);
		state.last = now;
		const ramp = keys ? Math.min((state.held + elapsed / 2) / VIEW_SCROLL.RAMP_MS, 1) : 1; // mid-frame
		state.held += elapsed;
		const share = (elapsed / frameMs) * (VIEW_SCROLL.START + (1 - VIEW_SCROLL.START) * ramp);
		// the view stands on whole pixels; the rest is carried to the next frame
		const x = this.vpVector.x * share + state.restX;
		const y = this.vpVector.y * share + state.restY;
		const step = new Point(Math.trunc(x), Math.trunc(y));
		state.restX = x - step.x;
		state.restY = y - step.y;
		return step;
	}

	/** CanRun (GameControl.cpp:288–294) — verified (2026-11-20 sweep). */
	canRun(actor) {
		if (!actor) return false;
		// `static bool hasRun` upstream (GameControl.cpp:291) is probed once. Port addition:
		// query the action table directly so BG2's expected missing action is not logged as an error.
		this.hasRun ??= this.services.hasAction?.("RunToPoint(") === true;
		if (!this.hasRun) return false;
		return actor.getEncumbranceFactor?.(true) === 1;
	}

	/** ChangeMap (GameControl.cpp:2759–2797) — verified, unit-tested (boot-scripts.test.js). */
	changeMap(pc, forced) {
		const game = this.services.game;
		if (forced || (pc && !resRefEquals(pc.AreaName, game?.currentArea))) {
			// disable so drawing/events don't happen while there is no area
			this.setDisabled?.(true);
			this.clearMouseState();
			// GameControl.cpp:2769 — `dialoghandler->EndDialog()`, the handler the control owns.
			// The unsupplied `endDialog` seam left an area change inside a live dialog
			// (wave 19 W19-S5-03).
			this.services.dialogHandler?.endDialog?.();
			this.overMe = null;
			// this is loadmap, because we need the index, not the pointer
			if (pc) {
				game?.getMap(pc.AreaName, true);
			} else {
				const oldMaster = game.lastMasterArea; // only update it for party travel
				game?.getMap(game.currentArea, true);
				game.lastMasterArea = oldMaster;
			}
			// GameControl.cpp:2780 — `if (!core->InCutSceneMode())`: Interface.cpp:2457 evaluated
			// over *this* control. Reading an unsupplied seam made `!undefined` true, so every map
			// change recentred the viewport over a scripted pan (wave 19 W19-S5-03).
			if (!inCutSceneMode(() => this)) {
				// don't interfere with any scripted moves of the viewport
				this.screenFlags |= 1 << ScreenFlags.CenterOnActor;
			}
			this.setDisabled?.(false);
			// GameControl.cpp:2788–2790 — `if (window) window->Focus();`: the view's own
			// owning window (View.h:81, kept by AddedToWindow), not a host seam, and the
			// HasFocus-guarded Focus() rather than a bare FocusWindow().
			this.window?.focus?.();
		}
		// center on first selected actor
		if (pc && this.screenFlags & (1 << ScreenFlags.CenterOnActor)) {
			this.moveViewportTo(pc.Pos, true);
			this.screenFlags &= ~(1 << ScreenFlags.CenterOnActor);
		}
	}

	/** CommandSelectedMovement (GameControl.cpp:2435–2485) — sorted party movement.
	 * — verified, unit-tested (r1857-gamecontrol-unmentioned.test.js). */
	commandSelectedMovement(p, formation, append, tryToRun) {
		const game = this.services.game;
		// construct a sorted party: first from the actual party
		const party = [];
		const max = game?.getPartySize?.(false) ?? 0;
		for (let idx = 1; idx <= max; idx++) {
			const act = game.findPC?.(idx);
			if (act?.isSelected?.() && isHere(this.services.game, act)) party.push(act);
		}
		// then summons etc.
		for (const selected of game?.selected ?? []) {
			if (!selected.InParty && isHere(this.services.game, selected)) party.push(selected);
		}
		if (!party.length) return;
		const angle = this.isFormationRotation
			? angleFromPoints(this.gameMousePos(), p)
			: this.formationBaseAngle;
		const doWorldMap = this.shouldTriggerWorldMap(party[0]);
		const formationPoints = this.getFormationPoints(p, party, angle);
		for (let i = 0; i < party.length; i++) {
			const actor = party[i];
			// don't stop the party if we're just trying to add a waypoint
			if (!append) actor.stop?.();
			if (formation && party.length > 1) {
				this.createMovement(actor, formationPoints[i], append, tryToRun);
			} else {
				this.createMovement(actor, p, append, tryToRun);
			}
			// don't trigger the travel region, so everyone can bunch up and NIDSpecial2 takes over
			if (doWorldMap) actor.setInternalFlag?.(0x8000 /* IF_PST_WMAPPING */, BitOp.OR);
		}
		// p is a searchmap travel region or a plain travel region in pst (matching several criteria)
		if (party[0].getCurrentArea()?.getCursor?.(p) === 34 /* IE_CURSOR_TRAVEL */ || doWorldMap) {
			// GameControl.cpp:2483 — the string overload, which compiles the text first
			// (Scriptable.cpp:374–378); a record limb here queued the raw string
			party[0].addActionString?.("NIDSpecial2()");
		}
	}

	/** CreateMovement (GameControl.cpp:259–286) — verified, unit-tested (r1860-gamecontrol-prose.test.js). */
	createMovement(actor, p, append, tryToRun) {
		const run = tryToRun || this.AlwaysRun;
		let action;
		if (append) {
			action = this.services.generateAction?.(`AddWayPoint([${p.x}.${p.y}])`);
		} else {
			// try running (in PST) only if not encumbered
			if (run && this.canRun(actor)) {
				action = this.services.generateAction?.(`RunToPoint([${p.x}.${p.y}])`);
			}
			// check again because GenerateAction can fail (non PST)
			if (!action) {
				action = this.services.generateAction?.(`MoveToPoint([${p.x}.${p.y}])`);
				if (action && this.overMe?.Type === 3 /* ST_TRAVEL */) {
					// gemrb extension to make travel through nearly blocked regions less painful
					action.int0Parameter = Math.floor(400 / 10); // MAX_TRAVELING_DISTANCE / 10, empirical
				}
			}
		}
		actor.commandActor?.(action, !append);
		actor.Destination = p; // just to force target reticle drawing if paused
	}

	/** CurrentArea (GameControl.cpp:2822–2828) — verified, unit-tested (gamecontrol-region.test.js). */
	currentArea() {
		return this.services.game?.getCurrentArea?.() ?? null;
	}

	/** DisplayHeadHPNames (GameControl.cpp:653–685). */
	displayHeadHPNames(show, viewport = this.viewport) {
		const game = this.services.game;
		const area = this.currentArea();
		if (!area) return;
		const names = this.services.hasFeature?.(GFFlags.NAME_EVERYONE_ON_TAB);
		if (show && !names) {
			for (let i = 0; i < game.getPartySize(false); i++) game.getPC(i, true)?.displayHeadHPRatio();
			return;
		}
		for (const actor of area.getActorsInRect(viewport, GA.NO_DEAD | GA.NO_UNSCHEDULED)) {
			if (!show) actor.overHead.display(false);
			else if (actor.InParty) actor.displayHeadHPRatio(true);
			else actor.overHead.setText(actor.getName(), true, false);
		}
	}

	/** Port seam for leaving the game viewport over host chrome. */
	setPointerOverWorld(inside) {
		this.pointerOverWorld = inside;
		if (inside) return;
		this.setLastActor(null);
		if (this.overMe) this.overMe.Highlight = false;
		this.overMe = null;
	}

	/** Cursor (GameControl.cpp:1291–1302): explicit override, then the hover frame pair.
	 * The pressed frame (+1) comes from the LIVE EventMgr::MouseDown() — :1295–1297 —
	 * not from a caller-supplied flag. */
	cursor() {
		const override = super.cursor();
		if (override) return override;
		let index = this.cursorIndex;
		// GameControl.cpp:1295 — `int idx = lastCursor & ~IE_CURSOR_GRAY;`, then `++idx` on a
		// mouse-down. The port masked with IE_CURSOR_MASK (127) instead: identical for every
		// real cursor index, but not the upstream expression (a 7-bit mask also clips bit 7+
		// values a host may hand back as `cursorIndex`).
		if (index === null && this.lastCursor !== IE_CURSOR.IE_CURSOR_INVALID)
			index = (this.lastCursor & ~IE_CURSOR.IE_CURSOR_GRAY) + Number(mouseDown());
		return index === null ? null : (this.services.cursorAt?.(index) ?? null);
	}

	/**
	 * SetCutSceneBreakable (action 387). Port addition (owner directive 2026-12-23, CUTSKIP-1):
	 * upstream only logs this action and CutSceneBroken. IESDP: 387-bgee.yml. Allowing a break starts a new scene.
	 */
	setCutSceneBreakable(breakable) {
		this.cutSceneBreakable = breakable;
		if (breakable) this.cutSceneBrokenAt = null;
		else if (this.cutSceneBrokenAt !== null)
			this.cutSceneBrokenAt = this.services.game?.gameTime ?? 0;
	}

	/**
	 * CutSceneBroken. The first block of CUTSKIP2.BCS runs SetCutSceneBreakable(FALSE) and continues
	 * into a second one with the same condition, so a break outlives that action by the same tick only.
	 */
	cutSceneBroken() {
		if (this.cutSceneBrokenAt === null) return false;
		return this.cutSceneBreakable || this.cutSceneBrokenAt === (this.services.game?.gameTime ?? 0);
	}

	/** Escape in a breakable cutscene: the area's own script skips the rest. */
	breakCutScene() {
		const running = this.screenFlags & (1 << ScreenFlags.Cutscene);
		if (!running || !this.cutSceneBreakable || this.cutSceneBrokenAt !== null) return false;
		this.cutSceneBrokenAt = this.services.game?.gameTime ?? 0;
		Log(LogLevel.MESSAGE, "GameControl", "The player skips the cutscene");
		return true;
	}

	/**
	 * DispatchEvent (GameControl.cpp:687–701): TAB shows the overhead names/HP while held
	 * (DisplayHeadHPNames); ESCAPE resets the action bar and the target mode.
	 *
	 * Port addition: in BG2:EE the same key is "Reveal Details" — while it is held the
	 * containers and doors are outlined too, using the flag pair ALT uses (:587–590).
	 * Tab's release is observed even if a different window has taken keyboard focus.
	 */
	dispatchEvent(event) {
		if (event.type === EventType.KeyUp)
			return event.keycode === GEM_KEY.TAB && this.tabReveal && this.onKeyRelease(event);
		// before the guard below: a cutscene ignores every other key
		if (event.keycode === GEM_KEY.ESCAPE && this.breakCutScene()) return true;

		// GameControl.cpp:687–690 — `if (!window || window->IsDisabled() || (Flags() &
		// IgnoreEvents)) return false;`: the *window's* disabled state (a top window is open),
		// never the control's own. r1694e: the port read `this.isDisabled()` plus a
		// host-invented `services.ignoreEvents` seam because the control was never attached to
		// the game window (Interface.cpp:879, now `attachGameControl`).
		if (!this.window || this.window.isDisabled() || this.flags & ViewFlags.IgnoreEvents)
			return false;
		if (event.keycode === GEM_KEY.TAB) {
			this.services.displayHeadHPNames?.(true, this.viewport);
			this.tabReveal = true;
			return true;
		}
		if (event.keycode === GEM_KEY.ESCAPE) {
			this.services.resetActionBar?.();
			this.services.setEventFlag?.(EF_RESETTARGET);
		}
		return false;
	}

	/** DisplayString (GameControl.cpp:2744–2757) — verified, unit-tested (gamecontrol-draw.test.js). */
	displayString(target) {
		if (!target || target.overHead?.empty?.() || target.overHead?.isDisplaying?.()) return;
		// add as a "subtitle" to the main message window
		// GameControl.cpp:2750–2754 — `core->GetDictionary().Get("Duplicate Floating Text", 0)`
		// then `displaymsg->DisplayString(...)`; both reads went to unsupplied seams, so the
		// duplicate never reached the message window (wave 19 W19-S5-05).
		const lookup = getDictionary().get("Duplicate Floating Text", 0);
		if (lookup) getDisplayMessage()?.displayString?.(target.overHead.getText?.());
		target.overHead.display?.(true, 0);
	}

	/** DrawArrowMarker (GameControl.cpp:302–316): HUD-scoped edge arrow — outside
	 * the viewport only, direction from the viewport center, blitted color-modulated
	 * at the viewport-edge intercept minus the origin. */
	drawArrowMarker(p, color) {
		const wm = this.services.windowManager ?? getWindowManager();
		if (!wm) {
			Log(LogLevel.ERROR, "GUI", "DrawArrowMarker: no WindowManager instance");
			return;
		}
		using _hudLock = wm.drawHUD(this.services.video); // HUDLock pushes HUDBuf (WindowManager.h:50–63)
		const dp = this.#edgeTowards(p);
		if (!dp) return;
		const dir = getOrient(this.viewport.center(), p);
		const arrow = getScrollCursorSprite(dir, 0, this.services.gameData ?? null);
		if (!arrow) return; // GetScrollCursorSprite already logged (rule 12)
		this.services.video?.blitGameSprite?.(
			arrow,
			dp,
			BlitFlags.COLOR_MOD | BlitFlags.BLENDED,
			color,
		);
	}

	/**
	 * The part of the screen that shows the world: without the bars at the left and right edge and
	 * the windows in the lower half: the action bar and the messages above it (LOCATOR-1).
	 */
	#openView() {
		const { x, y, w, h } = this.frame;
		let [left, right, bottom] = [x, x + w, y + h];
		const wm = this.services.windowManager ?? getWindowManager();
		for (const win of wm?.windows ?? []) {
			if (win === this.window || !win.isVisible()) continue;
			const f = win.frame;
			if (f.h > h / 2 && f.w < w / 4) {
				if (f.x <= x) left = Math.max(left, f.x + f.w);
				else if (f.x + f.w >= x + w) right = Math.min(right, f.x);
			} else if (f.w > w / 4 && f.y > y + h / 2) {
				bottom = Math.min(bottom, f.y);
			}
		}
		return new Region(left, y, right - left, bottom - y);
	}

	/**
	 * Where the edge of the open view meets the way to a place in the area, on the screen; null while the
	 * place itself is to be seen. Port deviation (LOCATOR-1): upstream takes the edge of the viewport
	 * (GameControl.cpp:255–268), which lies under the bars, and knows no zoom.
	 */
	#edgeTowards(p) {
		const view = this.#openView();
		const scale = this.frame.w / this.viewport.w || 1; // below 1 while the view is zoomed out
		const at = new Point(
			Math.round(this.frame.x + (p.x - this.viewport.x) * scale),
			Math.round(this.frame.y + (p.y - this.viewport.y) * scale),
		);
		return view.pointInside(at) ? null : view.intercept(at);
	}

	/**
	 * Port addition (rule 25, LOCATOR-1): the arrows towards party members off the screen. Upstream has
	 * the slider "Locator Feedback Level" (GUIOPT.py:357) and nothing that reads it. The game explains the
	 * levels in string 18025 (0 never, 1 who takes damage, 2 also who is picked, 3 and more always), and
	 * its LOCATER.BAM holds eight arrows, east first and then counterclockwise, anchored at their tips.
	 */
	drawLocators() {
		const level = getDictionary().get("Locator Feedback Level", 0) ?? 0;
		const game = this.services.game ?? null;
		if (level < 1 || !game || this.screenFlags & (1 << ScreenFlags.Cutscene)) return;
		const wanted = (pc) =>
			level > 2 ||
			(level > 1 && pc.getGlobalID() === this.lastActorID) ||
			(pc.hurtAt !== undefined && (game.gameTime - pc.hurtAt) >>> 0 < LOCATOR_TICKS);
		const area = game.getCurrentArea?.() ?? null;
		const away = game.pcs.filter((pc) => pc.getCurrentArea?.() === area && wanted(pc));
		if (away.length === 0) return;
		const wm = this.services.windowManager ?? getWindowManager();
		if (!wm) {
			Log(LogLevel.ERROR, "GUI", "DrawLocators: no WindowManager instance");
			return;
		}
		using _hudLock = wm.drawHUD(this.services.video);
		for (const pc of away) {
			const tip = this.#edgeTowards(pc.Pos);
			if (!tip) continue;
			const { x, y } = this.viewport.center();
			const turn = Math.round(Math.atan2(y - pc.Pos.y, pc.Pos.x - x) / (Math.PI / 4)) & 7;
			const arrow = this.services.gameData?.getBAMSprite?.("LOCATER", turn, 0, true) ?? null;
			if (!arrow) {
				Log(LogLevel.DEBUG, "GUI", "DrawLocators: LOCATER.BAM has no arrow {}", turn);
				return;
			}
			const flags = BlitFlags.COLOR_MOD | BlitFlags.BLENDED; // the art is a white outline
			this.services.video?.blitGameSprite?.(arrow, tip, flags, ColorGreen);
		}
	}

	/** DrawFormation (GameControl.cpp:241–247): every member gets a reticle at its
	 * formation point, translated into viewport space. */
	drawFormation(actors, formationPoint, angle) {
		const formationPoints = this.getFormationPoints(formationPoint, actors, angle);
		for (let i = 0; i < actors.length; i++) {
			const fp = formationPoints[i];
			this.drawTargetReticleForActor(
				actors[i],
				new Point(fp.x - this.viewport.origin.x, fp.y - this.viewport.origin.y),
			);
		}
	}

	/**
	 * The debug flags one frame draws with — DrawSelf's `tmpflags`
	 * (GameControl.cpp:587–590): `DebugFlags`, plus the container/door highlight pair
	 * while ALT is held. The port's host draws the map from its own frame loop
	 * (it never calls DrawSelf), so it asks for the same single expression here
	 * instead of recomputing the law on the host side (rule 13).
	 */
	mapDebugFlags() {
		let flags = GameControl.DebugFlags;
		if (modState(GEM_MOD.ALT) || this.tabReveal || this.revealDetails)
			flags |= DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS;
		return flags;
	}

	/**
	 * Port addition (BG2:EE "Reveal Details", tooltip strref 74260): the right-pane
	 * magnifier keeps the container/door highlight on. GemRB has no such toggle — it
	 * sets that flag pair while ALT is held (GameControl.cpp:587–590) and from a
	 * two-finger touch (:1576–1579), which touch-up clears unless ALT is down
	 * (:1601–1605). The button adds those bits to the draw flags independently of
	 * those inputs. The drawing law is `Map::DrawHighlightables` (Map.cpp:710–753).
	 * @returns {boolean} the new state
	 */
	toggleRevealDetails() {
		this.revealDetails = !this.revealDetails;
		// the same MESSAGE line the cheat key prints (:1099–1100)
		Log(LogLevel.MESSAGE, "GameControl", `Reveal details ${this.revealDetails ? "ON" : "OFF"}`);
		return this.revealDetails;
	}

	/** DrawSelf (GameControl.cpp:577–623): info outlines, the fog-updating map,
	 * tracking arrows, the hover arrow, the selection rect, and the on-screen
	 * DisplayText countdown. `screen` is the draw region for the centered text. */
	drawSelf(video, screen, clip) {
		const game = this.services.game ?? null;
		const area = game?.getCurrentArea?.() ?? null;
		if (!area) return;

		this.outlineInfoPoints();
		this.outlineDoors();
		this.outlineContainers();

		const tmpflags = this.mapDebugFlags();
		// drawmap must run here so it updates the fog of war (:576)
		area.drawMap(this.viewport, this.services.fogRenderer ?? getFogRenderer(), tmpflags);

		this.drawTrackingArrows();

		if (this.lastActorID && !(this.getDialogueFlags() & DF.FREEZE_SCRIPTS)) {
			const actor = this.getLastActor();
			// :581–585; who is in the party has an arrow of the game's own (LOCATOR-1)
			if (actor && !actor.InParty) this.drawArrowMarker(actor.Pos, ColorGreen);
		}
		this.drawLocators();

		if (this.isSelectionRect) {
			const r = this.selectionRect();
			r.x -= this.viewport.origin.x;
			r.y -= this.viewport.origin.y;
			video?.drawRect?.(r, ColorGreen, false); // :587–593
		}

		if (this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT) && this.DisplayText) {
			const colors = {
				fg: this.services.displaymsg?.getColor?.(GUIColors.FLOAT_TXT_INFO) ?? ColorBlack,
				bg: ColorBlack,
			};
			getTextFont()?.print?.(
				screen,
				this.DisplayText,
				IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE,
				colors,
				video,
			);
			if (!(this.getDialogueFlags() & DF.FREEZE_SCRIPTS)) {
				// replicating original engine behaviour (GameControl.cpp:611–620)
				if (this.DisplayTextTime === 0) {
					this.setDisplayText("", 0);
				} else {
					this.DisplayTextTime--;
				}
			}
		}
	}

	/**
	 * DrawTargetReticle (GameControl.cpp:317–395) — the selection ellipse broken
	 * into four segments around the color-cycle shimmer offset. Ellipse points come
	 * from PlotEllipse in quadrant order (I, II, III, IV per step); the diagonal
	 * bisector `left()` marks where each side segment ends, then straight lines run
	 * from the segment tips to the reticle center.
	 */
	drawTargetReticle(size, color, p, radialOffset = 0) {
		const video = this.services.video;
		if (!video) {
			// Rule 12 port addition: upstream's VideoDriver is always present.
			Log(LogLevel.ERROR, "GUI", "DrawTargetReticle: no video driver injected");
			return;
		}
		const offset = globalColorCycle.stepValue() >> 1; // :319
		const offsetH = new Point(offset, 0);
		const offsetV = new Point(0, offset);
		// segments should not go outside the selection radius (:322–325)
		const xradius = size * 4 - 5 + radialOffset;
		const yradius = size * 3 - 5 + radialOffset;
		// r = p - s.Center(), s = (2xr, 2yr) → center (xr, yr)
		const r = new Region(p.x - xradius, p.y - yradius, xradius * 2, yradius * 2);
		const points = plotEllipse(r);

		// a line bisecting the ellipse diagonally (:333–335)
		const adj = new Point(size + 1, 0);
		let b1 = r.origin.sub(adj);
		let b2 = r.maximum().add(adj);

		let i = 0;
		// points are ordered per quadrant: 2 left-segment, 2 right-segment each step
		for (; i < points.length; i += 4) {
			const q1 = points[i];
			const q2 = points[i + 1];
			const q3 = points[i + 2];
			const q4 = points[i + 3];
			if (left(b1, b2, q1)) break; // remaining points are top/bottom segments
			video.drawPoint(q1.add(offsetH), color);
			video.drawPoint(q2.sub(offsetH), color);
			video.drawPoint(q3.sub(offsetH), color);
			video.drawPoint(q4.add(offsetH), color);
		}
		if (i >= points.length - 4) {
			// Upstream asserts (:358); rule 12 turns the failure into a logged refusal.
			Log(LogLevel.ERROR, "GUI", `DrawTargetReticle: ellipse geometry exhausted at size ${size}`);
			return;
		}

		// the current points are the ends of the side segments (:354–358)
		const p2 = new Point(p.x, p.y);
		video.drawLine(points[i++].add(offsetH), p2.add(offsetH), color); // begin right segment
		video.drawLine(points[i++].sub(offsetH), p2.sub(offsetH), color); // begin left segment
		video.drawLine(points[i++].sub(offsetH), p2.sub(offsetH), color); // end left segment
		video.drawLine(points[i++].add(offsetH), p2.add(offsetH), color); // end right segment

		b1 = r.origin.add(adj);
		b2 = r.maximum().sub(adj);
		for (; i < points.length; i += 4) {
			if (left(b1, b2, points[i])) break; // skip the void between segments
		}

		// the current points are the ends of the top/bottom segments (:367–370)
		video.drawLine(points[i++].add(offsetV), p2.add(offsetV), color); // begin top segment
		video.drawLine(points[i++].add(offsetV), p2.add(offsetV), color); // end top segment
		video.drawLine(points[i++].sub(offsetV), p2.sub(offsetV), color); // begin bottom segment
		video.drawLine(points[i++].sub(offsetV), p2.sub(offsetV), color); // end bottom segment

		// remaining points are top/bottom segments (:373–379)
		for (; i < points.length; i += 4) {
			const q1 = points[i];
			const q2 = points[i + 1];
			const q3 = points[i + 2];
			const q4 = points[i + 3];
			video.drawPoint(q1.add(offsetV), color);
			video.drawPoint(q2.add(offsetV), color);
			video.drawPoint(q3.sub(offsetV), color);
			video.drawPoint(q4.sub(offsetV), color);
		}
	}

	/** DrawTargetReticle(Movable variant, GameControl.cpp:397–404) — the target's own
	 * circle size, selected color, and the over blend from GlobalColorCycle.
	 * JS cannot overload: the actor variant is named explicitly. */
	drawTargetReticleForActor(target, p, offset = 0) {
		const size = target.circleRadius?.() ?? target.circleSize2Radius?.() ?? 0;
		const green = target.selectedColor;
		const color = target.Over ? globalColorCycle.blend(target.overColor, green) : green; // GameControl.cpp:401 — Selectable::Over (GCF-4)
		this.drawTargetReticle(size, color, p, offset);
	}

	/** DrawTargetReticles (GameControl.cpp:625–649): formation rotation draws the
	 * formation instead; otherwise waypoint reticles plus the final destination. */
	drawTargetReticles() {
		const game = this.services.game ?? null;
		if (this.isFormationRotation) {
			const angle = angleFromPoints(this.gameMousePos(), this.gameClickPoint);
			this.drawFormation(game?.selected ?? [], this.gameClickPoint, angle);
			return;
		}
		for (const selectee of game?.selected ?? []) {
			if (!selectee) continue;
			if (!selectee.shouldDrawReticle?.()) continue;
			const path = selectee.getPath?.() ?? [];
			for (const step of path) {
				if (!step.waypoint) continue;
				const wp = step.point.sub(this.viewport.origin);
				this.drawTargetReticleForActor(selectee, wp);
			}
			// always draw the last step (:411)
			this.drawTargetReticleForActor(selectee, selectee.Destination.sub(this.viewport.origin));
		}
	}

	/** DrawTrackingArrows (GameControl.cpp:557–574): black edge arrows around the
	 * tracked actor, excluding party members and untrackedable monsters; a dead
	 * tracker id is cleared. */
	drawTrackingArrows() {
		if (!this.trackerID) return;
		const game = this.services.game ?? null;
		const area = game?.getCurrentArea?.() ?? null;
		if (!area) {
			// Rule 12 port addition: upstream dereferences area blindly.
			Log(LogLevel.ERROR, "GUI", "DrawTrackingArrows: no current area for tracker id");
			this.trackerID = 0;
			return;
		}
		const actor = area.getActorByGlobalID?.(this.trackerID) ?? null;
		if (actor) {
			const monsters =
				area.getAllActorsInRadius?.(
					actor.Pos,
					GA.NO_DEAD | GA.NO_LOS | GA.NO_UNSCHEDULED,
					this.distance,
				) ?? [];
			for (const monster of monsters) {
				if (monster.isInExtendedParty?.()) continue;
				if (monster.getStat(IE.IE_NOTRACKING)) continue;
				this.drawArrowMarker(monster.Pos, ColorBlack);
			}
		} else {
			this.trackerID = 0; // :439
		}
	}

	/** FlagsChanged (GameControl.cpp:2799–2806) — verified, unit-tested (r1857-gamecontrol-unmentioned.test.js). */
	flagsChanged(_oldflags) {
		if (this.flags & ViewFlags.IgnoreEvents) {
			this.clearMouseState();
			this.vpVector = new Point(0, 0);
			this.scrollKeysDown = 0;
			this.scrollKeysActive = 0;
		}
	}

	/** GetFormationOffset (GameControl.cpp:131–135) — verified, unit-tested (gamecontrol-formation.test.js).
	 * `Point` is returned **by value** upstream, and `Actor::FollowOffset` is a value member
	 * (`Actor.h:501`), so the caller gets its own point: handing out the cached row's object
	 * let `FollowObjectFormation` store a table slot in `FollowOffset`, and the next
	 * `FollowOffset.invalidate()`/`.x=/.y=` (`Actions.cpp:7185,7207,7247–7248`) rewrote the
	 * engine-wide `formatio` row for every later group move (found-issues PF-1, r2091). */
	getFormationOffset(formation, pos) {
		const table = formationRow(this.services, formation);
		// `uint8_t pos` (`GameControl.cpp:131`) narrows the ieDword action field before the clamp.
		const p = Math.min(pos & 0xff, (table.length || 10) - 1); // FORMATIONSIZE
		const offset = table[p];
		return offset ? new Point(offset.x, offset.y) : new Point(0, 0);
	}

	/** GetFormationPoint (GameControl.cpp:137–229) — verified, unit-tested (r1597-formation-timing-tables.test.js): integer Points, as upstream (RotatePoint truncates).
	 * The angle is a C `float_t` and reaches `RotatePoint` (cos/sin) as a float sum twice
	 * (GameControl.cpp:153,213), so every sum here goes through float32; keeping it in double
	 * rounded the angle differently and moved slots by up to 1 px (found-issues PF-3, r2091).
	 * `exclude` defaults to an empty list, as GameControl.h:112 does. */
	getFormationPoint(origin, pos, angle, exclude = []) {
		const game = this.services.game;
		const area = game?.getCurrentArea?.();
		const radius = 18; // 36 diameter copied from make_formation.py
		const formationid = game?.getFormation?.() ?? 0;
		const formation = formationRow(this.services, formationid);
		const FORMATIONSIZE = formation.length || 10;
		const stepVec = new Point(0, 0);
		const direction = pos % 2 === 0 ? 1 : -1;
		// correct for the innate orientation of the points
		const a = Math.fround(angle + Math.PI / 2);
		let vec;
		if (pos < FORMATIONSIZE) {
			// rotate formation around (0,0)
			vec = rotatePoint(formation[pos] ?? new Point(0, 0), a);
			stepVec.y = radius;
		} else {
			// line formation perpendicular to the start point, alternating +/-90 degrees
			const p = formation[FORMATIONSIZE - 1] ?? new Point(0, 0);
			vec = rotatePoint(p, a);
			stepVec.x = radius * direction;
		}
		vec.y = Math.trunc(vec.y * 0.75); // isometric projection (int Point *= 0.75f)
		let dest = new Point(vec.x + origin.x, vec.y + origin.y);
		let step = 0;
		const maxStep = 4;
		let stepAngle = 0.0;
		const start = vec;
		const nextDest = () => {
			// sweep a pi arc a radius away, oriented by direction; grow the radius each sweep
			stepAngle = Math.fround(stepAngle + Math.fround((Math.PI / 4 / (step + 1)) * direction));
			if (stepAngle > Math.PI || stepAngle < -Math.PI) {
				step++;
				stepAngle = 0.0;
				if (stepVec.y !== 0) stepVec.y += radius;
				else stepVec.x += radius * direction;
			}
			const rotated = rotatePoint(stepVec, Math.fround(a + stepAngle));
			rotated.y = Math.trunc(rotated.y * 0.75); // isometric projection
			return new Point(origin.x + start.x + rotated.x, origin.y + start.y + rotated.y);
		};
		while (step < maxStep) {
			// look for points within some radius
			if (exclude.some((p) => p.isWithinRadius?.(radius, dest))) {
				dest = nextDest();
				continue;
			}
			if (
				area?.isExplored?.(dest) &&
				!((area.getBlocked?.(dest) & (1 | 192)) /* PASSABLE | ACTOR */)
			) {
				dest = nextDest();
				continue;
			}
			break;
		}
		// never found a suitable point; fall back to origin, let the pathfinder sort it out
		if (step === maxStep) return origin;
		return dest;
	}

	/** GetFormationPoints (GameControl.cpp:231–239) — verified, unit-tested (r1860-gamecontrol-prose.test.js). */
	getFormationPoints(origin, actors, angle) {
		const formation = [];
		for (let i = 0; i < actors.length; i++) {
			formation.push(this.getFormationPoint(origin, i, angle, formation));
		}
		return formation;
	}

	/** GetTargetActionCursor (GameControl.cpp:1263–1289) — verified, unit-tested (r1857-gamecontrol-unmentioned.test.js). */
	getTargetActionCursor(mode) {
		let curIdx = -1;
		switch (mode) {
			case TargetMode.Talk:
				curIdx = IE_CURSOR.IE_CURSOR_TALK;
				break;
			case TargetMode.Attack:
				curIdx = IE_CURSOR.IE_CURSOR_ATTACK;
				break;
			case TargetMode.Cast:
				curIdx = IE_CURSOR.IE_CURSOR_CAST;
				break;
			case TargetMode.Defend:
				curIdx = IE_CURSOR.IE_CURSOR_DEFEND;
				break;
			case TargetMode.Pick:
				curIdx = IE_CURSOR.IE_CURSOR_PICK;
				break;
			default:
				break;
		}
		if (curIdx !== -1) return this.services.cursorAt?.(curIdx) ?? null;
		return null;
	}

	/** HandleActiveRegion (GameControl.cpp:2101–2168) — verified, unit-tested (gamecontrol-region.test.js). */
	handleActiveRegion(trap, actor, p) {
		if (actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return false;
		if (this.targetMode === TargetMode.Cast && this.spellCount) {
			// we'll get the active region from the coordinates (if needed)
			this.tryToCast(actor, p);
			return true; // don't bother with this region further
		}
		if (this.targetMode === TargetMode.Pick) {
			this.tryToDisarm(actor, trap);
			return true;
		}
		if (actor.fxqueue?.hasEffectWithParam?.(this.services.puppetRef, 3)) return false;
		switch (trap.Type) {
			case 3 /* ST_TRAVEL */:
				trap.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
				actor.objects.LastMarked = trap.getGlobalID();
				// clear the go closer flag (GameControl.cpp:2127 — Map's field is lastGoCloser)
				trap.getCurrentArea().lastGoCloser = 0;
				return false;
			case 2 /* ST_TRIGGER */:
				// pst, eg. ar1500
				if (trap.getDialog?.() && !trap.getDialog().isEmpty?.()) {
					trap.addActionString?.("Dialogue([PC])"); // GameControl.cpp:2126 (string overload)
					return true;
				}
				// always display overhead text; totsc's ar0511 library relies on it
				this.displayString(trap);
				// only the 'trapped' flag should be honoured; check reset trap and deactivated flags
				if (trap.Scripts?.[0]) {
					if (
						!((trap.Flags & 256) /* TRAP_DEACTIVATED */) &&
						!(this.getDialogueFlags() & DF.FREEZE_SCRIPTS)
					) {
						trap.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
						actor.objects.LastMarked = trap.getGlobalID();
						// directly feeding the event, even if there are actions in the queue
						trap.executeScript?.(1);
						trap.processActions?.();
					}
				}
				// pst has an infopoint that needs to trigger but covers two others that also do
				if (trap.Flags & 128 /* TRAP_SILENT */) {
					const map = trap.getCurrentArea();
					const ip2 = map?.tileMap?.getInfoPoint?.(p, true);
					this.displayString(ip2);
				}
				if (trap.getUsePoint?.()) {
					actor.commandActor?.(
						this.services.generateAction?.(`TriggerWalkTo("${trap.getScriptName()}")`),
					);
					return true;
				}
				return true;
			default:
				break;
		}
		return false;
	}

	/** HandleContainer (GameControl.cpp:2026–2066) — verified, unit-tested (gamecontrol-handle.test.js). */
	handleContainer(container, actor) {
		if (
			actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */ ||
			actor.fxqueue?.hasEffectWithParam?.(this.services.puppetRef, 3)
		) {
			return;
		}
		// container is disabled, it should not react
		if (container.Flags & 160 /* CONT_DISABLED */) return;
		if (this.targetMode === TargetMode.Cast && this.spellCount) {
			// we'll get the container back from the coordinates
			this.targetTypes |= GA.POINT;
			this.tryToCast(actor, container.Pos);
			// do not reset target_mode, TryToCast does it for us
			return;
		}
		this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
		if (this.targetMode === TargetMode.Attack) {
			actor.commandActor?.(
				this.services.generateAction?.(`BashDoor("${container.getScriptName()}")`),
			);
			return;
		}
		if (this.targetMode === TargetMode.Pick) {
			this.tryToPick(actor, container);
			return;
		}
		// familiars can not pick up items
		if (actor.getBase(IE.IE_EA) === IE.EA_FAMILIAR) {
			// GameControl.cpp:2059 — displaymsg->DisplayConstantString(FamiliarNoHands, WHITE, actor)
			this.services.displaymsg?.displayConstantString(
				HCStrings.FamiliarNoHands,
				GUIColors.WHITE,
				actor,
			);
			return;
		}
		container.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
		this.services.setCurrentContainer?.(actor, container);
		actor.commandActor?.(this.services.generateAction?.("UseContainer()"));
	}

	/** HandleDoor (GameControl.cpp:2069–2098) — verified, unit-tested (r1609-gamecontrol-door-defend.test.js), unit-tested
	 * (r1609-gamecontrol-door-defend.test.js). */
	handleDoor(door, actor) {
		if (actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return;
		if (this.targetMode === TargetMode.Cast && this.spellCount) {
			// we'll get the door back from the coordinates
			const { point } = door.getClosestApproach(actor.Pos);
			this.tryToCast(actor, point);
			return;
		}
		this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
		if (this.targetMode === TargetMode.Attack) {
			actor.commandActor?.(this.services.generateAction?.(`BashDoor("${door.getScriptName()}")`));
			return;
		}
		if (this.targetMode === TargetMode.Pick) {
			this.tryToPick(actor, door);
			return;
		}
		door.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
		// internal gemrb toggle door action hack - should we use UseDoor instead?
		const toggle = this.services.generateAction?.("NIDSpecial9()");
		if (toggle) toggle.int0Parameter = door.getGlobalID();
		actor.commandActor?.(toggle);
	}

	/** InitFormation (GameControl.cpp:2172–2185) — verified, unit-tested (r1860-gamecontrol-prose.test.js). */
	initFormation(clickPoint, rotating) {
		// single actors don't get rotated, but ensure isFormationRotation is set (OnMouseUp tests it)
		if (this.isFormationRotation || !this.services.game?.selected?.length) return;
		const selectedActor = this.getMainSelectedActor();
		this.isFormationRotation = rotating;
		this.formationBaseAngle = angleFromPoints(clickPoint, selectedActor.Pos);
		this.cursorIndex = IE_CURSOR.IE_CURSOR_USE;
	}

	/** IsDisabledCursor (GameControl.cpp:1499–1506) — verified, unit-tested (gamecontrol-cursor.test.js). */
	isDisabledCursor() {
		let isDisabled = super.isDisabledCursor(); // View::IsDisabledCursor
		if (this.lastCursor !== IE_CURSOR.IE_CURSOR_INVALID) {
			isDisabled = isDisabled || Boolean(this.lastCursor & IE_CURSOR.IE_CURSOR_GRAY);
		}
		return isDisabled;
	}

	/** MakeSelection (GameControl.cpp:2714–2726) — verified, unit-tested (gamecontrol-selection.test.js). */
	makeSelection(extend) {
		const game = this.services.game;
		if (!extend && this.highlighted.length) {
			game?.selectActor(null, false, 0 /* SELECT_NORMAL */);
		}
		for (const act of this.highlighted) {
			act.setOver?.(false);
			game?.selectActor(act, true, 0 /* SELECT_NORMAL */);
		}
	}

	/** MoveViewportTo (GameControl.cpp:1760–1828) — verified, unit-tested (gamecontrol-input.test.js); C trunc-toward-zero division fixed at :1107/:1118. */
	moveViewportTo(p, center, speed) {
		const area = this.currentArea();
		let canMove = area != null;
		let mwinh = 0;
		// Point is a pair of ints in C++ (GameControl.cpp:1760). A view at half a pixel has no row in the
		// outline of a trigger, door or container under the pointer (HALFPIXEL-1).
		const pp = new Point(p.x | 0, p.y | 0);
		const differs = pp.x !== this.viewport.origin.x || pp.y !== this.viewport.origin.y;
		if (center || (!(this.updateVPTimer && speed) && canMove && differs)) {
			const mta = getMessageTextArea();
			if (mta) mwinh = Math.trunc((mta.getWindow().frame.h * this.getScalePercent()) / 100);
		}
		if (this.updateVPTimer && speed) {
			this.updateVPTimer = false;
			// account for message window height (can cover the center at lowest resolutions)
			if (center) pp.y += Math.floor(mwinh / 2);
			this.services.setMoveViewPort?.(pp, speed, center);
		} else if (canMove && differs) {
			this.updateVPTimer = true;
			const mapsize = area.getSize?.() ?? { w: 0, h: 0 };
			if (center) {
				pp.x -= Math.floor(this.viewport.w / 2);
				pp.y -= Math.floor(this.viewport.h / 2);
			}
			// TODO: make the overflow more dynamic
			if (this.viewport.w >= mapsize.w + 64) {
				// C int division truncates toward zero; the numerator is <= -64 here (GameControl.cpp:1795)
				pp.x = Math.trunc((mapsize.w - this.viewport.w) / 2);
				canMove = false;
			} else if (pp.x + this.viewport.w >= mapsize.w + 64) {
				pp.x = mapsize.w - this.viewport.w + 64;
				canMove = false;
			} else if (pp.x < -64) {
				pp.x = -64;
				canMove = false;
			}
			const padding = 50;
			if (this.viewport.h >= mapsize.h + mwinh + padding) {
				// C int division truncates toward zero; the numerator is negative here (GameControl.cpp:1807)
				pp.y = Math.trunc((mapsize.h - this.viewport.h) / 2) + padding;
				canMove = false;
			} else if (pp.y + this.viewport.h >= mapsize.h + mwinh + padding) {
				pp.y = mapsize.h - this.viewport.h + mwinh + padding;
				canMove = false;
			} else if (pp.y < 0) {
				pp.y = 0;
				canMove = false;
			}
			this.moveViewportUnlockedTo(pp, false); // we already handled centering
		} else {
			this.updateVPTimer = true;
			canMove = differs;
		}
		if (canMove) this.services.updateSoundEffects?.();
		return canMove;
	}

	/** MoveViewportUnlockedTo (GameControl.cpp:1749–1758) — verified, unit-tested (r1332-verify.test.js); int Point half (Math.trunc) fixed. */
	moveViewportUnlockedTo(p, center) {
		// Point is int in C++: viewport.w / 2 is integer division (GameControl.cpp:1751)
		const half = new Point(Math.trunc(this.viewport.w / 2), Math.trunc(this.viewport.h / 2));
		const pp = new Point(p.x, p.y);
		if (center) {
			pp.x -= half.x;
			pp.y -= half.y;
		}
		this.services.setListenerPosition?.({ x: pp.x + half.x, y: pp.y + half.y });
		this.viewport.origin = pp;
	}

	/**
	 * OnCheatKeyRelease (GameControl.cpp:893–1158) — the ctrl debug keys. Gated by
	 * `core->CheatEnabled()` (`config.CheatFlag`, Interface.h:717–720, set from
	 * `EnableCheatKeys`, InterfaceConfig.cpp:169), it treats the last-touched actor
	 * (`lastActorID`), the hovered object and the mouse position as the debug
	 * handles and **always** consumes the event (`return true`, :1148–1150) so a
	 * cheat key never leaks into normal key handling.
	 *
	 * Deviations (all documented at the limb): upstream's terminal output goes
	 * through `fmt::println`; the engine has no stdout, so the dump limbs log at
	 * MESSAGE through `Log` (the same convention `dumpActorInfo` already uses), and
	 * `FlushLogs()` is unnecessary because a log write is immediate.
	 */
	onCheatKeyRelease(key, mod) {
		if (!cheatEnabled(getConfig())) return false; // :888
		const game = this.services.game ?? null;
		const area = game?.getCurrentArea?.() ?? null;
		if (!game || !area) return false; // :892–894

		const gameMousePos = this.gameMousePos();
		const over = this.overMe && this.overMe.Type !== ST_ACTOR ? this.overMe : null;
		let lastActor = area.getActorByGlobalID?.(this.lastActorID) ?? null;

		const chr = key?.character ?? String.fromCharCode(key?.keycode ?? 0);
		switch (chr) {
			case "a": // switches through the avatar animations
				lastActor?.getNextAnimation?.(); // :906–910
				break;
			case "c": {
				// force cast a hardcoded spell: caster = last selected, target = hover
				if (!game.selected.length) break; // :915–916
				const hover = this.getHoverObject(); // :919–920
				if (hover) {
					const src = game.selected[0]; // :919
					src.setSpellResRef?.(TEST_SPELL); // :920
					src.castSpell?.(hover, false); // :921
					if (src.objects?.LastSpellTarget)
						src.castSpellEnd?.(0, false); // :922–923
					else src.castSpellPointEnd?.(0, false); // :924–925
				}
				break;
			}
			case "d": // detect a trap or door
				if (over) {
					if (this.overMe.Type === ST_DOOR) over.tryDetectSecret?.(256, this.lastActorID); // :931
					over.detectTrap?.(256, this.lastActorID); // :933
				}
				break;
			case "e": // reverses pc order (useful for parties bigger than 6)
				game.reversePCs?.(); // :936
				break;
			case "g": // shows loaded areas and other game information
				Log(LogLevel.DEBUG, "Game", `${game.dump?.() ?? ""}`); // :939
				break;
			case "i": {
				// interact trigger (from the original game) — :962–981
				if (!lastActor) {
					lastActor = area.getActor?.(gameMousePos, GA.DEFAULT) ?? null;
					if (!lastActor) break;
				}
				if (
					lastActor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE ||
					lastActor.getCurrentArea?.() !== area
				)
					break;
				const size = game.getPartySize(true);
				if (size < 2) break;
				for (let i = coreRoll(1, size, 0); i < 2 * size; i++) {
					// :973 core->Roll(1, size, 0)
					const target = game.getPC(i % size, true);
					if (target === lastActor) continue;
					if (target?.getStat?.(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) continue; // user generated pc
					lastActor.handleInteractV1?.(target);
					break;
				}
				break;
			}
			case "j": // teleports the selected actors
				for (const selectee of game.selected) {
					// :983–987
					selectee.clearActions?.();
					moveBetweenAreasCore(game, selectee, game.currentArea, gameMousePos, -1, true);
				}
				break;
			case "k": // kicks out actor
				if (lastActor?.InParty) {
					// :989–994
					lastActor.stop?.();
					lastActor.addActionString?.("LeaveParty()"); // GameControl.cpp:997 (string overload)
				}
				break;
			case "l": // play an animation (vvc/bam) over an actor
				lastActor?.addAnimation?.("S056ICBL", 0, 0, 0); // :1003–1007
				break;
			case "M": // dump the actor's animations to the log
				this.dumpActorInfo(ActorDump.Anims, area); // :1009–1011 (+FlushLogs)
				break;
			case "m": // prints a debug dump (ctrl-m in the original game too)
				if (this.overMe && this.overMe.Type !== ST_ACTOR) {
					Log(LogLevel.MESSAGE, "GameControl", `${this.overMe.dump?.() ?? ""}`); // :1014
				} else if (lastActor) {
					this.dumpActorInfo(ActorDump.Stats, area); // :1016
				} else {
					area.dump?.(false); // :1018
				}
				break;
			case "n": // prints a list of all the live actors in the area
				area.dump?.(true); // :1022
				break;
			case "o": // dump Scriptable's local vars (for Game see below)
				if (lastActor)
					printCollection("locals", lastActor.locals); // :1026
				else if (this.overMe)
					printCollection("locals", this.overMe.locals); // :1028
				else printCollection("locals", area.locals); // :1030
				break;
			case "p": // center on actor — screenFlags.Flip twice (:1033–1034)
				this.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.XOR);
				this.setScreenFlags(ScreenFlags.AlwaysCenter, BitOp.XOR);
				break;
			case "q": // joins actor to the party
				if (lastActor && !lastActor.InParty) {
					// :1036–1041
					lastActor.stop?.();
					lastActor.addActionString?.("JoinParty()"); // GameControl.cpp:1040 (string overload)
				}
				break;
			case "r": // resurrects actor
				if (!lastActor) lastActor = area.getActor?.(gameMousePos, GA.DEFAULT) ?? null; // :1044–1046
				if (lastActor) {
					const fx = lastActor.fxqueue?.createEffect?.(
						healRef,
						lastActor.getStat(IE.IE_MAXHITPOINTS),
						0x30001,
						FX_DURATION.INSTANT_PERMANENT,
					);
					if (fx) lastActor.fxqueue.addEffect(fx); // :1048–1051
				}
				break;
			case "s": // switches through the stance animations
				lastActor?.getNextStance?.(); // :1054–1057
				break;
			case "t": // advances time by 1 hour
				game.advanceTime(this.services.time?.hour_size ?? 300); // :1059–1061
				break;
			case "u": // dump GameScript GLOBAL vars
				printCollection("locals", game.locals); // :1063–1065
				break;
			case "U": // dump death vars
				printCollection("kaputz", game.kaputz); // :1066–1068
				break;
			case "V": // dump GemRB vars like the game ini settings
				printCollection("variables", getDictionary()); // :1069–1071
				break;
			case "v": // marks some of the map visited (random vision distance)
				area.exploreMapChunk(new SearchmapPoint(gameMousePos), RAND(0, 29), true); // :1072–1074
				break;
			case "w": // consolidates found ground piles under the pointed pc
				area.moveVisibleGroundPiles?.(gameMousePos); // :1075–1077
				break;
			case "x": // shows coordinates on the map
				Log(
					LogLevel.MESSAGE,
					"GameControl",
					`${area.getScriptName?.() ?? ""}: ${gameMousePos.x}.${gameMousePos.y}`,
				); // :1078–1080
				break;
			// biome-ignore lint/suspicious/noFallthroughSwitchClause: ctrl-Y falls through to ctrl-y on purpose (GameControl.cpp:1094)
			case "Y": {
				// damages all enemies by 300 (resistances apply)
				let i = area.getActorCount(false); // :1084–1093
				while (i--) {
					const victim = area.getActor(i, false);
					if (victim?.getStat?.(IE.IE_EA) === IE.EA_ENEMY) {
						const fx = victim.fxqueue?.createEffect?.(
							damageRef,
							300,
							DAMAGE.DAMAGE_MAGIC << 16,
							FX_DURATION.INSTANT_PERMANENT,
						);
						if (fx) victim.fxqueue.addEffect(fx);
					}
				}
			}
			// fallthrough — ctrl-Y also kills the pointed actor (:1094)
			case "y": {
				if (lastActor) {
					// using an action so the actor is killed correctly (synchronisation)
					lastActor.stop?.(); // :1094–1096
					const newfx = (type) =>
						lastActor.fxqueue?.createEffect?.(
							damageRef,
							300,
							type << 16,
							FX_DURATION.INSTANT_PERMANENT,
						);
					const fx = newfx(DAMAGE.DAMAGE_MAGIC); // :1100–1101
					if (fx) lastActor.fxqueue.addEffect(fx);
					if (!(lastActor.getInternalFlag?.() & IF.REALLYDIED)) {
						// :1102–1108 — finish off anything that resisted magic
						for (const type of [DAMAGE.DAMAGE_ACID, DAMAGE.DAMAGE_CRUSHING]) {
							const extra = newfx(type);
							if (extra) lastActor.fxqueue.addEffect(extra);
						}
					}
				} else if (!this.overMe) {
					break; // :1109–1110
				} else if (this.overMe.Type === ST_CONTAINER) {
					this.overMe.setContainerLocked?.(false); // :1111–1113
				} else if (this.overMe.Type === ST_DOOR) {
					this.overMe.setDoorLocked?.(0, 0); // :1114–1116
				}
				break;
			}
			case "z": // shift through the avatar animations backward
				lastActor?.getPrevAnimation?.(); // :1118–1121
				break;
			case "1": // change paperdoll armour level
				lastActor?.newStat?.(IE.IE_ARMOR_TYPE, 1, MOD_TYPE.ADDITIVE); // :1123–1126
				break;
			case "4": // show all traps and infopoints
				// :1128–1131
				GameControl.DebugFlags ^= DEBUG_SHOW_INFOPOINTS;
				Log(
					LogLevel.MESSAGE,
					"GameControl",
					`Show traps and infopoints ${GameControl.DebugFlags & DEBUG_SHOW_INFOPOINTS ? "ON" : "OFF"}`,
				);
				break;
			case "5": // :1133–1137 — cycle the wall/debug-door overlays
				GameControl.DebugFlags &= ~DEBUG_SHOW_WALLS_ALL;
				GameControl.DebugFlags |= wallFlags[wallFlagIdx];
				wallFlagIdx = (wallFlagIdx + 1) % wallFlags.length;
				break;
			case "6": // toggle between lightmap/heightmap/material/search
				// :1139–1151
				GameControl.DebugFlags &= ~DEBUG_SHOW_MAPS_ALL;
				GameControl.DebugFlags |= mapFlags[mapFlagIdx];
				mapFlagIdx = (mapFlagIdx + 1) % mapFlags.length;
				if (GameControl.DebugFlags & DEBUG_SHOW_MAPS_ALL) {
					// fog interferes with debugging the map; ctrl+7 reenables it manually
					GameControl.DebugFlags |= DEBUG_SHOW_FOG_ALL;
				} else {
					GameControl.DebugFlags &= ~DEBUG_SHOW_FOG_ALL;
					this.debugPropVal = 0; // :1149 — DebugPropVal = 0
				}
				break;
			case "7": // toggles fog of war
				// :1153–1157
				GameControl.DebugFlags &= ~DEBUG_SHOW_FOG_ALL;
				GameControl.DebugFlags |= fogFlags[fogFlagIdx];
				fogFlagIdx = (fogFlagIdx + 1) % fogFlags.length;
				break;
			default:
				break;
		}

		// always consume the event regardless if a key matched or not (:1155–1157)
		return true;
	}

	/** DumpActorInfo (GameControl.cpp:849–880) — verified, unit-tested (gamecontrol-debug.test.js).
	 * fmt::println goes through the MESSAGE log here (no stdout in the engine). */
	dumpActorInfo(dump, area) {
		if (!area) {
			Log(LogLevel.ERROR, "GameControl", "DumpActorInfo: no current area");
			return;
		}
		const mouse = this.gameMousePos();
		let actor = area.getActorByGlobalID?.(this.lastActorID) ?? area.getActorAt?.(mouse, GA.DEFAULT);
		if (!actor) {
			for (let i = area.getActorCount(true) - 1; i >= 0; i--) {
				const candidate = area.getActor(i, true);
				if (candidate?.isOver?.(mouse)) {
					actor = candidate;
					break;
				}
			}
		}
		if (!actor) {
			Log(LogLevel.DEBUG, "GameControl", "DumpActorInfo: no actor at {}", mouse);
			return;
		}
		if (dump === ActorDump.Stats) Log(LogLevel.MESSAGE, "GameControl", "{}", actor.dump());
		else if (dump === ActorDump.Anims) {
			const anims = actor.getAnims?.();
			if (!anims) {
				Log(
					LogLevel.ERROR,
					"GameControl",
					"DumpActorInfo: {} has no animations",
					actor.getScriptName?.(),
				);
				return;
			}
			// fmt "{1:<{0}}" with width 10 left-pads each label (GameControl.cpp:873–876)
			// and "{:#x}" prints 0x-prefixed hex; Log only expands bare "{}".
			const label = (text) => text.padEnd(10);
			const hex = (value) => `0x${(value >>> 0).toString(16)}`;
			Log(LogLevel.MESSAGE, "GameControl", "{}: {}", label("Anim ID"), hex(anims.getAnimationID()));
			Log(LogLevel.MESSAGE, "GameControl", "{}: {}", label("BloodColor"), anims.getBloodColor());
			Log(LogLevel.MESSAGE, "GameControl", "{}: {}", label("Flags"), hex(anims.getFlags()));
		}
	}

	/** DebugPaint (GameControl.cpp:1508–1528) — verified, unit-tested (gamecontrol-debug.test.js). */
	debugPaint(point, sample) {
		if (!(GameControl.DebugFlags & DEBUG_SHOW_MAPS_ALL)) return;
		const area = this.currentArea();
		if (!area) {
			Log(LogLevel.ERROR, "GameControl", "DebugPaint: no current area");
			return;
		}
		let property = TileProperty.SEARCH_MAP;
		if (GameControl.DebugFlags & DEBUG_SHOW_MATERIALMAP) property = TileProperty.MATERIAL;
		else if (GameControl.DebugFlags & DEBUG_SHOW_HEIGHTMAP) property = TileProperty.ELEVATION;
		else if (GameControl.DebugFlags & DEBUG_SHOW_LIGHTMAP) property = TileProperty.LIGHTING;
		const tile = new SearchmapPoint(point); // SearchmapPoint tile { p } (:1505)
		if (sample) GameControl.DebugPropVal = area.tileProps.queryTileProp(tile, property);
		else area.tileProps.setTileProp(tile, property, GameControl.DebugPropVal);
	}

	/** OnControllerButtonDown (GameControl.cpp:2524–2537). */
	onControllerButtonDown(ce) {
		switch (ce.button) {
			case ControllerButton.Y:
				return runGUIFunction("GUIINV", "ToggleInventoryWindow") != null; // :2528
			case ControllerButton.X:
				return runGUIFunction("GUIMA", "ToggleMapWindow") != null; // :2530
			case ControllerButton.BACK:
				this.services.setEventFlag?.(EventFlags.ACTION | EF_RESETTARGET); // :2533
				return true;
			default:
				// GameControl.cpp:2535 — everything else is the View's own handling (A/B/stick/dpad).
				return super.onControllerButtonDown(ce);
		}
	}

	/**
	 * OnGlobalMouseMove (GameControl.cpp:1695–1747): track the mouse and set the edge
	 * scroll vector when it is within EdgeScrollOffset of the frame's border.
	 */
	onGlobalMouseMove(e) {
		// GameControl.cpp:1698–1702 — "we are using the window->IsDisabled on purpose to avoid
		// bugs, we are disabling the window when we open one of the top windows; GC->IsDisabled
		// is for other uses". The port read the control's own flag behind a host seam.
		if (
			!this.window ||
			this.window.isDisabled() ||
			this.flags & ViewFlags.IgnoreEvents ||
			this.scrollKeysActive
		)
			return false;
		if ((e.buttonStates ?? 0) & GEM_MB.MIDDLE) {
			// if we are panning the map don't scroll from being at the edge
			this.vpVector = new Point(0, 0);
			return false;
		}
		const mask = new Region(this.frame.x, this.frame.y, this.frame.w, this.frame.h);
		mask.expandAllSides(-1 * this.edgeScrollOffset);
		// Upstream reads the Event's mouse position (GameControl.cpp:1713). The port
		// Event carries it as `pos` (EventMgr.js) while a host-built MouseEvent uses
		// x/y directly — reading only x/y pinned screenMousePos to (0,0) under the
		// HUD's event tap, so every hover/click resolved at the screen origin.
		const pos = e.pos ?? { x: e.x, y: e.y };
		this.screenMousePos = new Point(pos.x, pos.y);
		const mp = super.convertPointFromScreen(pos); // GameControl.cpp:1714 uses View's unscaled conversion
		let mousescrollspd = this.services.getMouseScrollSpeed?.() ?? 0;
		mousescrollspd = Math.trunc((mousescrollspd * this.getScalePercent()) / 100);
		if (mp.x < mask.x) this.vpVector.x = -mousescrollspd;
		else if (mp.x > mask.x + mask.w) this.vpVector.x = mousescrollspd;
		else this.vpVector.x = 0;
		if (mp.y < mask.y) this.vpVector.y = -mousescrollspd;
		else if (mp.y > mask.y + mask.h) this.vpVector.y = mousescrollspd;
		else this.vpVector.y = 0;
		if (this.vpVector.x || this.vpVector.y) {
			// cancel any scripted moves: the user is attempting to move the viewport
			this.services.setMoveViewPort?.(this.viewport.origin, 0, false);
		}
		return true;
	}

	/** OnKeyPress (GameControl.cpp:704–816). `key` = { keycode, character }. */
	onKeyPress(key, mod) {
		const game = this.services.game;
		const keycode = key.keycode;
		const hotKey = () => {
			// GameControl.cpp:719 — `game->SendHotKey(towupper(Key.character))`: the trigger
			// carries the uppercased *character code*, not a string (Game.cpp:529–536). The
			// port passed `String(character).toUpperCase()` ("97"), so every `HotKey(O:x)`
			// trigger compared a string against an unsigned int and was permanently false
			// (found-issues KEYS-FOCUS-1).
			const code = Number(key.character ?? 0) | 0;
			game?.sendHotKey?.(code >= 97 && code <= 122 ? code - 32 : code);
			return false; // View::OnKeyPress
		};
		if (mod) {
			// skip keymap.ini hotkeys with modifiers: pass them straight on
			if (!this.services.resolveKey?.(keycode, mod << 20)) return hotKey();
			return true;
		}
		let i;
		switch (keycode) {
			case GEM_KEY.UP:
			case GEM_KEY.DOWN:
			case GEM_KEY.LEFT:
			case GEM_KEY.RIGHT: {
				if (this.inDialog()) {
					// work around the fact that the MessageWindow is ignoring events (:731–736)
					const ta = getMessageTextArea();
					if (ta) {
						const delta = ta.lineHeight() * (keycode === GEM_KEY.UP ? 1 : -1);
						ta.scrollDelta(new Point(0, delta));
					} else {
						Log(LogLevel.WARNING, "GameControl", "KeyPress: no message text area to scroll");
					}
					break;
				}
				if (this.flags & ViewFlags.IgnoreEvents) break; // GameControl.cpp:738–740
				const arrowKey = 1 << (keycode - GEM_KEY.LEFT);
				// held keys repeat: don't reprocess (several may be held for diagonals)
				if (this.scrollKeysDown & arrowKey) break;
				this.scrollKeysDown |= arrowKey;
				this.scrollKeysActive |= arrowKey;
				// the new key overrides a held opposite one (LEFT|RIGHT, UP|DOWN share bit pairs)
				const oppositeKey = arrowKey & (SCROLL_LEFT | SCROLL_UP) ? arrowKey << 1 : arrowKey >> 1;
				this.scrollKeysActive &= ~oppositeKey;
				this.applyKeyScrolling();
				break;
			}
			case GEM_KEY.TAB:
			case GEM_KEY.ESCAPE:
				break; // handled in DispatchEvent
			case 0x30: // '0'
				game?.selectActor(null, false, 0 /* SELECT_NORMAL */);
				i = Math.trunc((game?.getPartySize?.(false) ?? 0) / 2) + 1;
				while (i--) this.selectActor(i, true);
				break;
			case 0x2d: // '-'
				game?.selectActor(null, true, 0 /* SELECT_NORMAL */);
				i = Math.trunc((game?.getPartySize?.(false) ?? 0) / 2) + 1;
				while (i--) this.selectActor(i, false);
				break;
			case 0x20: // soft pause
				this.services.togglePause?.();
				break;
			case 0x3d: // '='
				this.selectActor(-1);
				break;
			case 0x37: // '7': 1 & 2
			case 0x38: // '8': 3 & 4
			case 0x39: {
				// '9': 5 & 6 — 1..6 are the portrait hotkeys, not handled here
				game?.selectActor(null, false, 0 /* SELECT_NORMAL */);
				i = game?.getPartySize?.(false) ?? 0;
				const pc = 2 * (keycode - 0x36) - 1;
				if (pc >= i) {
					this.selectActor(i, true);
					break;
				}
				this.selectActor(pc, true);
				this.selectActor(pc + 1, true);
				break;
			}
			default:
				if (!this.services.resolveKey?.(keycode, 0)) return hotKey();
				break;
		}
		return true;
	}

	/** OnKeyRelease (GameControl.cpp:1160–1196). */
	onKeyRelease(key, mod) {
		// GameControl.cpp:1162–1164 — the modifier is tested *before* the key switch, so
		// CTRL+TAB belongs to the cheat machine. The port tested TAB first and returned, so
		// CTRL+TAB hid the overhead text it should have left alone (wave 19 W19-S5-07).
		if (mod & GEM_MOD.CTRL) return this.onCheatKeyRelease(key, mod);
		switch (key.keycode) {
			case GEM_KEY.TAB: {
				// GameControl.cpp:1168–1170 — `DisplayHeadHPNames(false, viewport)`. The port's
				// held-reveal mirror is cleared here too, on the plain release only.
				this.services.displayHeadHPNames?.(false, this.viewport);
				this.tabReveal = false;
				break;
			}
			case GEM_KEY.UP:
			case GEM_KEY.DOWN:
			case GEM_KEY.LEFT:
			case GEM_KEY.RIGHT: {
				const releasedKey = 1 << (key.keycode - GEM_KEY.LEFT);
				this.scrollKeysDown &= ~releasedKey;
				this.scrollKeysActive &= ~releasedKey;
				// if the opposite key is still held, switch to that direction
				const oppositeKey =
					releasedKey & (SCROLL_LEFT | SCROLL_UP) ? releasedKey << 1 : releasedKey >> 1;
				if (this.scrollKeysDown & oppositeKey) this.scrollKeysActive |= oppositeKey;
				this.applyKeyScrolling();
				break;
			}
			default:
				return false;
		}
		return true;
	}

	// Window's View dispatch supplies (point, event); direct callers supply (mouse, mod).
	#mouseArgs(point, eventOrMod) {
		if (eventOrMod && typeof eventOrMod === "object" && "pos" in eventOrMod) {
			const { pos, delta } = eventOrMod;
			return {
				me: {
					...eventOrMod,
					x: pos.x,
					y: pos.y,
					deltaX: eventOrMod.deltaX ?? delta?.x ?? 0,
					deltaY: eventOrMod.deltaY ?? delta?.y ?? 0,
				},
				mod: eventOrMod.mod ?? 0,
			};
		}
		return { me: point, mod: eventOrMod ?? 0 };
	}

	/**
	 * OnMouseDown (GameControl.cpp:2197–2223). `me` = { x, y, button, buttonStates,
	 * repeats, deltaX, deltaY } in the control's logical pixels (EventMgr.h MouseEvent).
	 */
	onMouseDown(point, eventOrMod) {
		const { me, mod } = this.#mouseArgs(point, eventOrMod);
		if (mod & GEM_MOD.CTRL) return true; // debug paint mode (GameControl.cpp:2199 — the event's own Mod)
		// Port deviation (rule 25; HOVER-TAP-1): a window hears the motion that enters a view as
		// MouseEnter only (Window.cpp:370–373), so upstream looks under the pointer from the second
		// motion on. A finger's tap has none: it did nothing on a creature, and on the ground it
		// went to the creature seen last. Look where the press lands, also when the pointer has not moved: the view
		// scrolls under it, and people walk (HOVER-STILL-1).
		this.onMouseOver(me);
		// The release acts by the cursor, which upstream picks when it draws (GameControl.cpp:417).
		// A motion, press and release within one frame acted by the cursor of the place before.
		this.updateCursor();
		const p = this.convertPointFromScreen(new Point(me.x, me.y));
		this.gameClickPoint = new Point(p.x + this.viewport.x, p.y + this.viewport.y);
		switch (me.button) {
			case GEM_MB.MENU: // right click
				if (this.services.hasFeature?.(GFFlags.HAS_FLOAT_MENU) && !mod) {
					// GameControl.cpp:2209 — RunFunction("GUICommon","OpenFloatMenuWindow", p,
					// false): `false` is report_error (ScriptEngine.h:207–213), so the point is
					// the only Python argument. The port's facade is the stand-in for the
					// global `GemRB` module inside the function body, so it rides after it.
					const facade = this.services.guiScriptFacade?.();
					runGUIFunction("GUICommon", "OpenFloatMenuWindow", facade ? [p, facade] : [p]); // :2176
				} else {
					this.tryDefaultTalk();
				}
				break;
			case GEM_MB.ACTION:
				// PST uses alt + left click for formation rotation (true in all games)
				// EventMgr::ModState(GEM_MOD_ALT) — live state (GameControl.cpp:2217)
				if (me.repeats !== 2 && modState(GEM_MOD.ALT))
					this.initFormation(this.gameClickPoint, true);
				break;
		}
		return true;
	}

	/** OnMouseDrag (GameControl.cpp:1530–1572). */
	onMouseDrag(point, event) {
		const { me } = this.#mouseArgs(point, event);
		// EventMgr::ModState (GameControl.cpp:1532) — live, not the event's mod
		if (modState(GEM_MOD.CTRL)) {
			const p = this.convertPointFromScreen(new Point(me.x, me.y));
			this.debugPaint(new Point(p.x + this.viewport.x, p.y + this.viewport.y), false);
			return true;
		}
		// at closer zoom, mouse and move speed may not be colinear due to hitting almost 0
		const furtherAwayFromZero = (a) => {
			const b = Math.trunc((a * this.getScalePercent()) / 100);
			return Math.abs(a) > Math.abs(b) ? a : b;
		};
		const states = me.buttonStates ?? 0;
		if (states & GEM_MB.MIDDLE) {
			this.scroll(
				new Point(furtherAwayFromZero(me.deltaX ?? 0), furtherAwayFromZero(me.deltaY ?? 0)),
			);
			return true;
		}
		if (states & GEM_MB.MENU) {
			this.initFormation(this.gameClickPoint, true);
			return true;
		}
		if (this.targetMode !== TargetMode.None) return true; // nothing here applies
		if (this.overMe) return true;
		if (states & GEM_MB.ACTION && !this.isFormationRotation) {
			this.isSelectionRect = true;
			this.cursorIndex = IE_CURSOR.IE_CURSOR_PRESSED;
		}
		return true;
	}

	/**
	 * `PulsateBorder` — the lambda inside OnMouseOver (GameControl.cpp:1315–1326): resolve
	 * the party member's portrait button and hand it to pulsatePortraitBorder. The C++ lambda
	 * captures `lastActor` by reference, so the second call sees the *new* actor: callers pass
	 * it explicitly.
	 *
	 * The window is `GetWindow(0, "PORTWIN")` (GUIScriptInterface.cpp:39–43) and the control is
	 * `GetControl<Button>(InParty - 1, win)` — the scripting-id lookup, not the control index
	 * (GUIScriptInterface.cpp:38–42). `win` is a parameter defaulting to that lookup so the
	 * headless test can pin the lookup order without a GUI registry (rule 8).
	 */
	pulsateBorder(actor, enable, win = getWindow(0, "PORTWIN")) {
		if (!actor || !actor.InParty || !win) return;
		pulsatePortraitBorder(actor, enable, getControl(actor.InParty - 1, win));
	}

	/**
	 * OnMouseOver (GameControl.cpp:1305–1354): the actor under the mouse becomes the last
	 * actor (hover circle); party members can be targeted even when invisible.
	 */
	onMouseOver(me) {
		const area = this.currentArea();
		if (!area) return false;
		// Port deviation (owner directive, rule 25; HOVER-LAG-1): the window manager hears a motion
		// before OnGlobalMouseMove stores it (WindowManager.cpp:47, GameControl.cpp:115–116), so
		// upstream looks under the position of the motion before. SDL sends hundreds of small steps
		// a second; a host that sends one per frame left the pointer on a creature without seeing it.
		const pos = me?.pos ?? me;
		if (pos?.x !== undefined) {
			this.screenMousePos = new Point(pos.x, pos.y);
		}
		let lastActor = area.getActorByGlobalID(this.lastActorID);
		if (lastActor) {
			lastActor.setOver(false);
			this.pulsateBorder(lastActor, false);
		}
		const gameMousePos = this.gameMousePos();
		lastActor = area.getActorAt(gameMousePos, GA.NO_DEAD | GA.NO_UNSCHEDULED);
		if (lastActor && lastActor.Modified[IE.IE_EA] >= IE.EA_CONTROLLED) {
			if (!lastActor.validTarget(this.targetTypes) || !area.isVisible(gameMousePos))
				lastActor = null;
		}
		if (this.targetTypes & GA.NO_SELF && lastActor === this.services.game?.selected?.[0]) {
			lastActor = null;
		}
		if (lastActor?.getStat(IE.IE_NOCIRCLE)) lastActor = null;
		this.setLastActor(lastActor);
		this.pulsateBorder(lastActor, true);
		return true;
	}

	/**
	 * The click of a script (ClickLButtonObject and its family) on a place of the map. Port deviation (SCRIPTCLICK-1):
	 * ClickCore hands the place on the map over as one on the screen (GSUtils.cpp:285–287), so the click landed elsewhere.
	 * The tutorial of Baldur's Gate selects who speaks with it. Afterwards the real pointer counts again.
	 */
	clickMap({ Pos, Button, repeats }) {
		const scale = this.getScalePercent();
		const at = new Point(Pos.x - this.viewport.origin.x, Pos.y - this.viewport.origin.y);
		const { x, y } =
			scale === 100
				? this.convertPointToScreen(at)
				: new Point(Math.ceil((at.x * 100) / scale), Math.ceil((at.y * 100) / scale));
		const pointer = this.screenMousePos;
		const me = { x, y, button: Button, buttonStates: 0, repeats, deltaX: 0, deltaY: 0 };
		this.onMouseDown(me, 0);
		this.onMouseUp(me, 0);
		this.onMouseOver(pointer);
	}

	/** OnMouseUp (GameControl.cpp:2266–2383). */
	onMouseUp(point, eventOrMod) {
		const { me, mod } = this.#mouseArgs(point, eventOrMod);
		if (mod & GEM_MOD.CTRL) {
			const p = this.convertPointFromScreen(new Point(me.x, me.y));
			this.debugPaint(
				new Point(p.x + this.viewport.x, p.y + this.viewport.y),
				me.button === GEM_MB.MENU,
			);
			return true;
		}
		// "heh, i found no better place"
		this.services.closeCurrentContainer?.();
		const floatMenu = (this.services.hasFeature ?? coreHasFeature)(GFFlags.HAS_FLOAT_MENU);
		const conv = this.convertPointFromScreen(new Point(me.x, me.y));
		let p = new Point(conv.x + this.viewport.x, conv.y + this.viewport.y);
		const isDoubleClick = me.repeats === 2;
		let tryToRun = isDoubleClick;
		if (floatMenu) tryToRun = tryToRun || Boolean(mod & GEM_MOD.SHIFT);

		if (me.button === GEM_MB.MENU) {
			// right click
			const actionLevel = this.services.getDictionary?.("ActionLevel", 0) ?? 0;
			if (this.targetMode !== TargetMode.None || actionLevel) {
				if (!floatMenu) this.setTargetMode(TargetMode.None);
				this.services.resetActionBar?.(); // update the action bar
				this.clearMouseState();
				return true;
			}
			p = new Point(this.gameClickPoint.x, this.gameClickPoint.y);
		} else if (me.button === GEM_MB.MIDDLE) {
			// do nothing, so middle button panning doesn't trigger a move,
			// except reset the zoom if there was no panning
			if (me.x === this.screenMousePos.x && me.y === this.screenMousePos.y) {
				this.setScalePercent(100, true);
			}
			return true;
		} else {
			// any other button behaves as left click
			if (isDoubleClick) this.moveViewportTo(p, true);
			// handle actions
			const chosenMode = this.targetMode;
			if (this.targetMode === TargetMode.None && this.lastActorID) {
				switch (this.lastCursor & ~IE_CURSOR.IE_CURSOR_GRAY) {
					case IE_CURSOR.IE_CURSOR_TALK:
						this.setTargetMode(TargetMode.Talk);
						break;
					case IE_CURSOR.IE_CURSOR_ATTACK:
						this.setTargetMode(TargetMode.Attack);
						break;
					case IE_CURSOR.IE_CURSOR_CAST:
						this.setTargetMode(TargetMode.Cast);
						break;
					case IE_CURSOR.IE_CURSOR_DEFEND:
						this.setTargetMode(TargetMode.Defend);
						break;
					case IE_CURSOR.IE_CURSOR_PICK:
						this.setTargetMode(TargetMode.Pick);
						break;
					default:
						break;
				}
			}
			if (this.targetMode === TargetMode.None && (this.isSelectionRect || this.lastActorID)) {
				this.makeSelection(Boolean(mod & GEM_MOD.SHIFT));
				this.clearMouseState();
				return true;
			}
			if (this.lastCursor === IE_CURSOR.IE_CURSOR_BLOCKED) {
				// don't allow travel if the destination is actually blocked
				return false;
			}
			let alreadyActed = false;
			const over = this.overMe;
			if (
				over &&
				(over.Type === 4 /* ST_DOOR */ ||
					over.Type === 5 /* ST_CONTAINER */ ||
					(over.Type === 3 /* ST_TRAVEL */ && this.targetMode === TargetMode.None))
			) {
				// move to the object before trying to interact with it
				const mainActor = this.getMainSelectedActor();
				if (mainActor && over.Type !== 3) {
					// let one actor handle doors, loot and containers
					this.createMovement(mainActor, p, false, tryToRun);
				} else if (this.services.hasFeature?.(GFFlags.TEAM_MOVEMENT) && over.Type === 3) {
					this.performSelectedAction(p);
					alreadyActed = true;
					this.commandSelectedMovement(p, over.Type !== 3, false, tryToRun);
				} else {
					this.commandSelectedMovement(p, over.Type !== 3, false, tryToRun);
				}
			}
			if (this.targetMode !== TargetMode.None || (over && over.Type !== 0) /* ST_ACTOR */) {
				if (!alreadyActed) this.performSelectedAction(p);
				// Port deviation (rule 25; STICKY-MODE-1): GameControl.cpp:2312–2331 arms the mode from
				// the last hover. When that creature walked on before the click nobody is hit and
				// upstream stays in talk or attack mode, which the player never asked for.
				if (chosenMode === TargetMode.None && this.targetMode !== chosenMode) {
					this.resetTargetMode();
				}
				this.clearMouseState();
				return true;
			}
			// left-click movement also orients the formation in the direction of movement
			this.initFormation(p, false);
		}
		// handle movement/travel, but not if we just opened the float window
		// or if it doesn't make sense due to the location
		const saneCursor =
			this.lastCursor !== IE_CURSOR.IE_CURSOR_BLOCKED &&
			this.lastCursor !== IE_CURSOR.IE_CURSOR_NORMAL &&
			this.lastCursor !== IE_CURSOR.IE_CURSOR_TALK;
		if ((!floatMenu || me.button !== GEM_MB.MENU) && saneCursor) {
			// pst has different mod keys
			const modKey = floatMenu ? GEM_MOD.CTRL : GEM_MOD.SHIFT;
			this.commandSelectedMovement(
				p,
				this.lastCursor !== IE_CURSOR.IE_CURSOR_TRAVEL,
				Boolean(mod & modKey),
				tryToRun,
			);
		}
		this.clearMouseState();
		return true;
	}

	/** OnMouseWheelScroll (GameControl.cpp:2487–2507): zoom, or pan under Zoom Lock. */
	onMouseWheelScroll(delta) {
		if ((this.services.getDictionary?.("Zoom Lock", 0) ?? 0) === 1) {
			// touchpad two finger scrolling: redirect to panning like a middle-click drag
			this.scroll(new Point(delta.x, -delta.y));
			return true;
		}
		// Port deviation (owner directive 2026-12-30, WHEELZOOM-1): restrict the wheel
		// to 100–200% magnification, i.e. 100–50% of the world visible at normal zoom.
		if (delta.y) {
			const scale = this.getScalePercent();
			const next = Math.max(50, Math.min(100, scale - Math.sign(delta.y) * 5));
			if (next !== scale) this.setScalePercent(next, true);
		}
		return true;
	}

	/** OnTouchDown (GameControl.cpp:1574–1598) — two fingers flag the container/door
	 * debug highlights; one finger acts as left mouse down via View::OnTouchDown,
	 * then records the screen pos and shows the touched actor's HP ratio. */
	onTouchDown(te, mod) {
		if (numFingersDown() === 2) {
			// container highlights (:1576–1579)
			GameControl.DebugFlags |= DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS;
		}
		// TODO upstream (:1587): check pressure to distinguish tooltip vs HP modes
		if (te.numFingers === 1) {
			this.hoverAtTouch(te);
			this.touchDownPos = new Point(te.pos.x, te.pos.y);
		}
		if (super.onTouchDown(te, mod)) {
			if (te.numFingers === 1) {
				// if an actor is being touched show HP (:1592–1595)
				const actor = this.getLastActor();
				if (actor) actor.displayHeadHPRatio?.();
			}
			return true;
		}
		return false;
	}

	/** OnTouchUp (GameControl.cpp:1600–1619) — clears the debug highlights unless ALT
	 * is held, then the View default (one finger = left mouse up). */
	onTouchUp(te, mod) {
		if (!modState(GEM_MOD.ALT)) {
			GameControl.DebugFlags &= ~(DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS);
		}
		if (te.numFingers === 1) this.hoverAtTouch(te);
		return super.onTouchUp(te, mod);
	}
	/** HoverAtTouch (GameControl.cpp:1614–1619) */
	hoverAtTouch(te) {
		this.screenMousePos = new Point(te.pos.x, te.pos.y);
		this.onMouseOver(mouseEventFromTouch(te, false));
		this.updateCursor();
	}

	/** OnTouchGesture (GameControl.cpp:1621–1680) — 1 finger: selection rect (unless
	 * targeting); 2 fingers: rotate formation on pinch-turn, else pan the viewport;
	 * 3 fingers: swipe up/down drives the soft keyboard + console window. */
	onTouchGesture(gesture) {
		if (gesture.numFingers === 1) {
			if (this.targetMode !== TargetMode.None) {
				// we are in a target mode; nothing here applies (:1624–1633)
				return true;
			}
			// GameControl.cpp:1630–1634 — ignore finger wobble before a drag.
			if (
				!this.isSelectionRect &&
				Math.abs(gesture.pos.x - this.touchDownPos.x) <= MOUSE_DRAG_RADIUS &&
				Math.abs(gesture.pos.y - this.touchDownPos.y) <= MOUSE_DRAG_RADIUS
			)
				return true;
			this.screenMousePos = new Point(gesture.pos.x, gesture.pos.y); // gesture.Pos()
			this.isSelectionRect = true;
		} else if (gesture.numFingers === 2) {
			if (gesture.dTheta < -0.2 || gesture.dTheta > 0.2) {
				// TODO upstream (:1638): actually figure out a good number
				if (!modState(GEM_MOD.ALT)) {
					GameControl.DebugFlags &= ~(DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS);
				}
				this.isSelectionRect = false;
				const selected = this.services.game?.selected ?? [];
				if (selected.length <= 1) {
					this.isFormationRotation = false;
				} else {
					const f1 = gesture.fingers[1] ?? {};
					this.screenMousePos = new Point(f1.x ?? f1.pos?.x ?? 0, f1.y ?? f1.pos?.y ?? 0);
					this.initFormation(this.screenMousePos, true);
				}
			} else {
				// scroll viewport (:1651–1652): viewport.origin - gesture.Delta()
				this.moveViewportTo(
					new Point(
						this.viewport.x - (gesture.deltaX ?? 0),
						this.viewport.y - (gesture.deltaY ?? 0),
					),
					false,
				);
			}
		} else if (gesture.numFingers === 3) {
			// keyboard/console (:1654–1679)
			let swipe = 0; // SWIPE::NONE
			if (gesture.deltaY < -MOUSE_DRAG_RADIUS)
				swipe = 1; // UP
			else if (gesture.deltaY > MOUSE_DRAG_RADIUS) swipe = -1; // DOWN
			const consoleWin = getWindow(0, "WIN_CON");
			if (!consoleWin) {
				// upstream asserts here; rule-12 port addition: log instead
				Log(LogLevel.ERROR, "GameControl", "OnTouchGesture: console window WIN_CON not found");
				return true;
			}
			if (swipe === -1) {
				// swipe down hides both keyboard and console (:1668–1671)
				consoleWin.close?.();
				this.services.video?.stopTextInput?.();
				consoleWin.close?.();
			} else if (swipe === 1) {
				// swipe up shows the keyboard; if already showing, focus the console
				if (this.services.video?.inTextInput?.()) consoleWin.focus?.();
				this.services.video?.startTextInput?.();
			}
		}
		return true;
	}

	/** The current area's TileMap, for the outline passes. */
	#tileMap() {
		return this.services.getCurrentArea?.()?.tileMap ?? null;
	}

	/** displaymsg->GetColor (DisplayMessage.cpp:257–260), via the injected DisplayMessage. */
	#guiColor(c, fallback) {
		return this.services.displaymsg?.getColor?.(c) ?? fallback;
	}

	/** OutlineInfoPoints (GameControl.cpp:466–484): visible traps are outlined, in the
	 * targetable colour when hovered in a target mode. */
	outlineInfoPoints() {
		for (const ip of this.#tileMap()?.getInfoPoints?.() ?? []) {
			ip.Highlight = false;
			ip.lineOnly = false;
			if (ip.visibleTrap?.(0)) {
				ip.outlineColor =
					this.overMe === ip && this.targetMode !== TargetMode.None
						? this.#guiColor(GUIColors.HOVERTARGETABLE, ip.outlineColor)
						: this.#guiColor(GUIColors.TRAPCOLOR, ip.outlineColor);
				ip.Highlight = true;
			} else if (
				this.overMe === ip &&
				this.targetMode === TargetMode.None &&
				(ip.Type === 2 /* ST_TRIGGER */ || ip.Type === 3) /* ST_TRAVEL */ &&
				(ip.answersClick?.() ?? true)
			) {
				// Owner-requested host affordance: ordinary clickable regions also get
				// a hover outline; GemRB outlines detected traps here (GameControl.cpp:466–484).
				// What only tells something can be as large as a room: a line around it, no color on it (REGIONLINE-1).
				ip.Highlight = true;
				ip.lineOnly = ip.Type === 2;
				ip.outlineColor = this.#guiColor(GUIColors.HOVERDOOR, ip.outlineColor);
			}
		}
	}

	/** OutlineDoors (GameControl.cpp:487–528): found secret doors, visible traps (they take
	 * precedence), and the hovered door. */
	outlineDoors() {
		for (const door of this.#tileMap()?.getDoors?.() ?? []) {
			door.Highlight = false;
			if (door.Flags & DOOR_HIDDEN) continue;
			if (door.Flags & DOOR_SECRET) {
				if (!(door.Flags & DOOR_FOUND)) continue;
				door.Highlight = true;
				door.outlineColor = this.#guiColor(GUIColors.HIDDENDOOR, door.outlineColor);
			}
			// traps always take precedence
			if (door.visibleTrap?.(0)) {
				door.Highlight = true;
				door.outlineColor = this.#guiColor(GUIColors.TRAPCOLOR, door.outlineColor);
				continue;
			}
			if (this.overMe !== door) continue;
			door.Highlight = true;
			if (this.targetMode !== TargetMode.None) {
				if (door.visible?.() && door.isLocked?.()) {
					// only highlight targetable doors
					door.outlineColor = this.#guiColor(GUIColors.HOVERTARGETABLE, door.outlineColor);
				}
			} else if (!(door.Flags & DOOR_SECRET)) {
				// mouse over, not in target mode, no secret door
				door.outlineColor = this.#guiColor(GUIColors.HOVERDOOR, door.outlineColor);
			}
		}
	}

	/** OutlineContainers (GameControl.cpp:530–553): the hovered container, and visible
	 * traps (they take precedence). */
	outlineContainers() {
		for (const container of this.#tileMap()?.getContainers?.() ?? []) {
			if (container.Flags & CONT_DISABLED) continue;
			if (this.overMe === container) {
				container.Highlight = true;
				if (this.targetMode === TargetMode.None) {
					container.outlineColor = this.#guiColor(GUIColors.HOVERCONTAINER, container.outlineColor);
				} else if (container.isLocked?.()) {
					container.outlineColor = this.#guiColor(
						GUIColors.HOVERTARGETABLE,
						container.outlineColor,
					);
				}
			}
			// traps always take precedence
			if (container.visibleTrap?.(0)) {
				container.Highlight = true;
				container.outlineColor = this.#guiColor(GUIColors.TRAPCOLOR, container.outlineColor);
			}
		}
	}

	/** PerformActionOn (GameControl.cpp:2585–2681) — verified, unit-tested (r1860-gamecontrol-prose.test.js). */
	performActionOn(actor) {
		const game = this.services.game;
		// determining the type of the clicked actor
		let type = actor.getStat(IE.IE_EA);
		if (type >= 200 /* EA_EVILCUTOFF */ || type === IE.EA_GOODBUTRED) {
			type = 15; // ACT_ATTACK, hostile
		} else if (type > IE.EA_CHARMED) {
			type = 7; // ACT_TALK, neutral
		} else {
			type = 100; // ACT_NONE, party
		}
		if (this.targetMode === TargetMode.Attack) type = 15;
		else if (this.targetMode === TargetMode.Talk) type = 7;
		else if (this.targetMode === TargetMode.Cast) type = 2;
		else if (this.targetMode === TargetMode.Defend) type = 14;
		else if (this.targetMode === TargetMode.Pick) type = 1;
		// GameControl.cpp:2614 — the only gate; ValidTarget is called with a null
		// checker, so GA_NO_SELF never rejects here (the self-filter lives in the
		// cursor law at GameControl.cpp:1341–1343, not in this dispatch)
		if (type !== 100 /* ACT_NONE */ && !actor.validTarget?.(this.targetTypes)) return;
		// don't zero this for spell/item (multiple targets; target mode important)
		if (this.targetMode !== TargetMode.Cast || !this.spellCount) this.resetTargetMode();
		let source = null;
		switch (type) {
			case 100: // ACT_NONE
				if (!actor.validTarget?.(GA.SELECT)) return;
				if (actor.InParty) this.selectActor(actor.InParty);
				else if (actor.getStat(IE.IE_EA) <= IE.EA_CHARMED) {
					// select charmed/summoned creatures (EA_CHARMED is the max known)
					game?.selectActor(actor, true, 1 /* SELECT_REPLACE */);
				}
				break;
			case 7: // ACT_TALK — first selected talks
				if (!actor.validTarget?.(GA.TALK)) return;
				if (game?.selected?.length) {
					source = this.getTalkInitiator();
					if (source) this.tryToTalk(source, actor);
				}
				break;
			case 15: // ACT_ATTACK — all of them attack the red-circled actor
				for (const selectee of game?.selected ?? []) this.tryToAttack(selectee, actor);
				break;
			case 2: // ACT_CAST — cast on target or use item on target
				source =
					game?.selected?.length === 1
						? this.services.getFirstSelectedActor?.()
						: game?.getSelectedPCSingle?.(true);
				if (source) this.tryToCast(source, actor);
				break;
			case 14: // ACT_DEFEND
				for (const selectee of game?.selected ?? []) this.tryToDefend(selectee, actor);
				break;
			case 1: // ACT_THIEVING
				source =
					game?.selected?.length === 1
						? this.services.getFirstSelectedActor?.()
						: game?.getSelectedPCSingle?.(true);
				if (source) this.tryToPick(source, actor);
				break;
		}
	}

	/** PerformSelectedAction (GameControl.cpp:2385–2433) — verified, unit-tested (r1755-wave14-b6b.test.js). The click lookup
	 * passes GetActor's own arguments only; the hover path's self-filter (:1334–1336) stays on
	 * the hover path (wave-14 S5-09). */
	performSelectedAction(p) {
		const game = this.services.game;
		const area = game?.getCurrentArea?.();
		// Map::GetActor(const Point&, int flags, const Movable* checker = nullptr)
		// (Map.cpp:1904) — upstream passes no checker here (GameControl.cpp:2388), so a click on
		// the main selected actor is a valid target. The port used to pass that actor to keep the
		// hover self-filter (GameControl.cpp:1341–1343) on the click path as well; that is an
		// invented behaviour (rule 11), removed in wave-14 S5-09 and recorded in decisions.md.
		const targetActor = area?.getActorAt?.(p, this.targetTypes & ~GA.NO_HIDDEN);
		if (targetActor && targetActor.getStat(IE.IE_NOCIRCLE) === 0) {
			this.performActionOn(targetActor);
			return;
		}
		const selectedActor = this.getMainSelectedActor();
		if (!selectedActor) return;
		// add a check if you don't want some random monster handle doors and such
		if (
			this.targetMode === TargetMode.Cast &&
			// GameControl.cpp:2401 — `gamedata->GetSpecialSpell(spellName) & SpecialSpell::AreaTarget`.
			// AreaTarget is 32 (GameData.h:59), not 1: the literal 1 is SpecialSpell::Identify, so
			// knock-class spells took the ground-cast limb and Identify-flagged ones did not
			// (wave 19 W19-S5-01).
			(this.services.getSpecialSpell?.(this.spellName) & SpecialSpell.AreaTarget) === 0
		) {
			// the player is using an item or spell on the ground
			this.targetTypes |= GA.POINT;
			this.tryToCast(selectedActor, p);
		} else if (!this.overMe) {
			return;
		} else if (this.overMe.Type === 4 /* ST_DOOR */) {
			this.handleDoor(this.overMe, selectedActor);
		} else if (this.overMe.Type === 5 /* ST_CONTAINER */) {
			this.handleContainer(this.overMe, selectedActor);
		} else if (this.overMe.Type === 3 /* ST_TRAVEL */ && this.targetMode === TargetMode.None) {
			const exitID = this.overMe.getGlobalID();
			if (this.services.hasFeature?.(GFFlags.TEAM_MOVEMENT)) {
				// pst forces everyone to travel (eg. ar0201 outside_portal)
				let i = game.getPartySize(false);
				while (i--) game.getPC(i, false)?.useExit?.(exitID);
			} else {
				let i = game.selected.length;
				while (i--) {
					if (isHere(this.services.game, game.selected[i])) game.selected[i].useExit?.(exitID);
				}
			}
			if (this.handleActiveRegion(this.overMe, selectedActor, p)) {
				this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
			}
		} else if (
			this.overMe.Type === 3 /* ST_TRAVEL */ ||
			this.overMe.Type === 1 /* ST_PROXIMITY */ ||
			this.overMe.Type === 2 /* ST_TRIGGER */
		) {
			if (this.handleActiveRegion(this.overMe, selectedActor, p)) {
				this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
			}
		}
	}

	/** ResetTargetMode (GameControl.cpp:2694–2698) — verified, unit-tested (gui-cursor.test.js). */
	resetTargetMode() {
		this.targetTypes = GA.NO_DEAD | GA.NO_HIDDEN | GA.NO_UNSCHEDULED;
		this.setTargetMode(TargetMode.None);
	}

	/** ScaleViewport (GameControl.cpp:2509–2522): Region::Unscale / Scale keep the centre.
	 * — verified, unit-tested (r1857-gamecontrol-unmentioned.test.js). */
	scaleViewport(lastScale) {
		// reset to 100% first
		if (lastScale !== 100) this.viewport.unscale(lastScale);
		const scale = this.getScalePercent();
		if (scale === 100) return;
		this.viewport.scale(scale);
	}

	/** Scroll (GameControl.cpp:2558–2561). */
	scroll(amt) {
		this.moveViewportTo(
			new Point(this.viewport.origin.x + amt.x, this.viewport.origin.y + amt.y),
			false,
		);
	}

	/** SelectActor (GameControl.cpp:828–845) — verified, unit-tested (gamecontrol-selection.test.js). */
	selectActor(whom, type) {
		// upstream takes int type; C++ callers pass bool, which converts to 1/0 (GameControl.cpp:832/:829)
		const t = type === true ? 1 : type === false ? 0 : type;
		const game = this.services.game;
		if (whom === -1) {
			game?.selectActor(null, true, 0 /* SELECT_NORMAL */);
			return;
		}
		const actor = game?.findPC?.(whom);
		if (!actor) return;
		if (t === 0) {
			game.selectActor(actor, false, 0 /* SELECT_NORMAL */);
			return;
		}
		if (t === 1) {
			game.selectActor(actor, true, 0 /* SELECT_NORMAL */);
			return;
		}
		const wasSelected = actor.isSelected?.();
		if (game.selectActor(actor, true, 1 /* SELECT_REPLACE */)) {
			if (wasSelected || this.screenFlags & (1 << ScreenFlags.AlwaysCenter)) {
				this.screenFlags |= 1 << ScreenFlags.CenterOnActor;
			}
		}
	}

	/** SelectionRect (GameControl.cpp:2705–2712) — verified, unit-tested (gamecontrol-selection.test.js). */
	selectionRect() {
		const pos = this.gameMousePos();
		if (this.isSelectionRect) {
			return Region.regionFromPoints(pos, this.gameClickPoint);
		}
		return new Region(pos.x, pos.y, 1, 1);
	}

	/** SetupCasting (GameControl.cpp:2898–2907) — verified, unit-tested (gamecontrol-casting.test.js). */
	setupCasting(spellname, type, level, idx, targettype, cnt) {
		this.spellName = spellname;
		this.spellOrItem = type;
		this.spellSlot = level;
		this.spellIndex = idx;
		this.setTargetMode(TargetMode.Cast);
		this.targetTypes = targettype;
		this.spellCount = cnt;
	}

	/** SetupItemUse (GameControl.cpp:2879–2889) — verified, unit-tested (gamecontrol-casting.test.js). */
	setupItemUse(slot, header, targettype, cnt) {
		this.spellName = "";
		this.spellOrItem = -1;
		this.spellSlot = slot;
		this.spellIndex = header;
		// item use also uses the casting icon (might be changed in some custom game)
		this.setTargetMode(TargetMode.Cast);
		this.targetTypes = targettype;
		this.spellCount = cnt;
	}

	/** ShouldRun (GameControl.cpp:296–299) — verified, unit-tested (gamecontrol-movement.test.js). */
	shouldRun(actor) {
		return this.canRun(actor) && this.AlwaysRun;
	}

	/** ShouldTriggerWorldMap (GameControl.cpp:2241–2265) — verified, unit-tested (gamecontrol-handle.test.js). */
	shouldTriggerWorldMap(pc) {
		if (!this.services.hasFeature?.(GFFlags.TEAM_MOVEMENT)) return false;
		const keyAreaVisited = this.services.checkVariable?.(pc, "AR0500_Visited", "GLOBAL") === 1;
		if (!keyAreaVisited) return false;
		let teamMoved =
			pc.getInternalFlag?.() & 0x1000 /* IF_USEEXIT */ &&
			this.overMe &&
			this.overMe.Type === 3; /* ST_TRAVEL */
		if (!teamMoved) return false;
		teamMoved = false;
		// list of allowed area/exit combinations in pst that trigger worldmap travel
		const pstWMapExits = {
			ar0100: ["to0300", "to0200", "to0101"],
			ar0101: ["to0100"],
			ar0200: ["to0100", "to0301", "to0400"],
			ar0300: ["to0100", "to0301", "to0400"],
			ar0301: ["to0200", "to0300"],
			ar0400: ["to0200", "to0300"],
			ar0500: ["to0405", "to0600"],
			ar0600: ["to0500"],
		};
		const wmapExits = pstWMapExits[pc.getCurrentArea()?.getScriptRef?.()];
		if (wmapExits) {
			for (const exit of wmapExits) {
				if (variableEquals(exit, this.overMe.getScriptName())) {
					teamMoved = true;
					break;
				}
			}
		}
		return teamMoved;
	}

	/** TooltipText (GameControl.cpp) — verified, unit-tested (r1860-gamecontrol-prose.test.js). */
	tooltipText() {
		const area = this.currentArea();
		if (!area) return super.tooltipText(); // View::TooltipText (GameControl.cpp:1200)
		const gameMousePos = this.gameMousePos();
		if (!area.isVisible?.(gameMousePos)) return super.tooltipText();
		const actor = area.getActorAt?.(gameMousePos, GA.NO_DEAD | GA.NO_UNSCHEDULED);
		if (
			!actor ||
			actor.getStat(IE.IE_MC_FLAGS) & IE.MC_NO_TOOLTIPS ||
			(!actor.InParty && actor.isInvisibleTo?.(null))
		) {
			return super.tooltipText(); // GameControl.cpp:1210
		}
		// pst ignores TalkCount
		let tip = this.services.hasFeature?.(GFFlags.PST_STATE_FLAGS)
			? actor.getName?.()
			: actor.getDefaultName?.();
		const hp = actor.getStat(IE.IE_HITPOINTS) | 0; // GameControl.cpp:1221 — `int hp`
		const maxhp = actor.getStat(IE.IE_MAXHITPOINTS);
		if (actor.InParty) {
			tip += this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT) ? ": " : "\n";
			tip += actor.hasVisibleHP?.() ? `${hp}/${maxhp}` : "?";
		} else {
			// a guess at a neutral check (GameControl.cpp:1236–1257)
			const enemy = actor.getStat(IE.IE_EA) !== IE.EA_NEUTRAL;
			// test for an injured string being present for this game
			const displaymsg = this.services.displaymsg;
			if (enemy && displaymsg?.hasStringReference(HCStrings.Uninjured)) {
				// non-neutral, not in party: display injured string; the boundaries are a guess
				let strIdx = HCStrings.Injured4;
				if (hp === maxhp) strIdx = HCStrings.Uninjured;
				else if (hp > Math.trunc((maxhp * 3) / 4)) strIdx = HCStrings.Injured1;
				else if (hp > Math.trunc(maxhp / 2)) strIdx = HCStrings.Injured2;
				else if (hp > Math.trunc(maxhp / 3)) strIdx = HCStrings.Injured3;
				const strref = displaymsg.getStringReference(strIdx);
				// Port addition (TIPBREAK-1): "Barely injured" of IWD2 ends with an empty line
				tip += `\n${(interfaceGetString(strref, 0) ?? "").trimEnd()}`;
			}
		}
		return tip ?? "";
	}

	/** TryDefaultTalk (GameControl.cpp:2188–2194) — verified, unit-tested (gamecontrol-handle.test.js). */
	tryDefaultTalk() {
		const targetActor = this.getLastActor();
		if (targetActor) targetActor.playSelectionSound?.(true);
	}

	/** TryToAttack (GameControl.cpp:1836–1840) — verified, unit-tested (gamecontrol-actions.test.js). */
	tryToAttack(source, tgt) {
		if (source.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return;
		source.commandActor?.(this.services.generateActionDirect?.("NIDSpecial3()", tgt));
	}

	/** TryToCast (GameControl.cpp:1886–2009): the point and the actor overloads. */
	tryToCast(source, tgt) {
		if (typeof tgt?.getStat === "function") {
			this.#tryToCastActor(source, tgt);
			return;
		}
		if (!(this.targetTypes & GA.POINT)) return; // not allowed to target point
		if (!this.spellCount) {
			this.resetTargetMode();
			return; // not casting or using an own item
		}
		source.stop?.();
		this.spellCount--;
		let tmp;
		if (this.spellOrItem >= 0) {
			tmp = this.spellIndex < 0 ? 'SpellPointNoDec("",[0.0])' : 'SpellPoint("",[0.0])';
		} else {
			tmp = 'UseItemPoint("",[0,0],0)'; // using item on target
		}
		const action = this.services.generateAction?.(tmp);
		if (!action) {
			// Port addition (rule 12): a failed action compile must not pass silently
			Log(LogLevel.ERROR, "GameControl", "TryToCast: GenerateAction({}) failed", tmp);
			return;
		}
		action.pointParameter = tgt;
		if (this.spellOrItem >= 0) {
			if (this.spellIndex < 0) {
				action.resref0Parameter = this.spellName;
			} else {
				// spell casting at target
				const si = source.spellbook?.getMemorizedSpell?.(
					this.spellOrItem,
					this.spellSlot,
					this.spellIndex,
				);
				if (!si) {
					this.resetTargetMode();
					return;
				}
				action.resref0Parameter = si.SpellResRef;
			}
		} else {
			action.int0Parameter = this.spellSlot;
			action.int1Parameter = this.spellIndex;
			action.int2Parameter = UI_SILENT;
			// for multi-shot items like BG wand of lightning
			if (this.spellCount) action.int2Parameter |= UI_NOAURA | UI_NOCHARGE;
		}
		source.addAction?.(action);
		if (!this.spellCount) this.resetTargetMode();
	}

	/** TryToCast(Actor*, const Actor*) (GameControl.cpp:1942–2009). */
	#tryToCastActor(source, tgt) {
		// pst has no aura pollution
		let aural = true;
		if (this.spellCount >= 1000) {
			this.spellCount -= 1000;
			aural = false;
		}
		if (!this.spellCount) {
			this.resetTargetMode();
			return; // not casting or using an own item
		}
		source.stop?.();
		// cannot target spells on invisible or sanctuaried creatures
		if (source !== tgt && tgt.untargetable?.(this.spellName, source)) {
			// GameControl.cpp:1960 — displaymsg->DisplayConstantStringName(NoSeeNoCast, RED, source)
			this.services.displaymsg?.displayConstantStringName(
				HCStrings.NoSeeNoCast,
				GUIColors.RED,
				source,
			);
			this.resetTargetMode();
			return;
		}
		this.spellCount--;
		let tmp;
		if (this.spellOrItem >= 0) tmp = this.spellIndex < 0 ? "NIDSpecial7()" : "NIDSpecial6()";
		else tmp = "NIDSpecial5()"; // using item on target
		const action = this.services.generateActionDirect?.(tmp, tgt);
		if (!action) {
			// Port addition (rule 12): a failed action compile must not pass silently
			Log(LogLevel.ERROR, "GameControl", "TryToCast: GenerateActionDirect({}) failed", tmp);
			return;
		}
		if (this.spellOrItem >= 0) {
			if (this.spellIndex < 0) {
				action.resref0Parameter = this.spellName;
			} else {
				// spell casting at target
				const si = source.spellbook?.getMemorizedSpell?.(
					this.spellOrItem,
					this.spellSlot,
					this.spellIndex,
				);
				if (!si) {
					this.resetTargetMode();
					return;
				}
				action.resref0Parameter = si.SpellResRef;
			}
		} else {
			action.int0Parameter = this.spellSlot;
			action.int1Parameter = this.spellIndex;
			action.int2Parameter = UI_SILENT;
			if (!aural) action.int2Parameter |= UI_NOAURA;
			// for multi-shot items like BG wand of lightning
			if (this.spellCount) action.int2Parameter |= UI_NOAURA | UI_NOCHARGE;
		}
		source.addAction?.(action);
		if (!this.spellCount) this.resetTargetMode();
	}

	/** TryToDefend (GameControl.cpp:1843–1847) — verified, unit-tested (r1609-gamecontrol-door-defend.test.js), unit-tested
	 * (r1609-gamecontrol-door-defend.test.js). */
	tryToDefend(source, tgt) {
		source.setModal?.(0 /* Modal::None */);
		source.commandActor?.(this.services.generateActionDirect?.("NIDSpecial4()", tgt));
	}

	/** TryToDisarm (GameControl.cpp:1877–1883) — verified, unit-tested (gamecontrol-thief.test.js). */
	tryToDisarm(source, tgt) {
		if (tgt.Type !== 1 /* ST_PROXIMITY */) return;
		source.setModal?.(0 /* Modal::None */);
		source.commandActor?.(this.services.generateActionDirect?.("RemoveTraps([-1])", tgt));
	}

	/** TryToPick (GameControl.cpp:1852–1874) — verified, unit-tested (gamecontrol-thief.test.js); invalid-target now logs
	 * (rule 12). Unit-tested (r1609-gamecontrol-door-defend.test.js). */
	tryToPick(source, tgt) {
		source.setModal?.(0 /* Modal::None */);
		let cmdString;
		switch (tgt.Type) {
			case 0 /* ST_ACTOR */:
				cmdString = "PickPockets([-1])";
				break;
			case 4 /* ST_DOOR */:
			case 5 /* ST_CONTAINER */:
				cmdString = tgt.Trapped && tgt.TrapDetected ? "RemoveTraps([-1])" : "PickLock([-1])";
				break;
			default:
				Log(LogLevel.ERROR, "GameControl", "Invalid pick target of type {}", tgt?.Type); // GameControl.cpp:1870
				return;
		}
		source.commandActor?.(this.services.generateActionDirect?.(cmdString, tgt));
	}

	/** TryToTalk (GameControl.cpp:2011–2024) — verified, unit-tested (r1860-gamecontrol-prose.test.js). */
	tryToTalk(source, tgt) {
		if (
			source.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */ ||
			source.fxqueue?.hasEffectWithParam?.(this.services.puppetRef, 3)
		) {
			return;
		}
		// NIDSpecial1 is an unused action existing in all games (non interactive demo)
		source.setModal?.(0 /* Modal::None */);
		this.services.dialogHandler?.setTarget?.(tgt); // this is a hack, but not so deadly
		source.commandActor?.(this.services.generateActionDirect?.("NIDSpecial1()", tgt));
	}

	/** UpdateCursor (GameControl.cpp:1356–1497): the cursor over the map, objects and actors. */
	updateCursor() {
		// Clear the prior object before early exits on unexplored tiles so the
		// a host cannot keep a stale hover or act on it after the cursor moves.
		if (this.overMe) this.overMe.Highlight = false;
		this.overMe = null;
		const area = this.currentArea();
		if (!area) {
			this.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
			return;
		}
		// Port deviation (rule 25; TALKHOVER-1): nothing on the map can be used during a talk, so nothing there lights up.
		// Upstream still colours the doors, chests and ways out under the pointer.
		if (this.inDialog()) {
			this.lastCursor = IE_CURSOR.IE_CURSOR_NORMAL;
			return;
		}
		const gameMousePos = this.gameMousePos();
		let nextCursor = area.getCursor(gameMousePos);
		// make the invisible area really invisible
		if (nextCursor === IE_CURSOR.IE_CURSOR_INVALID) {
			this.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
			return;
		} else if (nextCursor === IE_CURSOR.IE_CURSOR_BLOCKED) {
			// don't leak that an enemy is invisible and treat its space as passable
			const actor = area.getActorAt(gameMousePos, GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_ALLY);
			if (actor?.isInvisibleTo?.(null)) {
				this.lastCursor = IE_CURSOR.IE_CURSOR_WALK;
				return;
			}
		}
		const tm = area.tileMap;
		const overDoor = tm?.getDoor(gameMousePos) ?? null;
		this.overMe = overDoor;
		let overContainer = null;
		// ignore infopoints and containers beneath doors (pst mortuary door test)
		if (overDoor) {
			if (overDoor.visible()) nextCursor = overDoor.getCursor(this.targetMode, this.lastCursor);
			else this.overMe = null;
		} else {
			const overInfoPoint = tm?.getInfoPoint(gameMousePos, false) ?? null;
			this.overMe = overInfoPoint;
			if (overInfoPoint) nextCursor = overInfoPoint.getCursor(this.targetMode);
			// recheck in case the position was different, resulting in a new isVisible check
			if (nextCursor === IE_CURSOR.IE_CURSOR_INVALID) {
				this.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
				return;
			}
			// don't allow summons to try travelling (alone), since it causes tons of loading
			if (nextCursor === IE_CURSOR.IE_CURSOR_TRAVEL && this.services.game?.onlyNPCsSelected?.()) {
				this.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
				return;
			}
			// containers override infopoints at the same location (bg2 ar0809 altar)
			overContainer = tm?.getContainer(gameMousePos) ?? null;
			if (overContainer) this.overMe = overContainer;
		}
		if (overContainer) nextCursor = overContainer.getCursor(this.targetMode, this.lastCursor);
		// recheck (bg2 long block door in ar0801 above the vampire beds)
		if (nextCursor === IE_CURSOR.IE_CURSOR_INVALID) {
			this.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
			return;
		}
		const lastActor = area.getActorByGlobalID(this.lastActorID);
		if (lastActor) {
			// don't change the cursor for birds
			if (lastActor.getStat(IE.IE_DONOTJUMP) === DNJ_BIRD) return;
			const type = lastActor.getStat(IE.IE_EA);
			if (type >= IE.EA_EVILCUTOFF || type === IE.EA_GOODBUTRED) {
				nextCursor = IE_CURSOR.IE_CURSOR_ATTACK;
			} else if (type > IE.EA_CHARMED) {
				if (lastActor.getStat(IE.IE_NOCIRCLE)) return;
				nextCursor = IE_CURSOR.IE_CURSOR_TALK;
				// don't let the pc talk to frozen/stoned creatures
				if (lastActor.getStat(IE.IE_STATE_ID) & (IE.STATE_CANTMOVE ^ IE.STATE_SLEEP)) {
					nextCursor |= IE_CURSOR.IE_CURSOR_GRAY;
				}
			} else {
				nextCursor = IE_CURSOR.IE_CURSOR_NORMAL;
			}
		}
		if (this.targetMode === TargetMode.Talk) {
			nextCursor = IE_CURSOR.IE_CURSOR_TALK;
			if (!lastActor) nextCursor |= IE_CURSOR.IE_CURSOR_GRAY;
			else if (lastActor.getStat(IE.IE_STATE_ID) & (IE.STATE_CANTMOVE ^ IE.STATE_SLEEP)) {
				nextCursor |= IE_CURSOR.IE_CURSOR_GRAY;
			}
		} else if (this.targetMode === TargetMode.Attack) {
			nextCursor = IE_CURSOR.IE_CURSOR_ATTACK;
			if (!lastActor && (!this.overMe || this.overMe.Type <= 2) /* ST_TRIGGER */) {
				nextCursor |= IE_CURSOR.IE_CURSOR_GRAY;
			}
		} else if (this.targetMode === TargetMode.Cast) {
			nextCursor = IE_CURSOR.IE_CURSOR_CAST;
			// a point is always valid if accessible; knock ignores that
			const blocked = Boolean(
				area.getBlocked(gameMousePos) &
					(PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.TRAVEL | PATH_MAP_FLAGS.ACTOR),
			);
			// GameControl.cpp:1477 — the same AreaTarget (32) mask, not 1 (wave 19 W19-S5-01).
			const ignoreSM =
				(this.services.getSpecialSpell?.(this.spellName) & SpecialSpell.AreaTarget) !== 0;
			if (!ignoreSM && (!blocked || (!(this.targetTypes & GA.POINT) && !lastActor))) {
				nextCursor |= IE_CURSOR.IE_CURSOR_GRAY;
			}
		} else if (this.targetMode === TargetMode.Defend) {
			nextCursor = IE_CURSOR.IE_CURSOR_DEFEND;
			if (!lastActor) nextCursor |= IE_CURSOR.IE_CURSOR_GRAY;
		} else if (this.targetMode === TargetMode.Pick) {
			if (lastActor) nextCursor = IE_CURSOR.IE_CURSOR_PICK;
			else if (!this.overMe) nextCursor = IE_CURSOR.IE_CURSOR_STEALTH | IE_CURSOR.IE_CURSOR_GRAY;
		}
		if (nextCursor >= 0) this.lastCursor = nextCursor;
	}

	/** UpdateTargetMode (GameControl.cpp:2700–2703) — verified, unit-tested (r1860-gamecontrol-prose.test.js). */
	updateTargetMode() {
		this.setTargetMode(this.targetMode);
	}

	/** Viewport (GameControl.cpp:1830–1833) — verified, unit-tested (time.test.js). */
	viewport() {
		return this.viewport;
	}

	/**
	 * WillDraw (GameControl.cpp:406–463): update the cursor, follow the AlwaysCenter actor,
	 * scroll by the key/edge vector, and highlight the actors inside the selection rect.
	 * The scale screen-clip is the host's (it scales the world buffer).
	 */
	willDraw() {
		// WillDraw calls UpdateCursor() unconditionally (GameControl.cpp:419). Gating it on the
		// host's pointerOverWorld flag — whose only writer sets it true — froze the cursor for any
		// host that ever set it (wave-14 S5-07).
		this.updateCursor();
		const updateScripts = !(this.getDialogueFlags() & DF.FREEZE_SCRIPTS);
		let centering = false;
		// keep the actor in the spotlight, but only when unpaused
		if (this.screenFlags & (1 << ScreenFlags.AlwaysCenter) && updateScripts) {
			const star = this.services.game?.selected?.[0];
			if (star) {
				centering = true;
				this.vpVector = new Point(
					star.Pos.x - this.viewport.x - Math.trunc(this.frame.w / 2),
					star.Pos.y - this.viewport.y - Math.trunc(this.frame.h / 2),
				);
			}
		}
		// prevent key scrolling from continuing when another window opens
		// (GameControl.cpp:431–435 calls the inherited View::IsReceivingEvents; routing it through a
		// service key nothing provides made the guard dead — wave-14 S5-01)
		if (this.scrollKeysActive && !this.isReceivingEvents()) {
			this.scrollKeysDown = 0;
			this.scrollKeysActive = 0;
			this.vpVector = new Point(0, 0);
		}
		// Port deviation (EDGE-SCROLL-1): the pointer left the host's window, so nothing holds the view
		// at the edge any more. Upstream offers this as an option (`GUIEnhancements & 8`,
		// SDL20Video.cpp:970–975), which also turns events back on during a dialogue when the pointer
		// returns; the port stops the edge vector alone.
		if (
			!this.pointerOverWorld &&
			!this.scrollKeysActive &&
			!(this.screenFlags & (1 << ScreenFlags.AlwaysCenter))
		)
			this.vpVector = new Point(0, 0);
		const held = this.vpVector.x !== 0 || this.vpVector.y !== 0;
		if (!held) this.viewScroll = null;
		const step = held && !centering ? this.scrollStep() : this.vpVector;
		// a frame too short for a whole pixel neither moves the view nor drops the scroll cursor
		const moving =
			step.x || step.y
				? this.moveViewportTo(new Point(this.viewport.x + step.x, this.viewport.y + step.y), false)
				: held && this.viewScroll?.moved;
		if (this.viewScroll) this.viewScroll.moved = Boolean(moving);
		if (moving) {
			if (
				(this.flags & ViewFlags.IgnoreEvents) === 0 &&
				!this.scrollKeysActive &&
				this.services.getMouseScrollSpeed?.() &&
				!(this.screenFlags & (1 << ScreenFlags.AlwaysCenter))
			) {
				// the scroll cursors are set on the game window so they are universal
				this.services.setScrollCursor?.(
					getOrient(new Point(0, 0), this.vpVector),
					this.numScrollCursor,
				);
				this.numScrollCursor = (this.numScrollCursor + 1) % 15;
			}
		} else if (!this.window?.isDisabled()) {
			// GameControl.cpp:443 — `} else if (!window->IsDisabled()) {`: the *window's* state,
			// never the control's own. With a top window open the port cleared the game window's
			// scroll cursor while upstream leaves it (wave 19 W19-S5-06).
			this.services.setScrollCursor?.(null);
		}
		const area = this.currentArea();
		if (!area) return;
		const flags = GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.SELECT | GA.NO_ENEMY | GA.NO_NEUTRAL;
		const ab = area.getActorsInRect(this.selectionRect(), flags);
		for (const act of this.highlighted) act.setOver(false);
		this.highlighted = [];
		for (const actor of ab) {
			if (actor.getStat(IE.IE_EA) > IE.EA_CONTROLLABLE) continue;
			actor.setOver(true);
			this.highlighted.push(actor);
		}
	}
}
