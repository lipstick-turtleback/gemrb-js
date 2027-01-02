// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What actors and scripts ask of the view of the area (GameControl.cpp), while the view itself is a window of its own.

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LOG_LEVEL, logTo } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { ScreenFlags } from "../core/GUI/GameControl.js";
import {
	getCutSceneRunner as interfaceGetCutSceneRunner,
	setCutSceneMode as interfaceSetCutSceneMode,
	setCutSceneRunner as interfaceSetCutSceneRunner,
} from "../core/Interface.js";
import { resref, upper } from "./resource-cache.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createGameControlServices(boot) {
	const {
		coreGameControl,
		emitDebugEvent,
		gameRef,
		hasScreenFlag,
		logger,
		runGUIScript,
		unavailableAreas,
		viewportEvents,
	} = boot;

	const gameControl = {
		// GameControl::DialogueFlags (GameControl.cpp:2816–2820) live on the ported control.
		inDialog: () => coreGameControl.inDialog(),
		getDialogueFlags: () => coreGameControl.getDialogueFlags(),
		setDialogueFlags: (flags, op) => coreGameControl.setDialogueFlags(flags, op),
		// GameControl::SetDisplayText (GameControl.cpp:2909–2918) — SetPause, the journal and
		// Game::AddExperience write the ONSCREEN_TEXT line through this bag (PAU-6).
		setDisplayText: (text, time) => coreGameControl.setDisplayText(text, time),
		// core->GetGameControl() reticle and target-mode calls made through the actor, map
		// and script bags (audit-gamecontrol-facade-2026-12-12 GCF-1…3):
		// Actor::Draw → DrawTargetReticle (Actor.cpp:8799), Map::DrawMap → DrawTargetReticles
		// (Map.cpp:963), Bash → SetTargetMode(Attack) (Actions.cpp:6661).
		drawTargetReticleForActor: (target, p, offset) =>
			coreGameControl.drawTargetReticleForActor(target, p, offset),
		drawTargetReticles: () => coreGameControl.drawTargetReticles(),
		getTargetMode: () => coreGameControl.getTargetMode(),
		setTargetMode: (mode) => coreGameControl.setTargetMode(mode),
		hasDialogParticipant: (entity) => boot.dialogHandler?.inDialog(entity) ?? false,
		// CUTSKIP-1: actions 387 and trigger 0xeb share the control's skip state
		setCutSceneBreakable: (breakable) => coreGameControl.setCutSceneBreakable(breakable),
		cutSceneBroken: () => coreGameControl.cutSceneBroken(),
		// ScreenFlags::Cutscene only (GameControl.cpp:2732–2736; Scriptable.cpp:285)
		inCutscene: () => hasScreenFlag(ScreenFlags.Cutscene),
		// Interface::InCutSceneMode(checkDialog = true) (Interface.cpp:2457–2468):
		// flag OR in-dialog; what every `core->InCutSceneMode()` caller sees.
		inCutSceneMode: (checkDialog = true) =>
			hasScreenFlag(ScreenFlags.Cutscene) || (checkDialog && coreGameControl.inDialog()),
		// Interface::GetCutSceneRunner / SetCutSceneRunner canonical in Interface.js (Interface.h:453–455)
		getCutSceneRunner: () => interfaceGetCutSceneRunner(),
		setCutSceneRunner: (actor) => interfaceSetCutSceneRunner(actor),
		// Interface::SetCutSceneMode (Interface.cpp:2440–2453) canonical in Interface.js:
		// GameControl mode, HIDE_CUT views, CloseTopWindow on entry, runner cleared on exit.
		setCutSceneMode: (mode) => {
			if (inDebugMode(DebugMode.CUTSCENE))
				logTo(
					logger,
					LOG_LEVEL.MESSAGE,
					"Cutscene",
					mode ? "cutscene mode on" : "cutscene mode off",
					{
						runner: interfaceGetCutSceneRunner()?.getScriptName?.() ?? null,
					},
				);
			interfaceSetCutSceneMode(Boolean(mode), {
				gameControl: coreGameControl,
				runGUI: (m, f) => runGUIScript(m, f),
				game: gameRef.game, // CS_HIDEGUI (Interface.cpp:1846–1848)
			});
		},
		viewport: () => boot.gcViewport,
		// GlobalTimer.doStep drives these to pan/shake the camera. Update the engine
		// viewport and let the host camera follow (GameControl.cpp:1760–1828).
		// The ported MoveViewportTo/MoveViewportUnlockedTo (GameControl.cpp:1749–1828) own
		// the camera; GlobalTimer pans/shakes through them.
		moveViewportTo: (p, center, speed) => {
			const moved = coreGameControl.moveViewportTo(p, center, speed);
			viewportEvents.onMove?.(boot.gcViewport.origin);
			return moved;
		},
		moveViewportUnlockedTo: (p, center) => {
			coreGameControl.moveViewportUnlockedTo(p, center);
			viewportEvents.onMove?.(boot.gcViewport.origin);
			return true;
		},
		/** MoveBetweenAreasCore sets ScreenFlags::CenterOnActor (GSUtils.cpp:1447). */
		requestCenterOnActor() {
			coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.OR);
		},
		// --- delegates to the ported GameControl (script-action surface) ---
		getScreenFlags: () => coreGameControl.getScreenFlags(),
		setScreenFlags: (flag, op) => coreGameControl.setScreenFlags(flag, op),
		getViewport: () => boot.gcViewport,
		getScalePercent: () => coreGameControl.getScalePercent(),
		setScalePercent: (level, force) => coreGameControl.setScalePercent(level, force),
		getFormationOffset: (formation, pos) => coreGameControl.getFormationOffset(formation, pos),
		selectActor: (whom, type) => coreGameControl.selectActor(whom, type),
		resetTargetMode: () => coreGameControl.resetTargetMode(),
		shouldRun: (actor) => coreGameControl.shouldRun(actor),
		clickMap: (me) => coreGameControl.clickMap(me),
		// GameControl::DrawSelf's outline passes (GameControl.cpp:465–553, 583–585)
		outlineInfoPoints: () => coreGameControl.outlineInfoPoints(),
		outlineDoors: () => coreGameControl.outlineDoors(),
		outlineContainers: () => coreGameControl.outlineContainers(),
		/** GameControl::overMe — the hovered scriptable (set by mouse-over). */
		get overMe() {
			return coreGameControl.overMe;
		},
		set overMe(v) {
			coreGameControl.overMe = v;
		},
		get dialogHandler() {
			return boot.dialogHandler;
		},
		get debugFlags() {
			return coreGameControl.debugFlags;
		},
		set debugFlags(v) {
			coreGameControl.debugFlags = v;
		},
		/**
		 * ChangeMap (GameControl.cpp:2759–2797). Swap the displayed map to the
		 * actor's area when it differs from Game.currentArea (or forced): end any
		 * dialog, enter the destination through Game.getMap(change=true), then
		 * center the viewport on the actor unless a cutscene owns it. Called once
		 * per tick from the game loop (Interface.cpp:1908–1911) before UpdateScripts.
		 * Async deviation: GemRB loads the destination synchronously inside GetMap;
		 * here a cache miss returns null, so surface travel-unavailable once per
		 * destination and retry next tick (the host prefetches on that event).
		 */
		changeMap(pc, forced = false) {
			const g = gameRef.game;
			if (!g) return false;
			if (forced || (pc && resref(pc.AreaName) !== resref(g.currentArea))) {
				// SetDisabled(true)/ClearMouseState() — the host swaps its view
				// synchronously once the area is prepared, so no disabled window.
				boot.dialogHandler?.endDialog();
				// overMe = nullptr — the host clears its hover state on the swap.
				let map;
				if (pc) {
					map = g.getMap(pc.AreaName, true);
				} else {
					const oldMaster = g.lastMasterArea;
					map = g.getMap(g.currentArea, true);
					g.lastMasterArea = oldMaster;
				}
				const area = pc ? pc.AreaName : g.currentArea;
				if (!map) {
					const key = upper(area);
					if (!unavailableAreas.has(key)) {
						unavailableAreas.add(key);
						emitDebugEvent({ type: "travel-unavailable", area, actor: pc ?? null });
					}
					return false;
				}
				unavailableAreas.delete(upper(area));
				if (!gameControl.inCutSceneMode())
					coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.OR);
				// SetDisabled(false)/window.Focus() — host seam.
			}
			if (pc && hasScreenFlag(ScreenFlags.CenterOnActor)) {
				gameControl.moveViewportTo(pc.Pos, true);
				coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.NAND);
			}
			return true;
		},
	};
	return gameControl;
}
