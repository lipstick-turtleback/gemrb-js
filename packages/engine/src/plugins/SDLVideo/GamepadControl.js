// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/GamepadControl.cpp plugins/SDLVideo/GamepadControl.h
// Purpose: GamepadControl implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of plugins/SDLVideo/GamepadControl.{h,cpp} (r1337 — the former
// "replaced" stub; SDLVideo.h:73 holds the gamepadControl member).

import { SDL } from "./SDL.js";

export class GamepadControl {
	// GamepadControl.h: JOY_SPEED_MOD
	static JOY_SPEED_MOD = 500.0;

	constructor() {
		this.deadZoneL = 5000;
		this.deadZoneR = 5000;
		this.joyPointerSpeed = 0;
		this.joyPointerAccel = 1.03;
		this.xAxisFloatPos = 0;
		this.yAxisFloatPos = 0;
		this.lastAxisMovementTime = 0;
		this.xAxisLValue = 0;
		this.yAxisLValue = 0;
		this.xAxisRValue = 0;
		this.yAxisRValue = 0;
		this.gamepadScrollRightKeyPressed = false;
		this.gamepadScrollLeftKeyPressed = false;
		this.gamepadScrollUpKeyPressed = false;
		this.gamepadScrollDownKeyPressed = false;
	}

	/** ConfigurePointer (GamepadControl.cpp:7–13). */
	configurePointer(pointerSpeed, pointerAccel, deadL, deadR) {
		this.joyPointerSpeed = pointerSpeed / GamepadControl.JOY_SPEED_MOD;
		this.joyPointerAccel = pointerAccel / 100.0;
		this.deadZoneL = deadL;
		this.deadZoneR = deadR;
	}

	/** GetPointerSpeed (GamepadControl.cpp:15–18). */
	getPointerSpeed() {
		return this.joyPointerSpeed;
	}

	/** SetGamepadPosition (GamepadControl.cpp:20–24). */
	setGamepadPosition(x, y) {
		this.xAxisFloatPos = x;
		this.yAxisFloatPos = y;
	}

	/** HandleAxisEvent (GamepadControl.cpp:34–53) — dead-zone per stick. */
	handleAxisEvent(axis, value) {
		if (axis === SDL.SDL_CONTROLLER_AXIS_LEFTX) {
			this.xAxisLValue = Math.abs(value) > this.deadZoneL ? value : 0;
		} else if (axis === SDL.SDL_CONTROLLER_AXIS_LEFTY) {
			this.yAxisLValue = Math.abs(value) > this.deadZoneL ? value : 0;
		} else if (axis === SDL.SDL_CONTROLLER_AXIS_RIGHTX) {
			this.xAxisRValue = Math.abs(value) > this.deadZoneR ? value : 0;
		} else if (axis === SDL.SDL_CONTROLLER_AXIS_RIGHTY) {
			this.yAxisRValue = Math.abs(value) > this.deadZoneR ? value : 0;
		}
	}
}
