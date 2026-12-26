// SDL in a web page: a canvas for its window, Web Audio for its sound, and the page's events for its input.
// SPDX-License-Identifier: Zlib
export { createSDLAudio, DEFAULT_MASTER_VOLUME, SDL_AUDIO_RATE } from "./audio.js";
export {
	canHoldEscape,
	canvasMouseCapture,
	fitCanvasToStage,
	setCanvasFullscreen,
} from "./canvas.js";
export { loadFontFace } from "./font-face.js";
export { createGamepadPump } from "./gamepad.js";
export { createSDLInput } from "./input.js";
export { createCanvasSDL, measureRefreshRate } from "./video.js";
