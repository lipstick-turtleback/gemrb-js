// GemRB port metadata (generated)
// Upstream: includes/ie_cursors.h
// Purpose: ie_cursors declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 transcription of GemRB includes/ie_cursors.h (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later

export const IE_CURSOR = Object.freeze({
	// IE specific cursor types
	IE_CURSOR_INVALID: -1,
	IE_CURSOR_NORMAL: 0,
	IE_CURSOR_PRESSED: 1,
	IE_CURSOR_TAKE: 2, //over pile type containers
	IE_CURSOR_WALK: 4,
	IE_CURSOR_BLOCKED: 6,
	IE_CURSOR_USE: 8, //never hardcoded
	IE_CURSOR_WAIT: 10, //hourglass
	IE_CURSOR_ATTACK: 12,
	IE_CURSOR_SWAP: 14, //dragging portraits
	IE_CURSOR_DEFEND: 16,
	IE_CURSOR_TALK: 18,
	IE_CURSOR_CAST: 20, //targeting with non weapon
	IE_CURSOR_INFO: 22, //never hardcoded
	IE_CURSOR_LOCK: 24, //locked door
	IE_CURSOR_LOCK2: 26, //locked container
	IE_CURSOR_STAIR: 28, //never hardcoded
	IE_CURSOR_DOOR: 30, //doors
	IE_CURSOR_CHEST: 32,
	IE_CURSOR_TRAVEL: 34,
	IE_CURSOR_STEALTH: 36,
	IE_CURSOR_TRAP: 38,
	IE_CURSOR_PICK: 40, //pickpocket
	IE_CURSOR_PASS: 42, //never hardcoded
	IE_CURSOR_GRAB: 44,
	IE_CURSOR_WAY: 46, //waypoint (not in PST)
	IE_CURSOR_INFO2: 46, //PST
	IE_CURSOR_PORTAL: 48, //PST
	IE_CURSOR_STAIR2: 50, //PST
	IE_CURSOR_EXTRA: 52, //PST
	IE_CURSOR_MASK: 127,
	IE_CURSOR_GRAY: 128,
});
