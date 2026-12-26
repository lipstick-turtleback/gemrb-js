// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: core/Video/Video.h:206 — the driver that the whole engine draws with. It has a module of its own, so that a reader
// of pictures can ask for it without loading the driver's base class. Video.js offers both names as before.

/**
 * VideoDriver (Video.h:206, assigned in Interface.cpp:1086) — the engine-wide video driver.
 * An ES live binding: importers read the current driver; the host installs it with
 * setVideoDriver once its platform driver exists (after boot).
 * @type {import("@gemrb-js/engine/core/Video/Video.js").Video|null}
 */
export let VideoDriver = null;

/** Install the engine-wide video driver (Interface.cpp:1086). */
export function setVideoDriver(video) {
	VideoDriver = video;
}
