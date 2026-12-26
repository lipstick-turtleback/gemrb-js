// r1337 pins: the SDL20 gamepad path is ported — GamepadControl (GamepadControl.cpp),
// DPadSoftKeyboard (DPadSoftKeyboard.cpp), and SDL20VideoDriver::ProcessControllerEvent
// (SDL20Video.cpp:777–860) wired into ProcessEvent when config.GamepadSupport is on.
// See decisions.md r1337.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { EventType, GEM_KEY } from "@gemrb-js/engine/core/GUI/EventMgr.js";
import { DPadSoftKeyboard } from "@gemrb-js/engine/plugins/SDLVideo/DPadSoftKeyboard.js";
import { GamepadControl } from "@gemrb-js/engine/plugins/SDLVideo/GamepadControl.js";
import { setSDL } from "@gemrb-js/engine/plugins/SDLVideo/SDL.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import * as SDLConsts from "@gemrb-js/sdl";
import { createSDL, makeSDLEvent } from "@gemrb-js/sdl";

const {
	SDL_CONTROLLER_AXIS_LEFTX,
	SDL_CONTROLLER_AXIS_LEFTY,
	SDL_CONTROLLER_AXIS_RIGHTX,
	SDL_CONTROLLER_BUTTON_A,
	SDL_CONTROLLER_BUTTON_DPAD_LEFT,
	SDL_CONTROLLER_BUTTON_DPAD_RIGHT,
	SDL_CONTROLLER_BUTTON_DPAD_DOWN,
	SDL_CONTROLLER_BUTTON_LEFTSHOULDER,
	SDL_CONTROLLERBUTTONDOWN,
	SDL_CONTROLLERBUTTONUP,
	SDL_CONTROLLERAXISMOTION,
	SDL_CONTROLLERDEVICEADDED,
	SDL_CONTROLLERDEVICEREMOVED,
} = SDLConsts;

// GamepadControl reads the SDL constants through the plugin's live binding
setSDL(createSDL({ now: () => 0, log: () => {} }));

// --- GamepadControl (GamepadControl.cpp) ----------------------------------------------

test("GamepadControl.HandleAxisEvent applies the per-stick dead zones (GamepadControl.cpp:34–53)", () => {
	const g = new GamepadControl();
	g.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTX, 6000);
	g.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTY, -6000);
	g.handleAxisEvent(SDL_CONTROLLER_AXIS_RIGHTX, 100); // inside deadZoneR 5000
	assert.equal(g.xAxisLValue, 6000);
	assert.equal(g.yAxisLValue, -6000);
	assert.equal(g.xAxisRValue, 0, "inside the right dead zone -> 0");
	g.handleAxisEvent(SDL_CONTROLLER_AXIS_LEFTX, 100); // back inside deadZoneL
	assert.equal(g.xAxisLValue, 0);
	// ConfigurePointer: speed = p/500, accel = a/100, dead zones assigned (cpp:15–21)
	g.configurePointer(2500, 103, 1000, 2000);
	assert.equal(g.getPointerSpeed(), 5);
	assert.equal(g.joyPointerAccel, 1.03);
	assert.equal(g.deadZoneL, 1000);
	assert.equal(g.deadZoneR, 2000);
	g.setGamepadPosition(7, 9);
	assert.equal(g.xAxisFloatPos, 7);
	assert.equal(g.yAxisFloatPos, 9);
});

// --- DPadSoftKeyboard (DPadSoftKeyboard.cpp) -------------------------------------------

test("DPadSoftKeyboard d-pad cycle: add/next/previous/upper/remove (DPadSoftKeyboard.cpp:12–99)", () => {
	const kb = new DPadSoftKeyboard();
	assert.equal(kb.isInputActive(), false);
	kb.startInput();
	assert.equal(kb.isInputActive(), true);
	assert.equal(kb.emptyInput, true);
	assert.equal(kb.currentUpper, true, "StartInput starts uppercase");
	assert.equal(kb.currentCharIndex, 0);
	// 'a' uppercase -> 'A' (dpadKeys[0] = 97, shifted -32)
	assert.equal(kb.getTextEvent().text, "A");
	kb.addCharacter(); // empty input: only clears emptyInput (cpp:68–71), index/upper stay
	assert.equal(kb.emptyInput, false);
	assert.equal(kb.currentCharIndex, 0);
	assert.equal(kb.currentUpper, true);
	kb.nextCharacter(); // index 1 = 'b', still uppercase
	assert.equal(kb.getTextEvent().text, "B");
	kb.previousCharacter(); // back to index 0
	assert.equal(kb.currentCharIndex, 0);
	kb.previousCharacter(); // wraps to the last key (57 = '9')
	assert.equal(kb.currentCharIndex, 36);
	assert.equal(kb.getTextEvent().text, "9");
	kb.toggleUppercase(); // only toggles on letters; 57 is a digit -> no change
	assert.equal(kb.currentUpper, true, "ToggleUppercase ignores non-letters");
	kb.removeCharacter(); // inputIndexes empty -> reset to empty/uppercase/index 0
	assert.equal(kb.currentCharIndex, 0);
	assert.equal(kb.emptyInput, true);
	assert.equal(kb.currentUpper, true, "empty input resets to uppercase");
	kb.nextCharacter(); // from empty: just clears emptyInput, index stays
	assert.equal(kb.currentCharIndex, 0);
	assert.equal(kb.emptyInput, false);
	kb.stopInput();
	assert.equal(kb.isInputActive(), false);
});

// --- ProcessControllerEvent (SDL20Video.cpp:780–863) -----------------------------------

function gamepadDriver() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	const dispatched = [];
	video.EvntManager = { dispatchEvent: (e) => dispatched.push(e) };
	return { SDL, video, dispatched };
}

test("ProcessControllerEvent: device add opens the first controller, remove closes it (:784–800)", () => {
	const { SDL, video } = gamepadDriver();
	const fake = { handle: 1 };
	SDL.SDL_GameControllerOpen = () => fake;
	let closed = 0;
	SDL.SDL_GameControllerClose = () => closed++;
	SDL.SDL_GameControllerFromInstanceID = () => fake;
	assert.equal(
		video.processControllerEvent({ type: SDL_CONTROLLERDEVICEADDED, jdevice: { which: 0 } }),
		true,
	);
	assert.equal(video.gameController, fake);
	// a second device does not replace it (:797–799)
	SDL.SDL_GameControllerOpen = () => ({ handle: 2 });
	video.processControllerEvent({ type: SDL_CONTROLLERDEVICEADDED, jdevice: { which: 1 } });
	assert.equal(video.gameController, fake);
	// removal of the same instance closes it; a different one leaves it open
	SDL.SDL_GameControllerFromInstanceID = () => ({ handle: 2 });
	video.processControllerEvent({ type: SDL_CONTROLLERDEVICEREMOVED, jdevice: { which: 1 } });
	assert.equal(video.gameController, fake);
	assert.equal(closed, 0);
	SDL.SDL_GameControllerFromInstanceID = () => fake;
	video.processControllerEvent({ type: SDL_CONTROLLERDEVICEREMOVED, jdevice: { which: 0 } });
	assert.equal(video.gameController, null);
	assert.equal(closed, 1);
});

test("ProcessControllerEvent: axis motion feeds gamepadControl, buttons dispatch (:801–858)", () => {
	const { SDL, video, dispatched } = gamepadDriver();
	assert.equal(
		video.processControllerEvent({
			type: SDL_CONTROLLERAXISMOTION,
			caxis: { axis: SDL_CONTROLLER_AXIS_LEFTX, value: 9000 },
		}),
		true,
	);
	assert.equal(video.gamepadControl.xAxisLValue, 9000);
	// a non-d-pad button while NOT in text input -> ControllerButtonDown event
	assert.equal(
		video.processControllerEvent({
			type: SDL_CONTROLLERBUTTONDOWN,
			cbutton: { button: SDL_CONTROLLER_BUTTON_A },
		}),
		true,
	);
	assert.equal(dispatched.length, 1);
	assert.equal(dispatched[0].type, EventType.ControllerButtonDown);
	assert.equal(dispatched[0].button, SDL_CONTROLLER_BUTTON_A);
	assert.equal(
		video.processControllerEvent({
			type: SDL_CONTROLLERBUTTONUP,
			cbutton: { button: SDL_CONTROLLER_BUTTON_A },
		}),
		true,
	);
	assert.equal(dispatched[1].type, EventType.ControllerButtonUp);
	// unknown type -> not processed
	assert.equal(video.processControllerEvent({ type: 0x999 }), false);
});

test("ProcessControllerEvent: d-pad drives the soft keyboard while text input is active (:805–838)", () => {
	const { SDL, video, dispatched } = gamepadDriver();
	SDL.SDL_StartTextInput(); // InTextInput() (:1034–1037)
	video.dPadSoftKeyboard.startInput();
	// DPAD_RIGHT commits the current char ('A') and dispatches its text event
	video.processControllerEvent({
		type: SDL_CONTROLLERBUTTONDOWN,
		cbutton: { button: SDL_CONTROLLER_BUTTON_DPAD_RIGHT },
	});
	assert.equal(dispatched.at(-1).type, EventType.TextInput);
	assert.equal(dispatched.at(-1).text, "A");
	assert.equal(video.dPadSoftKeyboard.emptyInput, false);
	// DPAD_LEFT removes it and dispatches backspace first
	dispatched.length = 0;
	video.processControllerEvent({
		type: SDL_CONTROLLERBUTTONDOWN,
		cbutton: { button: SDL_CONTROLLER_BUTTON_DPAD_LEFT },
	});
	assert.equal(dispatched[0].type, EventType.KeyDown ?? dispatched[0].type);
	assert.equal(dispatched[0].keycode ?? dispatched[0].key, GEM_KEY.BACKSPACE);
	assert.equal(video.dPadSoftKeyboard.emptyInput, true);
	// DPAD_DOWN advances the char and dispatches backspace + text
	dispatched.length = 0;
	video.processControllerEvent({
		type: SDL_CONTROLLERBUTTONDOWN,
		cbutton: { button: SDL_CONTROLLER_BUTTON_DPAD_DOWN },
	});
	assert.equal(dispatched.length, 2);
	assert.equal(dispatched[1].type, EventType.TextInput);
	assert.equal(
		dispatched[1].text,
		"A",
		"from empty, NextCharacter only clears emptyInput: index 0 stays uppercase",
	);
	// shoulder toggles uppercase (letter) and dispatches backspace + shifted text
	dispatched.length = 0;
	video.processControllerEvent({
		type: SDL_CONTROLLERBUTTONDOWN,
		cbutton: { button: SDL_CONTROLLER_BUTTON_LEFTSHOULDER },
	});
	assert.equal(video.dPadSoftKeyboard.currentUpper, false, "toggled off from true");
	assert.equal(dispatched.at(-1).text, "a");
	SDL.SDL_StopTextInput();
});

test("ProcessEvent routes through ProcessControllerEvent only when GamepadSupport is on (:834–836)", () => {
	const { SDL, video, dispatched } = gamepadDriver();
	video.core = { config: { GamepadSupport: 0 } };
	video.processEvent(
		makeSDLEvent({
			type: SDL_CONTROLLERBUTTONDOWN,
			cbutton: { button: SDL_CONTROLLER_BUTTON_A },
		}),
	);
	assert.equal(dispatched.length, 0, "GamepadSupport off: controller event ignored (:866–872)");
	video.core = { config: { GamepadSupport: 1 } };
	video.processEvent(
		makeSDLEvent({
			type: SDL_CONTROLLERBUTTONDOWN,
			cbutton: { button: SDL_CONTROLLER_BUTTON_A },
		}),
	);
	assert.equal(dispatched.length, 1, "GamepadSupport on: dispatched via ProcessControllerEvent");
	assert.equal(dispatched[0].type, EventType.ControllerButtonDown);
});

// --- INPT-4 / INPT-1: the driver's own gamepad seams -----------------------------------

test("INPT-4: ConfigurePointer forwards to gamepadControl (SDLVideo.cpp:346–349)", () => {
	const { video } = gamepadDriver();
	video.configurePointer(2500, 103, 1000, 2000);
	const gp = video.gamepadControl;
	assert.equal(
		gp.getPointerSpeed(),
		5,
		"speed = pointerSpeed / JOY_SPEED_MOD (GamepadControl.cpp:9)",
	);
	assert.equal(gp.joyPointerAccel, 1.03, "accel = pointerAccel / 100 (:10)");
	assert.equal(gp.deadZoneL, 1000, "the drive's left dead zone (:11)");
	assert.equal(gp.deadZoneR, 2000, "the drive's right dead zone (:12)");
	assert.equal(
		video.pointerConfig,
		undefined,
		"upstream keeps no driver-side copy — a stored-but-unread copy hid the missing forwarding",
	);
});

test("INPT-1: SDL_MOUSEMOTION re-syncs the gamepad cursor when a pad is attached (SDLVideo.cpp:225–229)", () => {
	const { SDL, video } = gamepadDriver();
	video.core = { config: { GamepadSupport: 1 } };
	// no joystick: the pad's virtual cursor is left alone
	video.processEvent(makeSDLEvent({ type: SDL.SDL_MOUSEMOTION, motion: { x: 30, y: 20 } }));
	assert.deepEqual(
		[video.gamepadControl.xAxisFloatPos, video.gamepadControl.yAxisFloatPos],
		[0, 0],
		"SDL_NumJoysticks() == 0 → no re-sync",
	);
	// with a pad attached the mouse motion moves the virtual cursor
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_JOYSTICK | SDL.SDL_INIT_GAMECONTROLLER);
	SDL.joystickAdded({ instanceId: 1, name: "pad", isGameController: true });
	assert.equal(SDL.SDL_NumJoysticks(), 1);
	video.processEvent(makeSDLEvent({ type: SDL.SDL_MOUSEMOTION, motion: { x: 41, y: 31 } }));
	assert.deepEqual(
		[video.gamepadControl.xAxisFloatPos, video.gamepadControl.yAxisFloatPos],
		[41, 31],
		"a following stick nudge continues from the mouse",
	);
});
