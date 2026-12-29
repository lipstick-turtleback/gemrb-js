// SDL_events / SDL_keycode / SDL_mouse — the SDL2 input constants GemRB's
// SDLVideo::ProcessEvent switches on (SDL_events.h, SDL_keycode.h, SDL_scancode.h,
// SDL_mouse.h values). Events are plain objects shaped like the C union members the
// driver reads: event.type, event.key.keysym.{sym,scancode,mod}, event.motion.{x,y},
// event.button.{button,x,y,which,clicks},
// event.wheel.{x,y,preciseX,preciseY,direction,which}, event.text.text,
// event.window.event.
// SPDX-License-Identifier: Zlib

// SDL_EventType
export const SDL_QUIT = 0x100;
export const SDL_APP_DIDENTERFOREGROUND = 0x106;
export const SDL_WINDOWEVENT = 0x200;
export const SDL_KEYDOWN = 0x300;
export const SDL_KEYUP = 0x301;
export const SDL_TEXTINPUT = 0x303;
export const SDL_MOUSEMOTION = 0x400;
export const SDL_MOUSEBUTTONDOWN = 0x401;
export const SDL_MOUSEBUTTONUP = 0x402;
export const SDL_MOUSEWHEEL = 0x403;
export const SDL_CONTROLLERAXISMOTION = 0x650;
export const SDL_CONTROLLERBUTTONDOWN = 0x651;
export const SDL_CONTROLLERBUTTONUP = 0x652;
export const SDL_CONTROLLERDEVICEADDED = 0x653;
export const SDL_CONTROLLERDEVICEREMOVED = 0x654;
export const SDL_FINGERDOWN = 0x700;
export const SDL_FINGERUP = 0x701;
export const SDL_FINGERMOTION = 0x702;
export const SDL_DOLLARGESTURE = 0x800;
export const SDL_MULTIGESTURE = 0x802;
export const SDL_RENDER_TARGETS_RESET = 0x2000;
export const SDL_RENDER_DEVICE_RESET = 0x2001;

// SDL_GameControllerAxis (SDL_gamecontroller.h) — stable SDL2 ABI values
export const SDL_CONTROLLER_AXIS_LEFTX = 0;
export const SDL_CONTROLLER_AXIS_LEFTY = 1;
export const SDL_CONTROLLER_AXIS_RIGHTX = 2;
export const SDL_CONTROLLER_AXIS_RIGHTY = 3;
export const SDL_CONTROLLER_AXIS_TRIGGERLEFT = 4;
export const SDL_CONTROLLER_AXIS_TRIGGERRIGHT = 5;
export const SDL_CONTROLLER_AXIS_MAX = 6;

// SDL_GameControllerButton (SDL_gamecontroller.h) — same numbering as EventMgr's ControllerButton
export const SDL_CONTROLLER_BUTTON_A = 0;
export const SDL_CONTROLLER_BUTTON_B = 1;
export const SDL_CONTROLLER_BUTTON_X = 2;
export const SDL_CONTROLLER_BUTTON_Y = 3;
export const SDL_CONTROLLER_BUTTON_BACK = 4;
export const SDL_CONTROLLER_BUTTON_GUIDE = 5;
export const SDL_CONTROLLER_BUTTON_START = 6;
export const SDL_CONTROLLER_BUTTON_LEFTSTICK = 7;
export const SDL_CONTROLLER_BUTTON_RIGHTSTICK = 8;
export const SDL_CONTROLLER_BUTTON_LEFTSHOULDER = 9;
export const SDL_CONTROLLER_BUTTON_RIGHTSHOULDER = 10;
export const SDL_CONTROLLER_BUTTON_DPAD_UP = 11;
export const SDL_CONTROLLER_BUTTON_DPAD_DOWN = 12;
export const SDL_CONTROLLER_BUTTON_DPAD_LEFT = 13;
export const SDL_CONTROLLER_BUTTON_DPAD_RIGHT = 14;
/** SDL_CONTROLLER_BUTTON_MAX (SDL 2.0.14+: MISC1, PADDLE1–4, TOUCHPAD follow DPAD_RIGHT) */
export const SDL_CONTROLLER_BUTTON_MAX = 21;

// SDL_WindowEventID
export const SDL_WINDOWEVENT_SIZE_CHANGED = 6;
export const SDL_WINDOWEVENT_MINIMIZED = 7;
export const SDL_WINDOWEVENT_RESTORED = 9;
export const SDL_WINDOWEVENT_ENTER = 10;
export const SDL_WINDOWEVENT_LEAVE = 11;
export const SDL_WINDOWEVENT_FOCUS_GAINED = 12;
export const SDL_WINDOWEVENT_FOCUS_LOST = 13;

/** SDL_events.c: the queue never holds more than this many events. */
export const SDL_MAX_QUEUED_EVENTS = 65535;

// SDL_MouseWheelDirection
export const SDL_MOUSEWHEEL_NORMAL = 0;
export const SDL_MOUSEWHEEL_FLIPPED = 1;

// SDL_mouse.h
export const SDL_BUTTON_LEFT = 1;
export const SDL_BUTTON_MIDDLE = 2;
export const SDL_BUTTON_RIGHT = 3;
/** SDL_BUTTON(X) */
export const SDL_BUTTON = (x) => 1 << (x - 1);
export const SDL_TOUCH_MOUSEID = 0xffffffff;

// SDL_Keymod
export const KMOD_NONE = 0x0000;
export const KMOD_LSHIFT = 0x0001;
export const KMOD_RSHIFT = 0x0002;
export const KMOD_LCTRL = 0x0040;
export const KMOD_RCTRL = 0x0080;
export const KMOD_LALT = 0x0100;
export const KMOD_RALT = 0x0200;
export const KMOD_LGUI = 0x0400;
export const KMOD_RGUI = 0x0800;
export const KMOD_NUM = 0x1000;
export const KMOD_CAPS = 0x2000;
export const KMOD_MODE = 0x4000;
export const KMOD_SCROLL = 0x8000;
export const KMOD_SHIFT = KMOD_LSHIFT | KMOD_RSHIFT;
export const KMOD_CTRL = KMOD_LCTRL | KMOD_RCTRL;
export const KMOD_ALT = KMOD_LALT | KMOD_RALT;
export const KMOD_GUI = KMOD_LGUI | KMOD_RGUI;

/** SDL_NUM_SCANCODES — the size of SDL_GetKeyboardState's array (SDL_scancode.h). */
export const SDL_NUM_SCANCODES = 512;

/** SDLK_SCANCODE_MASK / SDL_SCANCODE_TO_KEYCODE */
export const SDLK_SCANCODE_MASK = 1 << 30;
export const SDL_SCANCODE_TO_KEYCODE = (sc) => (sc | SDLK_SCANCODE_MASK) >>> 0;

// SDL_Scancode (USB HID usage ids) for the keys the driver names
export const SDL_SCANCODE = Object.freeze({
	A: 4,
	Z: 29,
	N1: 30,
	N9: 38,
	N0: 39,
	RETURN: 40,
	ESCAPE: 41,
	BACKSPACE: 42,
	TAB: 43,
	SPACE: 44,
	CAPSLOCK: 57,
	F1: 58,
	F12: 69,
	PRINTSCREEN: 70,
	SCROLLLOCK: 71,
	PAUSE: 72,
	INSERT: 73,
	HOME: 74,
	PAGEUP: 75,
	DELETE: 76,
	END: 77,
	PAGEDOWN: 78,
	RIGHT: 79,
	LEFT: 80,
	DOWN: 81,
	UP: 82,
	NUMLOCK: 83,
	KP_DIVIDE: 84,
	KP_MULTIPLY: 85,
	KP_MINUS: 86,
	KP_PLUS: 87,
	KP_ENTER: 88,
	KP_1: 89,
	KP_9: 97,
	KP_0: 98,
	KP_PERIOD: 99,
	NONUSBACKSLASH: 100,
	APPLICATION: 101,
	KP_EQUALS: 103,
	F13: 104,
	F24: 115,
	INTERNATIONAL1: 135,
	INTERNATIONAL3: 137,
	LCTRL: 224,
	LSHIFT: 225,
	LALT: 226,
	LGUI: 227,
	RCTRL: 228,
	RSHIFT: 229,
	RALT: 230,
	RGUI: 231,
});

const S = SDL_SCANCODE;
const K = SDL_SCANCODE_TO_KEYCODE;
// SDL_KeyCode — ASCII keys are their character code; the rest carry the scancode mask
export const SDLK_UNKNOWN = 0;
export const SDLK_RETURN = 13;
export const SDLK_ESCAPE = 27;
export const SDLK_BACKSPACE = 8;
export const SDLK_TAB = 9;
export const SDLK_SPACE = 32;
export const SDLK_EXCLAIM = 33;
export const SDLK_QUOTEDBL = 34;
export const SDLK_HASH = 35;
export const SDLK_PERCENT = 37;
export const SDLK_DOLLAR = 36;
export const SDLK_AMPERSAND = 38;
export const SDLK_QUOTE = 39;
export const SDLK_LEFTPAREN = 40;
export const SDLK_RIGHTPAREN = 41;
export const SDLK_ASTERISK = 42;
export const SDLK_PLUS = 43;
export const SDLK_COMMA = 44;
export const SDLK_MINUS = 45;
export const SDLK_PERIOD = 46;
export const SDLK_SLASH = 47;
export const SDLK_0 = 48;
export const SDLK_1 = 49;
export const SDLK_2 = 50;
export const SDLK_3 = 51;
export const SDLK_4 = 52;
export const SDLK_5 = 53;
export const SDLK_6 = 54;
export const SDLK_7 = 55;
export const SDLK_8 = 56;
export const SDLK_9 = 57;
export const SDLK_COLON = 58;
export const SDLK_SEMICOLON = 59;
export const SDLK_LESS = 60;
export const SDLK_EQUALS = 61;
export const SDLK_GREATER = 62;
export const SDLK_QUESTION = 63;
export const SDLK_AT = 64;
export const SDLK_LEFTBRACKET = 91;
export const SDLK_BACKSLASH = 92;
export const SDLK_RIGHTBRACKET = 93;
export const SDLK_CARET = 94;
export const SDLK_UNDERSCORE = 95;
export const SDLK_BACKQUOTE = 96;
export const SDLK_a = 97;
export const SDLK_b = 98;
export const SDLK_c = 99;
export const SDLK_d = 100;
export const SDLK_e = 101;
export const SDLK_f = 102;
export const SDLK_g = 103;
export const SDLK_h = 104;
export const SDLK_i = 105;
export const SDLK_j = 106;
export const SDLK_k = 107;
export const SDLK_l = 108;
export const SDLK_m = 109;
export const SDLK_n = 110;
export const SDLK_o = 111;
export const SDLK_p = 112;
export const SDLK_q = 113;
export const SDLK_r = 114;
export const SDLK_s = 115;
export const SDLK_t = 116;
export const SDLK_u = 117;
export const SDLK_v = 118;
export const SDLK_w = 119;
export const SDLK_x = 120;
export const SDLK_y = 121;
export const SDLK_z = 122;
export const SDLK_DELETE = 127;
export const SDLK_CAPSLOCK = K(S.CAPSLOCK);
export const SDLK_F1 = K(S.F1);
export const SDLK_F2 = K(S.F1 + 1);
export const SDLK_F3 = K(S.F1 + 2);
export const SDLK_F4 = K(S.F1 + 3);
export const SDLK_F5 = K(S.F1 + 4);
export const SDLK_F6 = K(S.F1 + 5);
export const SDLK_F7 = K(S.F1 + 6);
export const SDLK_F8 = K(S.F1 + 7);
export const SDLK_F9 = K(S.F1 + 8);
export const SDLK_F10 = K(S.F1 + 9);
export const SDLK_F11 = K(S.F1 + 10);
export const SDLK_F12 = K(S.F1 + 11);
export const SDLK_SCROLLLOCK = K(S.SCROLLLOCK);
export const SDLK_PAUSE = K(S.PAUSE);
export const SDLK_INSERT = K(S.INSERT);
export const SDLK_HOME = K(S.HOME);
export const SDLK_PAGEUP = K(S.PAGEUP);
export const SDLK_END = K(S.END);
export const SDLK_PAGEDOWN = K(S.PAGEDOWN);
export const SDLK_RIGHT = K(S.RIGHT);
export const SDLK_LEFT = K(S.LEFT);
export const SDLK_DOWN = K(S.DOWN);
export const SDLK_UP = K(S.UP);
export const SDLK_NUMLOCKCLEAR = K(S.NUMLOCK);
export const SDLK_KP_DIVIDE = K(S.KP_DIVIDE);
export const SDLK_KP_MULTIPLY = K(S.KP_MULTIPLY);
export const SDLK_KP_MINUS = K(S.KP_MINUS);
export const SDLK_KP_PLUS = K(S.KP_PLUS);
export const SDLK_KP_ENTER = K(S.KP_ENTER);
export const SDLK_KP_1 = K(S.KP_1);
export const SDLK_KP_2 = K(S.KP_1 + 1);
export const SDLK_KP_3 = K(S.KP_1 + 2);
export const SDLK_KP_4 = K(S.KP_1 + 3);
export const SDLK_KP_5 = K(S.KP_1 + 4);
export const SDLK_KP_6 = K(S.KP_1 + 5);
export const SDLK_KP_7 = K(S.KP_1 + 6);
export const SDLK_KP_8 = K(S.KP_1 + 7);
export const SDLK_KP_9 = K(S.KP_1 + 8);
export const SDLK_KP_0 = K(S.KP_0);
export const SDLK_KP_PERIOD = K(S.KP_PERIOD);
export const SDLK_LCTRL = K(S.LCTRL);
export const SDLK_LSHIFT = K(S.LSHIFT);
export const SDLK_LALT = K(S.LALT);
export const SDLK_LGUI = K(S.LGUI);
export const SDLK_RCTRL = K(S.RCTRL);
export const SDLK_RSHIFT = K(S.RSHIFT);
export const SDLK_RALT = K(S.RALT);
export const SDLK_RGUI = K(S.RGUI);

/**
 * The US-layout default keymap (SDL_keyboard.c SDL_default_keymap) for the
 * scancodes above: letters/digits/punctuation are their unshifted ASCII keys.
 */
export function defaultKeyFromScancode(sc) {
	if (sc >= S.A && sc <= S.Z) return 97 + (sc - S.A);
	if (sc >= S.N1 && sc <= S.N9) return 49 + (sc - S.N1);
	if (sc === S.N0) return 48;
	const ascii = {
		[S.RETURN]: 13,
		[S.ESCAPE]: 27,
		[S.BACKSPACE]: 8,
		[S.TAB]: 9,
		[S.SPACE]: 32,
		[S.DELETE]: 127,
	};
	if (sc in ascii) return ascii[sc];
	const punct = {
		45: 45,
		46: 61,
		47: 91,
		48: 93,
		49: 92,
		51: 59,
		52: 39,
		53: 96,
		54: 44,
		55: 46,
		56: 47,
	};
	if (sc in punct) return punct[sc];
	return K(sc);
}
