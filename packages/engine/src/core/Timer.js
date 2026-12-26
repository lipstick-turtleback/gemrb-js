// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Timer.h
// Purpose: Timer declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Timer.h (round 383, wave 8).
//
// A repeating/one-shot timer. Update(time) fires the handler when the fire
// date is reached; repeats=-1 repeats forever, >0 counts down, 0 fires once
// then invalidates. SetInterval shifts the fire date by the interval delta.
//
// Deviation: GetMilliseconds (globals.h:161) is platform time, injected here
// as the getMilliseconds argument (defaults to Date.now); Update takes the
// current time explicitly, exactly upstream.

/** Timer (Timer.h:14–78). */
export class Timer {
	constructor(interval, handler, repeats = -1, getMilliseconds = () => Date.now()) {
		this.getMilliseconds = getMilliseconds;
		this.action = handler; // Timer.h:22
		this.repeats = repeats; // Timer.h:23
		this.valid = true; // Timer.h:35
		this.interval = interval; // Timer.h:36
		this.nextFireDate(); // Timer.h:37
	}

	/** NextFireDate (Timer.h:26–29). */
	nextFireDate() {
		this.fireDate = this.getMilliseconds() + this.interval;
	}

	/** SetInterval (Timer.h:45–49) — shift the fire date by the delta. */
	setInterval(i) {
		this.fireDate += i - this.interval;
		this.interval = i;
	}

	/** Update (Timer.h:51–64). */
	update(time) {
		if (this.fireDate <= time) {
			this.action();
			if (this.repeats !== 0) {
				if (this.repeats > 0) this.repeats--;
				this.nextFireDate();
			} else {
				this.invalidate();
			}
		}
	}

	/** Invalidate (Timer.h:66–70). */
	invalidate() {
		this.valid = false;
		this.action = null;
	}

	/** IsRunning (Timer.h:72–75). */
	isRunning() {
		return this.valid;
	}
}
