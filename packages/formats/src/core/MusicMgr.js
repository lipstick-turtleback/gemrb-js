// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/MusicMgr.h
// Purpose: MusicMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/MusicMgr.h (round 379, wave 8).
//
// Abstract playlist music manager (the host audio adapter fulfills it). The
// contract is the playlist lifecycle: init/open/switch/play/end plus the
// playing-state queries.

import { Plugin } from "./Plugin.js";

/** MusicMgr (MusicMgr.h:14–33). */
export class MusicMgr extends Plugin {
	/** End (MusicMgr.h:17) — end the current playlist execution. */
	end() {
		throw new Error("MusicMgr.end is abstract — a concrete plugin must override it");
	}

	/** HardEnd (MusicMgr.h:18). */
	hardEnd() {
		throw new Error("MusicMgr.hardEnd is abstract — a concrete plugin must override it");
	}

	/** Start (MusicMgr.h:20) — start playlist music execution. */
	start() {
		throw new Error("MusicMgr.start is abstract — a concrete plugin must override it");
	}

	/** Init (MusicMgr.h:22) — initialize the playlist manager. */
	init() {
		throw new Error("MusicMgr.init is abstract — a concrete plugin must override it");
	}

	/** OpenPlaylist (MusicMgr.h:24) — load a playlist for playing. */
	openPlaylist(_name) {
		throw new Error("MusicMgr.openPlaylist is abstract — a concrete plugin must override it");
	}

	/** SwitchPlayList (MusicMgr.h:26) — switch while playing; nonzero on error. */
	switchPlayList(_name, _hard) {
		throw new Error("MusicMgr.switchPlayList is abstract — a concrete plugin must override it");
	}

	/** PlayNext (MusicMgr.h:28) — play the next entry. */
	playNext() {
		throw new Error("MusicMgr.playNext is abstract — a concrete plugin must override it");
	}

	/** IsPlaying (MusicMgr.h:30). */
	isPlaying() {
		throw new Error("MusicMgr.isPlaying is abstract — a concrete plugin must override it");
	}

	/** IsCurrentPlayList (MusicMgr.h:32). */
	isCurrentPlayList(_name) {
		throw new Error("MusicMgr.isCurrentPlayList is abstract — a concrete plugin must override it");
	}
}
