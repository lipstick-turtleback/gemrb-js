// r2055 — one text-encoding law (Interface::LoadEncoding).
//
// Two parallel rules had grown in the port: boot froze `gameEncoding` from a `gameType ===
// "bg2ee"` guess (so every other EE game — bgee/iwdee/pstee — read its text as windows-1252),
// and the TLK cache decided the charset from the *path* it found dialog.tlk at. Upstream has
// one struct: `Interface::TLKEncoding`, filled by LoadEncoding — EEs by game-type suffix
// (Interface.cpp:1608–1612), classic games from their `config.Encoding` INI (:1616–1629),
// otherwise EncodingStruct's ISO-8859-1 default (StringConversion.h:13–18). Both homes now ask
// that law.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import {
	canonicalDecoderLabel,
	stringFromEncodedData,
	tlkStringFromString,
} from "@gemrb-js/formats/core/Strings/StringConversion.js";
import { buildTlk } from "@gemrb-js/formats/testing/fixtures";
import { bootEngine, textEncodingLabelFor } from "../src/boot.js";
import { getString, getTLKEncoding, loadEncoding } from "../src/core/Interface.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** "Grüße" — one non-ASCII capital, in both charsets the games use. */
const TEXT = "Grüße";
const CP1252 = Uint8Array.from([0x47, 0x72, 0xfc, 0xdf, 0x65]);

test("EUCKR (GemRB's korean.ini name) decodes — the WHATWG label is euc-kr", () => {
	// unhardcoded/shared/korean.ini: `TLKEncoding = EUCKR`. TextDecoder has no "EUCKR" label,
	// so before r2055 every Korean install decoded to an empty string (StringConversion.js).
	assert.equal(stringFromEncodedData(Uint8Array.from([0xc7, 0xd1]), "EUCKR"), "한");
	// The other table names are already WHATWG labels.
	assert.equal(stringFromEncodedData(Uint8Array.from([0xb0, 0xa1]), "GBK"), "啊");
	assert.equal(stringFromEncodedData(Uint8Array.from([0x82, 0xa0]), "SJIS"), "あ");
	// An iconv-only name is a logged refusal that still reads (rule 12), not an empty string.
	assert.equal(stringFromEncodedData(Uint8Array.from([0x41]), "not-a-charset"), "A");
});

test("LoadEncoding is UTF-8 for every EE game type, not just bg2ee (:1608–1612)", () => {
	for (const gameType of ["bg2ee", "bgee", "iwdee", "pstee"]) {
		assert.equal(loadEncoding({ config: { GameType: gameType }, gamedata: null }), true);
		assert.equal(getTLKEncoding().encoding, "UTF-8");
		assert.equal(getTLKEncoding().multibyte, true);
	}
});

/**
 * Boot one game type over a dialog.tlk with the given bytes and read the text entry.
 * Strref 0 carries no text (TLKImporter::GetString treats ref 0 as empty unless
 * ALLOW_ZERO, :356–362), so the fixture puts the probe string at index 1.
 */
async function bootAndRead(gameType, textBytes, extraConfig = {}) {
	const filesystem = new MemoryFilesystem()
		.addFile(
			"dialog.tlk",
			buildTlk({ strings: [{ text: "" }, { text: "" }], encode: () => textBytes }),
		)
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n");
	await bootEngine({
		filesystem,
		config: { gameType, ...extraConfig },
		logger: quiet,
	});
	// core->GetString(strref, flags) — the seam boot filled from this filesystem's dialog.tlk.
	return getString(1, 0);
}

test("a BG2:EE boot decodes its dialog.tlk as UTF-8 wherever the file sits", async () => {
	assert.equal(await bootAndRead("bg2ee", new TextEncoder().encode(TEXT)), TEXT);
});

test("every EE type is UTF-8, not just bg2ee — the suffix is the law", () => {
	// The label the TLK cache and every importer receive. Before r2055 boot froze it from
	// `gameType === "bg2ee"`, so an IWD:EE/PST:EE install would have read "GrÃ¼ÃŸe".
	for (const gameType of ["bg2ee", "bgee", "iwdee", "pstee"]) {
		assert.equal(textEncodingLabelFor(gameType), "UTF-8", gameType);
	}
	// Classic types keep the classic charset, taken from their `config.Encoding` table.
	assert.equal(textEncodingLabelFor("bg2"), "ISO-8859-1");
	assert.equal(textEncodingLabelFor("bg2", "default"), "ISO-8859-1");
	assert.equal(textEncodingLabelFor("pst", "korean"), "EUCKR");
	assert.equal(textEncodingLabelFor("iwd2", "japanese"), "SJIS");
	// A table the vendored set does not carry falls back to the classic default (the same
	// answer LoadEncoding's silent false leaves, :1620–1622).
	assert.equal(textEncodingLabelFor("bg2", "no-such-table"), "ISO-8859-1");
});

test("a classic boot keeps the classic charset", async () => {
	assert.equal(await bootAndRead("bg2", CP1252), TEXT);
});

test("a named classic encoding table decides the charset (korean.ini -> EUCKR)", async () => {
	// `unhardcoded/shared/korean.ini` is the table LoadEncoding would open for Encoding =
	// korean; the cache honours it without needing GameData to exist first.
	assert.equal(
		await bootAndRead("bg2", Uint8Array.from([0xc7, 0xd1]), { Encoding: "korean" }),
		"한",
	);
});

test("the write side decodes by the same canonical label as the read side (r2059)", () => {
	// A regression the classic data gate caught: after r2055 a classic install writes with
	// `ISO-8859-1`, but RecodedStringFromString only knew the literal "windows-1252" spelling
	// and fell into the mod-256 latin-1 projection — 'œ' (U+0153) became 0x53 'S' and '—'
	// (U+2014) became 0x14, so a saved biography read back as "CSur \x14 from Athkatla".
	// StringConversion.cpp:94–124 hands every encoding to iconv, so what one label decodes,
	// the same label must encode: TextDecoder's canonical name is the single law.
	assert.equal(canonicalDecoderLabel("ISO-8859-1"), "windows-1252");
	assert.equal(canonicalDecoderLabel("latin1"), "windows-1252");
	assert.equal(canonicalDecoderLabel("windows-1252"), "windows-1252");
	assert.equal(canonicalDecoderLabel("UTF-8"), "utf-8");

	const text = "Cœur — from Athkatla";
	for (const label of ["ISO-8859-1", "latin1", "windows-1252"]) {
		const encoded = { encoding: label, multibyte: false };
		const bytes = tlkStringFromString(text, encoded);
		assert.equal(stringFromEncodedData(bytes, label), text, label);
	}
	// An encoding the platform has no table for still projects (logged once, rule 12) —
	// the refusal must stay visible, not become a silent cp1252 guess.
	assert.equal(canonicalDecoderLabel("not-a-charset"), "not-a-charset");
});
