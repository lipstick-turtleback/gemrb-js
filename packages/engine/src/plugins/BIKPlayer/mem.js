// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/mem.cpp
// Purpose: mem implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/mem.cpp (wave 13, row S1-08) —
// libavutil's default allocator as used by the Bink decoder.
//
// Stage: av_malloc / av_free / av_freep, the `size > INT_MAX - 16 || !size`
// refusal (mem.cpp:21) and the aligned-allocation contract. Every internal
// buffer of fft.cpp / rdft.cpp / dct.cpp / BIKPlayer.cpp that upstream gets
// from av_malloc goes through here, so the port has one place that knows what
// the decoder allocated.
//
// Deviations (all forced by the JS memory model, none change behavior):
//  1. A `void*` becomes a typed array. Upstream callers write
//     `(FFTComplex*) av_malloc(n * sizeof(FFTComplex))`; here the element type
//     IS the cast, so `av_malloc(2 * n, Float32Array)` allocates n complex
//     samples (2 floats each) and `av_malloc(n, Uint8Array)` is the plain plan
//     of mem.cpp's byte count. The returned length is the element count.
//  2. The 16-byte alignment (posix_memalign / malloc+16, mem.cpp:24–37) has no
//     JS equivalent — typed arrays are never SIMD-loaded here, so alignment is
//     unobservable. Nothing in the port depends on it.
//  3. `av_freep(void** arg)` needs a pointer to a field; JS passes the holder
//     object and the field name instead.
//  4. Port addition (AGENTS.md rules 12/21): a WeakMap ledger counts live
//     allocations and bytes. C leaks invisibly; the ledger makes a decoder that
//     forgot to release its buffers fail a test instead of growing RSS. The map
//     is keyed on the returned buffer, so an entry dies with its buffer — the
//     bookkeeping itself is bounded by the number of live allocations.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

/** INT_MAX - 16 (mem.cpp:21) — the largest byte count av_malloc accepts. */
export const AV_MALLOC_MAX = 0x7fffffff - 16;

/** Live buffers: bytes per buffer (mem.cpp keeps no such record; see note 4). */
const allocations = new WeakMap();
let liveCount = 0;
let liveBytes = 0;
let totalAllocs = 0;
let totalFrees = 0;

/**
 * av_malloc (mem.cpp:18–42). `size` is the element count of the returned typed
 * array — for the default Uint8Array that is exactly C's byte count. Returns
 * NULL (here: null) for 0 and for the ambiguous huge sizes mem.cpp refuses; both
 * refusals are logged (port addition, rule 12).
 * @param {number} size element count
 * @param {Function} [Ctor] element type, standing in for the C cast
 * @returns {Uint8Array|Int16Array|Uint16Array|Int32Array|Uint32Array|Float32Array|null}
 */
export function av_malloc(size, Ctor = Uint8Array) {
	if (!size) {
		// mem.cpp:21 `!size` — C returns NULL silently; the caller's `if (!p)`
		// is the only trace. Log it: a zero-sized decode buffer is a bug.
		Log(LogLevel.ERROR, "BIKPlayer", "av_malloc(0): refusing a zero-sized allocation");
		return null;
	}
	if (size > AV_MALLOC_MAX) {
		// mem.cpp:21 `size > (INT_MAX - 16)`
		Log(LogLevel.ERROR, "BIKPlayer", `av_malloc(${size}): larger than INT_MAX - 16`);
		return null;
	}
	const ptr = new Ctor(size);
	allocations.set(ptr, ptr.byteLength);
	liveCount++;
	liveBytes += ptr.byteLength;
	totalAllocs++;
	return ptr;
}

/**
 * av_free (mem.cpp:45–55). Freeing NULL is a documented no-op upstream
 * (`if (ptr)`), so it is not a failure and logs nothing. Freeing a buffer this
 * module never handed out is a port-level error: logged, then ignored (JS has no
 * allocator to hand it back to).
 * @param {object|null|undefined} ptr
 */
export function av_free(ptr) {
	if (!ptr) return;
	const bytes = allocations.get(ptr);
	if (bytes === undefined) {
		Log(
			LogLevel.WARNING,
			"BIKPlayer",
			"av_free: buffer was not allocated by av_malloc (or was already freed)",
		);
		return;
	}
	allocations.delete(ptr);
	liveCount--;
	liveBytes -= bytes;
	totalFrees++;
}

/**
 * av_freep (mem.cpp:58–62) — free and null the field. Upstream takes
 * `void** arg`; JS passes the holder and the property name (deviation 3).
 * The field is nulled even when it already was null, exactly as `*arg = NULL`.
 * @param {object} holder
 * @param {string} key
 */
export function av_freep(holder, key) {
	if (!holder || typeof holder !== "object") {
		Log(LogLevel.WARNING, "BIKPlayer", `av_freep: no holder for '${key}'`);
		return;
	}
	av_free(holder[key]);
	holder[key] = null;
}

/**
 * The allocation counters (port addition, note 4). `liveBytes` returning to 0
 * after a player is stopped proves the decoder released every buffer it took.
 */
export function avMemStats() {
	return { liveCount, liveBytes, totalAllocs, totalFrees };
}

/** Reset the counters without touching live buffers (test helper). */
export function avMemReset() {
	liveCount = 0;
	liveBytes = 0;
	totalAllocs = 0;
	totalFrees = 0;
}
