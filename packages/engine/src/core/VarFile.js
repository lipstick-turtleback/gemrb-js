// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Interface.cpp (var.var initial values)
// Purpose: var.var variable-file decode.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
import { BinaryFormatError } from "@gemrb-js/formats/core/errors.js";

/**
 * VAR (script variable definitions) parser — a flat sequence of 44-byte records
 * (scope[8] + name[32] + value dword). Interface.cpp:1869–1883 reads a
 * 40-byte text block followed by a dword. This structural decoder retains the
 * first record; LoadInitialValues skips it when applying values.
 */

export const VAR_RECORD_SIZE = 44;

function readFixed(dv, offset, n) {
	let s = "";
	for (let i = 0; i < n; i++) {
		const c = dv.getUint8(offset + i);
		if (c === 0) break;
		s += String.fromCharCode(c);
	}
	return s.trim();
}

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {{name, variables: {scope: string, name: string, value: number}[]}}
 */
export function parseVar(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength % VAR_RECORD_SIZE !== 0) {
		throw new BinaryFormatError(
			`VAR ${name}: byte length ${dv.byteLength} is not a multiple of ${VAR_RECORD_SIZE}`,
			{ name },
		);
	}
	const variables = [];
	for (let o = 0; o + VAR_RECORD_SIZE <= dv.byteLength; o += VAR_RECORD_SIZE) {
		variables.push({
			scope: readFixed(dv, o, 8),
			name: readFixed(dv, o + 8, 32),
			value: dv.getUint32(o + 40, true),
		});
	}
	return { name, variables };
}
