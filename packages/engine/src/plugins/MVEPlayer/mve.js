// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MVEPlayer/mve.h
// Purpose: mve declarations for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/MVEPlayer/mve.h (wave-13 S1-08). Every name is the
// upstream #define, unchanged; the numbers are the wire format, so none of them
// may be adjusted. mve.h is pure declarations, so this module is too.

/** mve.h:10 — every MVE palette is 256 entries. */
export const MVE_PALETTE_COUNT = 256;

/** mve.h:12 — the only audio stream the player feeds (MVEPlayer.cpp:362). */
export const MVE_DEFAULT_AUDIO_STREAM = 0x01;

/* MVE chunk types (mve.h:15–20). */
export const MVE_CHUNK_INIT_AUDIO = 0x0000;
export const MVE_CHUNK_AUDIO_ONLY = 0x0001;
export const MVE_CHUNK_INIT_VIDEO = 0x0002;
export const MVE_CHUNK_VIDEO = 0x0003;
export const MVE_CHUNK_SHUTDOWN = 0x0004;
export const MVE_CHUNK_END = 0x0005;

/* MVE segment opcodes (mve.h:23–36). These are the low nibble/high nibble
 * values the code map carries and the segment types ProcessSegment switches on
 * (MVEPlayer.cpp:255–299). */
export const MVE_OC_END_OF_STREAM = 0x00;
export const MVE_OC_END_OF_CHUNK = 0x01;
export const MVE_OC_CREATE_TIMER = 0x02;
export const MVE_OC_AUDIO_BUFFERS = 0x03;
export const MVE_OC_PLAY_AUDIO = 0x04;
export const MVE_OC_VIDEO_BUFFERS = 0x05;
export const MVE_OC_PLAY_VIDEO = 0x07;
export const MVE_OC_AUDIO_DATA = 0x08;
export const MVE_OC_AUDIO_SILENCE = 0x09;
export const MVE_OC_VIDEO_MODE = 0x0a;
export const MVE_OC_PALETTE = 0x0c;
export const MVE_OC_PALETTE_COMPRESSED = 0x0d;
export const MVE_OC_CODE_MAP = 0x0f;
export const MVE_OC_VIDEO_DATA = 0x11;

/* Audio flags (mve.h:39–41), read in InitializeAudio (MVEPlayer.cpp:114–145). */
export const MVE_AUDIO_STEREO = 0x0001;
export const MVE_AUDIO_16BIT = 0x0002;
export const MVE_AUDIO_COMPRESSED = 0x0004;

/* Video flags (mve.h:44), read in RenderFrame (MVEPlayer.cpp:419). */
export const MVE_VIDEO_DELTA_FRAME = 0x0001;
