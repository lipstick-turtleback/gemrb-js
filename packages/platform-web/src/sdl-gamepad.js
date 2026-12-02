// Browser gamepads → @grb/sdl joysticks and game controllers, the job of SDL's Emscripten
// joystick backend (SDL_sysjoystick.c for emscripten) plus SDL_gamecontroller.c with the
// browser's "standard" mapping. It runs inside SDL_PumpEvents (createSDL `pumpEvents`),
// like SDL_JoystickUpdate, so GemRB's Init block and ProcessControllerEvent
// (SDL20Video.cpp:88–110, 777–860) see real devices (audit S13, AGENTS.md rule 23).
// SPDX-License-Identifier: GPL-2.0-or-later

/** Standard-mapping button index → SDL_GameControllerButton. */
const BUTTONS = [
	[0, "SDL_CONTROLLER_BUTTON_A"],
	[1, "SDL_CONTROLLER_BUTTON_B"],
	[2, "SDL_CONTROLLER_BUTTON_X"],
	[3, "SDL_CONTROLLER_BUTTON_Y"],
	[4, "SDL_CONTROLLER_BUTTON_LEFTSHOULDER"],
	[5, "SDL_CONTROLLER_BUTTON_RIGHTSHOULDER"],
	[8, "SDL_CONTROLLER_BUTTON_BACK"],
	[9, "SDL_CONTROLLER_BUTTON_START"],
	[10, "SDL_CONTROLLER_BUTTON_LEFTSTICK"],
	[11, "SDL_CONTROLLER_BUTTON_RIGHTSTICK"],
	[12, "SDL_CONTROLLER_BUTTON_DPAD_UP"],
	[13, "SDL_CONTROLLER_BUTTON_DPAD_DOWN"],
	[14, "SDL_CONTROLLER_BUTTON_DPAD_LEFT"],
	[15, "SDL_CONTROLLER_BUTTON_DPAD_RIGHT"],
	[16, "SDL_CONTROLLER_BUTTON_GUIDE"],
];
/** Standard-mapping axes, then the triggers (buttons 6/7, mapped as button→axis). */
const AXES = [
	"SDL_CONTROLLER_AXIS_LEFTX",
	"SDL_CONTROLLER_AXIS_LEFTY",
	"SDL_CONTROLLER_AXIS_RIGHTX",
	"SDL_CONTROLLER_AXIS_RIGHTY",
];
const TRIGGERS = [
	[6, "SDL_CONTROLLER_AXIS_TRIGGERLEFT"],
	[7, "SDL_CONTROLLER_AXIS_TRIGGERRIGHT"],
];

/** Emscripten: (Sint16)(axis * 32767.0f). */
const axisValue = (v) => Math.trunc(Math.max(-1, Math.min(1, Number(v) || 0)) * 32767);

/**
 * A `pumpEvents` hook for createSDL that mirrors the host's gamepads into SDL.
 * @param {{ getGamepads?: () => Iterable<Gamepad|null>, log?: (m: string) => void }} [opts]
 * @returns {(SDL: Record<string, any>) => void}
 */
export function createGamepadPump(opts = {}) {
	const getGamepads = opts.getGamepads ?? (() => globalThis.navigator?.getGamepads?.() ?? []);
	const log = opts.log ?? ((m) => console.warn(`sdl-gamepad: ${m}`));
	const known = new Map(); // Gamepad.index -> { instanceId, axes, buttons, timestamp }
	let nextInstance = 0; // SDL_JoystickID: never reused
	let failed = false;
	return (SDL) => {
		// joystick devices exist only while the subsystem is up (SDL_NumJoysticks is 0 before)
		if (!SDL.SDL_WasInit(SDL.SDL_INIT_JOYSTICK)) return;
		let pads;
		try {
			pads = [...getGamepads()];
		} catch (error) {
			if (!failed) log(`navigator.getGamepads failed: ${error?.message ?? error}`);
			failed = true;
			return;
		}
		const seen = new Set();
		for (const gp of pads) {
			if (!gp?.connected) continue;
			seen.add(gp.index);
			let k = known.get(gp.index);
			if (!k) {
				k = { instanceId: nextInstance++, axes: new Map(), buttons: new Map(), timestamp: -1 };
				known.set(gp.index, k);
				SDL.joystickAdded({
					instanceId: k.instanceId,
					name: String(gp.id ?? ""),
					isGameController: gp.mapping === "standard",
				});
			}
			if (gp.mapping !== "standard" || gp.timestamp === k.timestamp) continue;
			k.timestamp = gp.timestamp;
			const axis = (name, value) => {
				const id = SDL[name];
				if (k.axes.get(id) === value) return; // SDL drops unchanged axis values
				k.axes.set(id, value);
				SDL.controllerAxis(k.instanceId, id, value);
			};
			for (const [i, name] of AXES.entries()) axis(name, axisValue(gp.axes?.[i]));
			for (const [i, name] of TRIGGERS) axis(name, gp.buttons?.[i]?.pressed ? 32767 : 0);
			for (const [i, name] of BUTTONS) {
				const pressed = Boolean(gp.buttons?.[i]?.pressed);
				const id = SDL[name];
				if ((k.buttons.get(id) ?? false) === pressed) continue;
				k.buttons.set(id, pressed);
				SDL.controllerButton(k.instanceId, id, pressed);
			}
		}
		for (const [index, k] of known) {
			if (seen.has(index)) continue;
			known.delete(index);
			SDL.joystickRemoved(k.instanceId);
		}
	};
}
