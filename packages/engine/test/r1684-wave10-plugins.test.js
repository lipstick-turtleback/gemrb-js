// SPDX-License-Identifier: GPL-2.0-or-later
// r1684 wave-10 plugin LOW pins:
//   W10-PLG-8   column names keep the authored spelling; lookups are case-insensitive
//               (2DAImporter.cpp:44–46 keep, :131–140 StringCompKey)
//   W10-PLG-9   a named row lookup resolves to the FIRST duplicate, exactly like
//               GetRowIndex's forward scan (2DAImporter.cpp:120–129)
//   W10-PLG-10  getField is the named QueryField overload — an empty cell is a value,
//               and getFieldInt does not fold a cell that merely equals the table
//               default token into the fallback (2DAImporter.cpp:102–115); PARS-2
//               (2026-12-14) removed that fallback argument altogether — getFieldInt is
//               now QueryFieldSigned (TableMgr.h:66–70) over the named overload
//   W10-PLG-11  BifArchive's entry-count guard reads the stream size (the port compared
//               a non-existent `length`, so the bound never fired)
//   W10-PLG-14  PutHeader writes the Capacity word only for version 10/0, a literal 0
//               otherwise (STOImporter.cpp:281–288)
//   W10-PLG-16  a failed TLK warm-up is logged, not swallowed (rule 12)
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { BifArchive } from "@gemrb-js/formats/plugins/BIFImporter/BIFImporter.js";
import { importItem, parseItm } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { parseSto, putStore } from "@gemrb-js/formats/plugins/STOImporter/STOImporter.js";
import { Store } from "../src/core/Store.js";
import {
	Cre,
	importCreature,
	parseCre,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

/** Collect the engine's log lines while `fn` runs. */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("W10-PLG-8: 2DA column names keep the authored spelling, lookups stay case-insensitive", () => {
	// 2DAImporter.cpp:44–46 Explodes the header as authored; only GetColumnIndex
	// (:131–140) folds case, so GetColumnName must report the file's own spelling.
	const table = parse2da("2DA V1.0\n*\n  Kind Value\nA  real 30", "authored.2da");
	assert.deepEqual(table.columns, ["Kind", "Value"]);
	assert.equal(table.columnNameAt(0), "Kind");
	assert.equal(table.columnIndex("KIND"), 0, "StringCompKey folds case on lookup");
	assert.equal(table.getField("A", "value"), "30");
});

test("W10-PLG-9: a duplicated row name resolves to its first occurrence", () => {
	const table = parse2da("2DA V1.0\n*\nVALUE\n7 10\n7 20\n7 30", "dupes.2da");
	assert.equal(table.rowIndex("7"), 0);
	assert.deepEqual(table.getRow("7"), ["10"], "named map agrees with rowIndex");
	assert.equal(table.getField("7", "VALUE"), "10");
});

test("W10-PLG-10: getField is the named QueryField overload (no empty-cell folding)", () => {
	const table = parse2da("2DA V1.0\n0\nCOL0 COL1\nR0 5 *\nR1 0 3", "named.2da");
	// Same query as queryField(rowIndex, columnIndex) for every cell.
	for (let row = 0; row < table.rowCount; row++) {
		for (let col = 0; col < 2; col++) {
			assert.equal(
				table.getField(table.rowNames[row], table.columns[col]),
				table.queryField(row, col),
				`getField(${row},${col}) must equal QueryField`,
			);
		}
	}
	// "*" → default (2DAImporter.cpp:110–112), an unknown name → npos → default.
	assert.equal(table.getField("R0", "COL1"), "0");
	assert.equal(table.getField("NOPE", "COL0"), "0");
	assert.equal(table.getField("R0", "NOPE"), "0");
	// A cell that merely EQUALS the default token is a real value: the old
	// getFieldInt compared it to `defaultValue` and dropped it to the fallback.
	assert.equal(table.getFieldInt("R1", "COL0"), 0, "literal 0 is not a missing cell");
	// PARS-2 (2026-12-14): "*" reads the table's default value (`"0"`) and strtol parses that;
	// a caller-supplied fallback does not exist upstream (TableMgr.h:66–70).
	assert.equal(table.getFieldInt("R0", "COL1"), 0, '"*" reads the default value');
	assert.equal(table.getFieldInt("R0", "COL0"), 5);
	// findRowByColumn is FindTableValue(colName, value, 0) — one query, not two.
	assert.equal(table.findRowByColumn("COL1", "3"), table.findTableValue("COL1", "3"));
	assert.equal(table.findRowByColumn("COL0", "0"), 1);
});

/** A minimal BIFFV1 header: signature + file/tile counts + table offset. */
function bifHeader(fileCount, tileCount, size = 20) {
	const bytes = new Uint8Array(Math.max(size, 20));
	bytes.set([0x42, 0x49, 0x46, 0x46, 0x56, 0x31, 0x20, 0x20], 0); // "BIFFV1  "
	const view = new DataView(bytes.buffer);
	view.setUint32(8, fileCount, true);
	view.setUint32(12, tileCount, true);
	view.setUint32(16, 20, true);
	return bytes;
}

test("W10-PLG-11: the BIF entry-count guard bounds against the stream size", () => {
	// A corrupt count must not drive an unbounded entry loop (rule 21): the port's
	// own guard compared `reader.length`, undefined on every stream, so it never fired.
	const reader = () => new MemoryStream("corrupt.bif", bifHeader(0x7fffffff, 0, 20));
	assert.throws(() => new BifArchive(reader(), "corrupt.bif"), /Entry counts exceed file size/);
	const tiled = () => new MemoryStream("corrupt-tiles.bif", bifHeader(0, 0x7fffffff, 20));
	assert.throws(
		() => new BifArchive(tiled(), "corrupt-tiles.bif"),
		/Entry counts exceed file size/,
	);
	// A plausible archive still opens (the guard must not reject real files).
	const ok = new BifArchive(new MemoryStream("ok.bif", bifHeader(1, 0, 36)), "ok.bif");
	assert.equal(ok.fileEntries.length, 1);
	assert.equal(ok.tileEntries.length, 0);
});

test("W10-PLG-14: PutHeader gates the Capacity word on the store version", () => {
	// STOImporter.cpp:281–288 — `switch (version) { case 10: case 0: WriteWord(Capacity);
	// default: WriteWord(0); }`. The word sits at offset 34 (after the u16
	// StealFailureChance), so read it back out of the serialized bytes.
	const capacityWord = (bytes) => new DataView(bytes.buffer, bytes.byteOffset).getUint16(34, true);
	for (const version of [10, 0]) {
		const store = Object.assign(new Store(), { version, Capacity: 9 });
		assert.equal(capacityWord(putStore(store)), 9, `version ${version} carries the capacity`);
	}
	const pst = Object.assign(new Store(), { version: 11, Capacity: 9 });
	const bytes = putStore(pst);
	assert.equal(capacityWord(bytes), 0, "version 11 writes a literal 0");
	const roundTrip = parseSto({ bytes, name: "TEMPLE" });
	assert.equal(roundTrip.version, "STORV1.1");
	assert.equal(roundTrip.capacity, 0);
});

test("W10-PLG-16: a rejected TLK warm-up is logged with its strref", async () => {
	// The warm-up stays fire-and-forget, but the rejection is no longer swallowed.
	const { lines } = captureLogs(() => {
		const cre = new Cre();
		cre.longStrRef = 1234;
		cre.shortStrRef = 5678;
		const parsed = parseCre({ name: "WARM", bytes: serializeCre(cre) });
		return importCreature(parsed, {
			prefetchString: () => Promise.reject(new Error("no TLK")),
		});
	});
	await new Promise((resolve) => setImmediate(resolve));
	await new Promise((resolve) => setImmediate(resolve));
	const prefetch = lines.filter((line) => line.includes("TLK prefetch failed"));
	assert.equal(prefetch.length, 2, lines.join("\n"));
	assert.match(prefetch.join("\n"), /1234/);
	assert.match(prefetch.join("\n"), /5678/);
	assert.match(prefetch.join("\n"), /no TLK/);
});

test("W10-PLG-13: MinCharisma at 0x32 is read and a truncated feature block is logged", () => {
	// ITMImporter.cpp:164–166 reads 0x32 → MinCharisma and 0x33 → unknown3; the port
	// skipped both, so `MinCharisma > IE_CHR → CantUseItem` could never fire.
	// The extended header below also has featureCount 1 with a featuresOffset far past
	// EOF, which used to `continue` with no log (rule 12).
	const bytes = new Uint8Array(0x200);
	const d = new DataView(bytes.buffer);
	for (const [at, ch] of [..."ITM V1  "].entries()) d.setUint8(at, ch.charCodeAt(0));
	d.setUint8(0x32, 18); // MinCharisma
	d.setUint32(0x64, 0x72, true); // extHeadersOffset
	d.setUint16(0x68, 1, true); // extHeaderCount
	d.setUint32(0x6a, 0xffff, true); // featuresOffset — past EOF
	d.setUint16(0x72 + 0x1e, 1, true); // featureCount of header 0
	const itm = parseItm({ bytes, name: "CHARISMA" });
	assert.equal(itm.minCharisma, 18);
	assert.equal(itm.extHeaders.length, 1);
	assert.equal(itm.extHeaders[0].effects.length, 0);
	const { lines } = captureLogs(() => parseItm({ bytes, name: "TRUNCATED" }));
	assert.match(lines.join("\n"), /feature block runs past EOF/);
	// The byte reaches the engine Item, where the usability check reads it.
	assert.equal(importItem(itm, { name: "CHARISMA" }).MinCharisma, 18);
});

test("W10-PLG-12: a BIF inflation chunk that cannot advance is refused, not spun on", async () => {
	// `while (done < totalSize)` needs a progress argument (rule 21): a zero-length
	// chunk satisfies the declen check while `done` stays put. Both failure shapes
	// now throw/log instead of looping forever.
	const { inflateMultiChunk } = await import(
		"@gemrb-js/formats/plugins/BIFImporter/BIFImporter.js"
	);
	// totalSize 4, one chunk declaring 0 bytes: the inflater returns 0 bytes.
	const zeroChunk = new MemoryStream(
		"zero.bif",
		new Uint8Array([4, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0x00]),
	);
	await assert.rejects(
		() => inflateMultiChunk(zeroChunk, { inflate: async () => new Uint8Array(0) }),
		/Empty chunk after 0\/4 inflated bytes/,
	);
	// A truncated chunk header reads as StreamError — no zero-progress spin either.
	const truncated = new MemoryStream("short.bif", new Uint8Array([4, 0, 0, 0]));
	await assert.rejects(
		() => inflateMultiChunk(truncated, { inflate: async () => new Uint8Array(0) }),
		/Truncated chunk header/,
	);
});
