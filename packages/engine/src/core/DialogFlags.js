// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GameControlDefs.h
// Purpose: Dialog and world-script gating flags.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// The complete dialog-flag block of GameControlDefs.h:9–17, bit-exact and in
// upstream order (w10 GS-8: the header used to under-claim 60% and cite
// GameControl.h, and the block comment said :10–17).

export const DF_IN_DIALOG = 1;
export const DF_TALKCOUNT = 2;
export const DF_UNBREAKABLE = 4;
export const DF_FREEZE_SCRIPTS = 8;
export const DF_INTERACT = 16;
export const DF_IN_CONTAINER = 32;
export const DF_OPENCONTINUEWINDOW = 64;
export const DF_OPENENDWINDOW = 128;
export const DF_POSTPONE_SCRIPTS = 256;
