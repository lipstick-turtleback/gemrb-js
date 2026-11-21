// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { bootEngine } from "../src/boot.js";
import { BinaryFormatError } from "../src/core/errors.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { ieStrRef } from "../src/core/ie_types.js";
import { extToType } from "../src/core/Resources/resource-types.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { ByteWriter, writeFixed } from "../src/core/Streams/ByteWriter.js";
import { STRING_FLAGS } from "../src/core/StringMgr.js";
import { openBiographyWindow } from "../src/GUIScripts/GUIRECCommon.js";
import { createWindowFromChu, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";
import { parseSav, serializeSav } from "../src/plugins/SAVImporter/SAVImporter.js";
import { TLKImporter } from "../src/plugins/TLKImporter/TLKImporter.js";
import { TlkOverride } from "../src/plugins/TLKImporter/TlkOverride.js";

const END = 0xffffffff;
const SEGMENT = 524;
const encoder = new TextEncoder();

function header(version, count, start = 0) {
	const writer = new ByteWriter();
	writeFixed(writer, "TLK ", 4);
	return writer.u32(version).u32(0).u32(count).u32(start);
}

function classicTable(entries, segments) {
	const toh = header(0, entries.length);
	for (const [ref, offset] of entries) toh.u32(ref).pad(20).u32(offset);
	const tot = new Uint8Array(segments.length * SEGMENT);
	const data = new DataView(tot.buffer);
	for (const [i, { text, next = END }] of segments.entries()) {
		const start = i * SEGMENT;
		tot.set(text, start + 8);
		data.setUint32(start + 520, next, true);
	}
	return [toh.build(), tot];
}

function combinedTable(entries) {
	const start = 32;
	const toh = header(2, entries.length, start).pad(start - 20);
	let offset = entries.length * 8;
	const chunks = [];
	for (const [ref, text] of entries) {
		const encoded = encoder.encode(text);
		toh.u32(ref).u32(offset);
		chunks.push(encoded);
		offset += encoded.length + 1;
	}
	for (const chunk of chunks) toh.bytes(chunk).u8(0);
	return toh.build();
}

test("Classic TOH/TOT follows noncontiguous segments, keeps the first reference, and decodes the classic codepage", () => {
	const [toh, tot] = classicTable(
		[
			[ieStrRef.BIO_START, 0],
			[ieStrRef.BIO_START, SEGMENT],
			[ieStrRef.BIO_END, SEGMENT],
			[ieStrRef.OVERRIDE_START, SEGMENT * 3],
		],
		[
			{ text: encoder.encode("a".repeat(512)), next: SEGMENT * 2 },
			{ text: new Uint8Array() },
			{ text: Uint8Array.of(0xe9, 0x21, 0, 0x61) },
			{ text: encoder.encode("z".repeat(512)) },
		],
	);
	const table = new TlkOverride(toh, tot);
	assert.equal(table.resolveAuxString(ieStrRef.BIO_START), `${"a".repeat(512)}é!`);
	assert.equal(table.resolveAuxString(ieStrRef.BIO_END), "");
	assert.equal(table.resolveAuxString(ieStrRef.OVERRIDE_START), "z".repeat(511));
	assert.equal(table.resolveAuxString(ieStrRef.OVERRIDE_START + 1), null);
});

test("Malformed TOH indexes and classic pointer chains fail without losing valid neighboring strings", () => {
	const [toh, tot] = classicTable(
		[
			[ieStrRef.BIO_START, SEGMENT],
			[ieStrRef.BIO_END, SEGMENT * 2],
			[ieStrRef.OVERRIDE_START, 0],
		],
		[
			{ text: encoder.encode("Other entry") },
			{ text: encoder.encode("a".repeat(512)), next: SEGMENT },
		],
	);
	const table = new TlkOverride(toh, tot);
	assert.equal(table.resolveAuxString(ieStrRef.BIO_START), null);
	assert.equal(table.resolveAuxString(ieStrRef.BIO_END), null);
	assert.equal(table.resolveAuxString(ieStrRef.OVERRIDE_START), "Other entry");
	assert.throws(() => new TlkOverride(toh), BinaryFormatError);
	assert.throws(() => new TlkOverride(toh.subarray(0, toh.length - 1), tot), BinaryFormatError);
	assert.throws(() => new TlkOverride(new Uint8Array(20), tot), BinaryFormatError);
});

test("A UTF-8 character can span two classic TOT segments", () => {
	const ref = ieStrRef.BIO_START;
	const text = `${"a".repeat(511)}é`;
	const encoded = encoder.encode(text);
	const [toh, tot] = classicTable(
		[[ref, 0]],
		[{ text: encoded.subarray(0, 512), next: SEGMENT }, { text: encoded.subarray(512) }],
	);
	assert.equal(new TlkOverride(toh, tot, { encoding: "utf-8" }).resolveAuxString(ref), text);
});

test("TLK reads reserved classic references and EE overrides using UTF-8 relative offsets", () => {
	const ref = ieStrRef.BIO_START;
	const tlk = new TLKImporter({
		getEntry: (ref) => ({ text: `Dialog TLK ${ref}`, flags: 1 }),
		getTokenDictionary: () => new Map([["CITY", "Athkatla"]]),
	});
	const first = classicTable(
		[
			[ref, 0],
			[1, SEGMENT],
		],
		[{ text: encoder.encode("From <CITY>") }, { text: encoder.encode("Ignored classic override") }],
	);
	assert.equal(tlk.openAux(...first), true);
	assert.equal(tlk.getString(ref), "From <CITY>");
	assert.equal(tlk.getString(ref, STRING_FLAGS.RESOLVE_TAGS), "From Athkatla");
	assert.equal(tlk.getString(1), "Dialog TLK 1");
	assert.equal(tlk.getString(ref + 1), "");

	const combined = combinedTable([
		[1, ""],
		[ref, "Cœur — 日本語"],
		[3_000_000, "Saved note"],
	]);
	assert.equal(tlk.openAux(combined), true);
	assert.equal(tlk.getString(ref), "Cœur — 日本語");
	assert.equal(tlk.getString(1), "");
	assert.equal(tlk.getString(2), "Dialog TLK 2");
	assert.equal(tlk.getString(3_000_000), "Saved note");
	tlk.closeAux();
	assert.equal(tlk.getString(ref), "");
	assert.equal(tlk.getString(1), "Dialog TLK 1");
});

test("An invalid combined offset or unterminated string cannot read past the TOH", () => {
	const ref = ieStrRef.BIO_START;
	const toh = combinedTable([[ref, "Example"]]);
	const damaged = new DataView(toh.buffer, toh.byteOffset, toh.byteLength);
	const short = new TlkOverride(toh.subarray(0, toh.length - 1));
	assert.equal(short.resolveAuxString(ref), null);
	damaged.setUint32(36, 1, true);
	assert.equal(new TlkOverride(toh).resolveAuxString(ref), null);
	damaged.setUint32(16, toh.length, true);
	assert.throws(() => new TlkOverride(toh), BinaryFormatError);
});

test("Boot mounts save strings through the live TLK and replaces them when loading another archive", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const root = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger: { debug() {}, message() {}, warning() {}, error() {}, getLevel: () => 0 },
	});
	const ref = ieStrRef.BIO_START;
	const savedText = "A custom life story.";
	const [toh, tot] = classicTable([[ref, 0]], [{ text: encoder.encode(savedText) }]);
	const makeArchive = async (files) =>
		parseSav({
			name: "BALDUR.SAV",
			bytes: await serializeSav(files, nodeCompression),
		});
	const withStory = await makeArchive([
		{ name: "DEFAULT.TOH", bytes: toh },
		{ name: "default.tot", bytes: tot },
	]);
	const noStory = await makeArchive([{ name: "ar0602.are", bytes: Uint8Array.of(0) }]);
	const original = engine.getString(33347);
	assert.ok(original.length > 500);
	assert.equal(engine.getString(ref), "");
	assert.equal(await engine.openSaveAux(withStory), true);
	assert.equal(engine.getString(ref), savedText);
	assert.equal(engine.getString(33347), original);
	const actor = engine.createPartyMember();
	actor.StrRefs[Verbal.Bio] = ref; // The reference carried in a customized character's CRE.
	const chu = parseChu(engine.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
	const manager = new WindowManager();
	const loadWindow = (id) =>
		createWindowFromChu(
			chu,
			chu.windows.findIndex((window) => window.windowId === id),
			{
				windowManager: manager,
				getFont: engine.cache.peekBamFont,
				getAnimationFactory: engine.cache.peekBamFactory,
				getString: engine.getString,
			},
		);
	openBiographyWindow(actor, { loadWindow, getString: engine.getString });
	assert.equal(manager.modalWindow().getControl(0).text, savedText);
	manager.modalWindow().close();

	const broken = await makeArchive([{ name: "default.toh", bytes: Uint8Array.of(0) }]);
	await assert.rejects(engine.openSaveAux(broken), BinaryFormatError);
	assert.equal(engine.getString(ref), savedText);

	const deferred = Promise.withResolvers();
	const pending = engine.openSaveAux({
		getBytes: async (name, compression) => {
			await deferred.promise;
			return withStory.getBytes(name, compression);
		},
	});
	assert.equal(await engine.openSaveAux(noStory), false);
	deferred.resolve();
	assert.equal(await pending, false);
	assert.equal(engine.getString(ref), "");
	assert.equal(await engine.openSaveAux(withStory), true);
	await engine.loadCampaignTemplate();
	assert.equal(engine.getString(ref), "");
	assert.equal(engine.getString(33347), original);
});
