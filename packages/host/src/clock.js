// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * The one clock of a game. GemRB computes the date of a timer from GetMilliseconds (Timer.h:26–29) and looks
 * for the timers that are due with the same clock, so everything takes the time from here. It stands still
 * while the host waits for files.
 */
export function createGameClock(read = () => Date.now()) {
	let stoppedAt = null;
	let missed = 0;
	return {
		now: () => (stoppedAt ?? read()) - missed,
		stop() {
			stoppedAt ??= read();
		},
		go() {
			if (stoppedAt !== null) missed += read() - stoppedAt;
			stoppedAt = null;
		},
	};
}
