// SPDX-License-Identifier: GPL-2.0-or-later
// r1690 wave-10 plugins LOW pins:
//   W10-PLG-4  RawPCMReader::read_samples / ReadSamplesIntoChannels (WAVReader.cpp:44–110),
//              including the 8-bit unsigned→signed conversion (:63–70)
//   W10-PLG-5  Ambient::GetTotalInterval's `ieWord var` truncation (Ambient.cpp:23–31)
//   W10-PLG-6  TLKImporter::HasAltTLK returns the dialog.tlk language (TLKImporter.cpp:426–431)
//   W10-PLG-7  a foreign KEY signature is an invalid file — there is no "V1.1" version
//              (KEYImporter.cpp:102, NearInfinity KeyFile.java:97,600)
//   W10-PLG-15 GetAuxTlk's default.tot size validation (TlkOverride.cpp:310–337)
//   W10-PLG-13b AddZZFeatures: the IWD1 `ZZ*` weapon bonuses (ITMImporter.cpp:97–130,236–259)
import assert from "node:assert/strict";
import test from "node:test";
import { Ambient } from "../src/core/Audio/Ambient.js";
import { Effect } from "../src/core/Effect.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { seedInstance } from "../src/core/RNG.js";
import { importItem } from "../src/plugins/ITMImporter/ITMImporter.js";
import { TLKImporter } from "../src/plugins/TLKImporter/TLKImporter.js";
import { TlkOverride } from "../src/plugins/TLKImporter/TlkOverride.js";
import { RawPcmReader, WavPcmReader } from "../src/plugins/WAVReader/WAVReader.js";

/** Collect log lines while `fn` runs. */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`),
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

/** A minimal 16-bit mono WAV: 44-byte canonical header + the samples. */
function buildWav(samples, { bits = 16 } = {}) {
	const dataBytes = bits === 16 ? samples.length * 2 : samples.length;
	const bytes = new Uint8Array(44 + dataBytes);
	const view = new DataView(bytes.buffer);
	const ascii = (off, s) => {
		[...s].forEach((c, i) => {
			bytes[off + i] = c.charCodeAt(0);
		});
	};
	ascii(0, "RIFF");
	view.setUint32(4, 36 + dataBytes, true);
	ascii(8, "WAVE");
	ascii(12, "fmt ");
	view.setUint32(16, 16, true); // fmt chunk length
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, 1, true); // mono
	view.setUint32(24, 22050, true); // sample rate
	view.setUint32(28, 22050 * (bits / 8), true); // avg bytes/sec
	view.setUint16(32, bits / 8, true); // block align
	view.setUint16(34, bits, true); // bits
	ascii(36, "data");
	view.setUint32(40, dataBytes, true);
	for (let i = 0; i < samples.length; i++) {
		if (bits === 16) view.setInt16(44 + i * 2, samples[i], true);
		else bytes[44 + i] = samples[i];
	}
	return bytes;
}

test("W10-PLG-4: the WAV reader streams samples (WAVReader.cpp:44–110)", () => {
	// 16-bit: the data chunk length is the sample count (:170–173), not the file size
	const wav = new WavPcmReader(buildWav([1, -2, 3, -4]), "t.wav");
	assert.equal(wav.getSampleCount(), 4);
	assert.equal(wav.getChannels(), 1);
	assert.equal(wav.getSampleRate(), 22050);
	const out = new Int16Array(4);
	assert.equal(wav.readSamples(out, 4), 4);
	assert.deepEqual([...out], [1, -2, 3, -4]);
	assert.equal(wav.readSamples(out, 4), 0, "nothing is left");

	// the reads are bounded by what is left, not by the caller's request (:59–61)
	const again = new WavPcmReader(buildWav([7, 8, 9]), "t.wav");
	const two = new Int16Array(8);
	assert.equal(again.readSamples(two, 8), 3);
	assert.deepEqual([...two.subarray(0, 3)], [7, 8, 9]);

	// 8-bit PCM is UNSIGNED in the file: (byte - 0x80) is the signed high byte (:63–70)
	const eight = new WavPcmReader(buildWav([0x00, 0x80, 0xff, 0x7f], { bits: 8 }), "t8.wav");
	const signed = new Int16Array(4);
	assert.equal(eight.readSamples(signed, 4), 4);
	assert.deepEqual([...signed], [-128 * 256, 0, 127 * 256, -1 * 256]);

	// ReadSamplesIntoChannels planarises interleaved frames (:81–110)
	const stereo = new RawPcmReader(16);
	const frames = new Uint8Array(16);
	const dv = new DataView(frames.buffer);
	[10, 11, 20, 21, 30, 31, 40, 41].forEach((v, i) => {
		dv.setInt16(i * 2, v, true);
	});
	stereo.import(frames);
	const left = new Int16Array(16);
	const right = new Int16Array(16);
	// upstream seeds totalSamples with the first chunk and then adds it again inside the
	// loop (WAVReader.cpp:94–99), so a 4-frame stream reports 8 (r1740, S1-16)
	assert.equal(stereo.readSamplesIntoChannels(left, right, 4), 8);
	assert.deepEqual([...left.subarray(0, 4)], [10, 20, 30, 40]);
	assert.deepEqual([...right.subarray(0, 4)], [11, 21, 31, 41]);

	// a raw headerless stream sizes itself from the whole buffer (:48–52)
	const raw = new RawPcmReader(16);
	raw.import(new Uint8Array(64));
	assert.equal(raw.getSampleCount(), 32);
	assert.equal(raw.readSamples(new Int16Array(4), 4), 4);
});

test("W10-PLG-5: the interval variance is an ieWord (Ambient.cpp:23–31)", () => {
	seedInstance(7);
	// interval/2 = 200000 > 0xffff, so the cap is truncated before the RAND roll
	const ambient = new Ambient();
	ambient.interval = 400000;
	ambient.intervalVariance = 200000;
	const total = ambient.getTotalInterval();
	// with var = 200000 & 0xffff = 3392 the spread is at most ±3392, not ±200000
	assert.ok(
		Math.abs(total - 400000) <= 3392,
		`interval ${total} spread past the ieWord cap (Ambient.cpp:27)`,
	);
});

test("W10-PLG-6: HasAltTLK answers from the TLK language (TLKImporter.cpp:426–431)", () => {
	assert.equal(
		new TLKImporter({ tlk: { language: 0 } }).hasAltTLK(),
		false,
		"English: no alt file",
	);
	assert.equal(
		new TLKImporter({ tlk: { language: 3 } }).hasAltTLK(),
		true,
		"localised: dialogf.tlk",
	);
	// TLKImporter.cpp:83 — Open() stores the header language in `Language`, so the boot
	// wiring hands `parseTlk`'s word straight to the importer (`language:`), not through a
	// `tlk` object the importer never holds.
	assert.equal(new TLKImporter({ language: 3 }).hasAltTLK(), true);
	assert.equal(new TLKImporter({ language: 0 }).hasAltTLK(), false);
	const lines = captureLogs(() => {
		const bare = new TLKImporter({});
		assert.equal(bare.hasAltTLK(), false);
		assert.equal(bare.hasAltTLK(), false);
	});
	const hits = lines.join("\n").match(/no dialog\.tlk language is wired/g) ?? [];
	assert.equal(hits.length, 1, "an unwired language is reported once, not per call");
});

test("W10-PLG-15: a defective default.tot is discarded (TlkOverride.cpp:310–337)", () => {
	// TOH: 20-byte header (sig, version, language, count, strings offset) + one 28-byte entry
	const toh = new Uint8Array(20 + 28);
	const head = new DataView(toh.buffer);
	head.setUint32(0, 0x204b4c54, true); // "TLK "
	head.setUint32(4, 0, true); // version 0 (original pair)
	head.setUint32(8, 0, true); // language
	head.setUint32(12, 1, true); // one entry
	head.setStrRef?.(0, 0);
	head.setUint32(20, 1, true); // strref 1
	head.setUint32(20 + 8 + 16, 0, true); // stored offset 0 (unused here)
	// a TOT that is not a whole number of 512+12 segment records
	const tot = new Uint8Array(100);
	const lines = captureLogs(() => {
		const override = new TlkOverride(toh, tot, {});
		assert.equal(override.auxCount, 0, "the count is forgotten, as upstream does");
		assert.equal(override.entries.size, 0, "no entries are served from a defective file");
	});
	assert.match(lines.join("\n"), /Defective default\.tot detected\. Discarding\./);

	// a well-formed TOT keeps its entries
	const good = new TlkOverride(toh, new Uint8Array(524), {});
	assert.equal(good.auxCount, 1, "524 bytes is exactly one segment record");
	assert.equal(good.entries.size, 1);
});

test("W10-PLG-13b: an IWD1 ZZ* weapon gains its hardcoded bonuses", () => {
	// zzweaps.2da as vendored: digits are alignments (ids file 8), letters races (4)
	const zzweaps = {
		getRowCount: () => 12,
		getRowName: (i) => ["0", "1", "2", "5", "H", "J"][i] ?? "0",
		queryField: (i) => ["16", "32", "48", "1", "GIANT", "UNDEAD"][i] ?? "0",
	};
	const race = { getValue: (name) => (name === "GIANT" ? 16 : name === "UNDEAD" ? 32 : 0) };
	const parsed = { name: "", equippingEffects: [], extHeaders: [] };
	const resolveEffect = (ref) =>
		ref === "ToHitVsCreature" ? 178 : ref === "DamageVsCreature" ? 179 : -1;

	// ZZ05WE: alignment 3rd char '0' → 16, 4th char '5' → +1
	const item = importItem(parsed, {
		name: "ZZ05WE",
		loadTable: (n) => (n === "zzweaps" ? zzweaps : null),
		loadSymbol: (n) => (n === "race" ? race : null),
		resolveEffect,
		equippingEffects: [],
	});
	assert.equal(item.equipping_features.length, 2, "ToHit + Damage");
	const [tohit, damage] = item.equipping_features;
	assert.ok(tohit instanceof Effect);
	assert.equal(tohit.Opcode, 178);
	assert.equal(tohit.Parameter1, 16, "zzweaps VALUE for '0' (lawful)");
	assert.equal(tohit.Parameter2, 8, "a digit selects the alignment ids file");
	assert.equal(tohit.Parameter3, 1, "'5' → +1 (ITMImporter.cpp:110–116)");
	assert.equal(damage.Opcode, 179);
	assert.equal(damage.SourceRef, "ZZ05WE", "the item's own resref is the source");
	assert.equal(damage.SourceType, 1);

	// ZZH3WE: race letter 'H' → the race ids file 4, '3' → -2
	const racial = importItem(parsed, {
		name: "ZZH3WE",
		loadTable: (n) => (n === "zzweaps" ? zzweaps : null),
		loadSymbol: () => race,
		resolveEffect,
	});
	assert.equal(
		racial.equipping_features[0].Parameter1,
		16,
		"GIANT resolves through the ids symbol",
	);
	assert.equal(racial.equipping_features[0].Parameter2, 4, "a letter selects the race ids file");
	assert.equal(racial.equipping_features[0].Parameter3, -2 >>> 0, "'3' → -2");

	// PST has no ZZ weapons; a non-ZZ name is untouched
	const zzOnly = (n) => (n === "zzweaps" ? zzweaps : null);
	const pst = importItem(parsed, {
		name: "ZZ05WE",
		loadTable: zzOnly,
		resolveEffect,
		isPST: true,
	});
	assert.equal(pst.equipping_features.length, 0, "PST never gets the injection");
	const plain = importItem(parsed, { name: "SW1H01", loadTable: zzOnly, resolveEffect });
	assert.equal(plain.equipping_features.length, 0);

	// a missing registry seam is reported, not silently skipped
	const lines = captureLogs(() =>
		importItem(parsed, { name: "ZZ05WE", loadTable: zzOnly, loadSymbol: () => race }),
	);
	assert.match(lines.join("\n"), /no effect registry seam/);
});

test("W10-PLG-20: a swallowed probe miss reports through the host log hook", async () => {
	// r1690 W10-PLG-20 (rule 12): these catches used to be bare. A miss is still a failure.
	const { WebFilesystem } = await import("../../platform-web/src/filesystem.js");
	const { ImportedFilesystem } = await import("../../platform-web/src/cache-filesystem.js");
	const lines = [];
	const root = {
		async getFileHandle() {
			throw new Error("not a file");
		},
		async getDirectoryHandle() {
			throw new Error("not a directory");
		},
		// the root lists one entry, and the handle for it refuses to open
		async *entries() {
			yield ["a", "A"];
		},
	};
	const fs = new WebFilesystem(root, { log: (level, msg) => lines.push(`${level}: ${msg}`) });
	assert.equal(await fs.resolve("a"), null);
	assert.ok(
		lines.some((l) => l.includes("not a file")),
		`the refused component is reported: ${lines.join(" | ")}`,
	);

	// the static census takes its own hook (a static has no instance `log`)
	const census = [];
	await ImportedFilesystem.list(
		async () => {
			throw new Error("storage unavailable");
		},
		{ log: (_level, msg) => census.push(msg) },
	);
	assert.ok(
		census.some((m) => m.includes("storage unavailable")),
		"a census failure is reported",
	);
});
