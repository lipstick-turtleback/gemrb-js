// SDL_error — SDL_SetError / SDL_GetError / SDL_ClearError. SDL keeps one error
// string per thread; JS has one thread, so one module-level string.
// Port addition (grb-js no-silent-failures rule): every SDL_SetError also reaches an
// injectable log hook, so a failed call is visible even when the caller ignores it.
// SPDX-License-Identifier: GPL-2.0-or-later

let lastError = "";
let logHook = null;

/** Install the error log hook (`(message) => void`), or null to disable. */
export function setErrorLogHook(fn) {
	logHook = typeof fn === "function" ? fn : null;
}

/** SDL_SetError — always returns -1, like SDL. */
export function SDL_SetError(message) {
	lastError = String(message);
	logHook?.(lastError);
	return -1;
}

/** SDL_GetError */
export const SDL_GetError = () => lastError;

/** SDL_ClearError */
export function SDL_ClearError() {
	lastError = "";
}

/** SDL_Unsupported */
export const SDL_Unsupported = (what = "That operation") =>
	SDL_SetError(`${what} is not supported`);
