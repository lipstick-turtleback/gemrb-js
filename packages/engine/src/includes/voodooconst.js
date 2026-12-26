// GemRB port metadata (generated)
// Upstream: includes/voodooconst.h
// Purpose: voodooconst declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB includes/voodooconst.h (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
// Constants of dubious nature (upstream FIXME: THIS FILE SHOULD NOT NEED TO EXIST).
// Existence delay: stat delaying char quips; BG1 default 300 = avg 20s (the
// 75-per-5s estimate table is upstream's). Visual range moved to Interface /
// Scriptable.h (VOODOO_VISUAL_RANGE); dialog range was configurable only in IWDs.

export const VOODOO_EXISTENCE_DELAY_DEFAULT = 300;
export const VOODOO_DIALOG_RANGE = 15;
