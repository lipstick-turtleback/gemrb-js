// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Loader for the vendored GemRB upstream unit-test fixtures
 * (`_blobs_/gemrb-master/gemrb/tests/resources/`, GPL-2.0-or-later — same
 * license as this repo; provenance in fixtures/gemrb-oracle/README.md).
 * These let `node --test` replay GemRB's own C++ oracle suites
 * (tests/2DAImporter, tests/IDSImporter) against our parsers.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { decryptIfEncrypted } from "../../src/core/Streams/Encryption.js";

const WINDOWS_1252 = new TextDecoder("windows-1252", { fatal: false });
const DIR = path.join(import.meta.dirname, "..", "fixtures", "gemrb-oracle");

/** @param {string} name @returns {Promise<Uint8Array>} raw file bytes */
export function oracleBytes(name) {
	return readFile(path.join(DIR, name));
}

/**
 * @param {string} name
 * @returns {Promise<string>} file text after transparent XOR-decryption
 *   (mirrors GemRB's `DataStream::CheckEncrypted` in each importer's Open)
 */
export async function oracleText(name) {
	const bytes = await oracleBytes(name);
	return WINDOWS_1252.decode(decryptIfEncrypted(bytes));
}

/**
 * Both upstream parameterizations: the plain sample and its
 * `INSTANTIATE_TEST_SUITE_P(... Values(SAMPLE_FILE, ENC_SAMPLE_FILE))` twin.
 * @param {string} plain fixture name without extension (e.g. "sample")
 * @param {string} ext e.g. "2da" or "ids"
 * @returns {Promise<Array<{label: string, text: string}>>}
 */
export async function oracleVariants(plain, ext) {
	return [
		{ label: "plain", text: await oracleText(`${plain}.${ext}`) },
		{ label: "encrypted", text: await oracleText(`${plain}_encrypted.${ext}`) },
	];
}
