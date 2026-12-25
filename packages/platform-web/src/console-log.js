// Where the adapters' lines go when the host gives no hook of its own.
// SPDX-License-Identifier: GPL-2.0-or-later

/** Warnings and errors only: a missed probe at debug level is no news on a console. */
export function consoleLog(level, message, data) {
	if (level !== "warning" && level !== "error") return;
	const write = level === "error" ? console.error : console.warn;
	write(`grb: ${message}`, ...(data === undefined ? [] : [data]));
}
