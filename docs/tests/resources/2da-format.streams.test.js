// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the "Shared input stream for 2DA and IDS" section of
// docs/engine/mechanics/resources/2da-format.md: the end-of-stream contract that
// MemoryStream.cpp:31–45 enforces (no partial reads, an error that leaves the position
// alone, a zero-length read that is not an error), MemoryStream.cpp:59–82's Seek END
// subtraction, the ReadLine law of DataStream.cpp:110–146 (EOF, the final unterminated
// line, CRLF, a lone CR peeked back, tab→space, a limit of L−1 bytes, the unsigned
// `maxlen − 1` when the limit is zero), and the two text readers' table boundaries.
import assert from "node:assert/strict";
import test from "node:test";
import {
	DataStream,
	GEM_CURRENT_POS,
	GEM_STREAM_END,
	GEM_STREAM_START,
	InvalidPos,
	StreamError,
} from "../../../packages/engine/src/core/Streams/DataStream.js";
import { MemoryStream } from "../../../packages/engine/src/core/Streams/MemoryStream.js";
import { parse2da } from "../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

const bytes = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const ascii = (array) => String.fromCharCode(...array);
const stream = (text) => new MemoryStream("test", bytes(text));

test("a read that reaches past the end fails whole and never moves the position", () => {
	// MemoryStream.cpp:35–37 — `Pos + length > size` is the only test, and it returns
	// before the memcpy and before `Pos += length`; "partial reads are evil".
	const ms = stream("abcd");
	assert.equal(ascii(ms.read(4)), "abcd");
	assert.equal(ms.Pos, 4);
	assert.deepEqual([ms.read(1), ms.Pos], [StreamError, 4], "at EOF a one-byte read is an error");
	assert.deepEqual([ms.read(1), ms.Pos], [StreamError, 4], "and it stays an error");

	// A scalar that would straddle the end is an error, not a truncated value.
	const tail = stream("abc");
	tail.seek(2, GEM_STREAM_START);
	assert.deepEqual([tail.readWord(), tail.Pos], [StreamError, 2], "no half-word at size−1");
	assert.equal(tail.readByte(), 0x63, "the byte that does fit still reads");

	// The whole-buffer read succeeds; one byte more does not.
	const whole = stream("abcd");
	assert.equal(ascii(whole.read(4)), "abcd");
	const over = stream("abcd");
	assert.equal(over.read(5), StreamError, "size+1 bytes is an error");
	assert.equal(over.Pos, 0, "the position is untouched by the failed read");
});

test("a zero-length read succeeds at EOF and is not the error sentinel", () => {
	// MemoryStream.cpp:31–45 has no special case for length 0: `Pos + 0 > size` is false
	// everywhere, so the read returns 0 bytes and advances nothing. StreamError is −1, so
	// the two outcomes stay distinguishable — which is what ReadLine's `i += Read(...)`
	// arithmetic depends on.
	const ms = stream("ab");
	assert.deepEqual([ms.read(0).length, ms.Pos], [0, 0]);
	ms.seek(0, GEM_STREAM_END);
	assert.deepEqual(
		[ms.read(0).length, ms.Pos],
		[0, 2],
		"at EOF a zero-length read is 0, not Error",
	);
	assert.equal(ms.read(0).length, 0);
	assert.equal(ms.remains(), 0);
	assert.equal(StreamError === -1 && InvalidPos === -1, true, "both sentinels are −1");
});

test("Seek END subtracts from the size and a refused seek is left unclamped", () => {
	// MemoryStream.cpp:69–80 — `Pos = size - newpos` for GEM_STREAM_END, then one
	// `Pos > size` check that logs and returns InvalidPos **without** restoring Pos.
	const ms = stream("abcd");
	assert.deepEqual(
		[ms.seek(0, GEM_STREAM_END), ms.Pos],
		[0, 4],
		"END+0 is the first byte past the data",
	);
	assert.deepEqual([ms.seek(1, GEM_STREAM_END), ms.Pos], [0, 3], "END+1 is the last byte");
	assert.deepEqual([ms.seek(-2, GEM_CURRENT_POS), ms.Pos], [0, 1], "a relative rewind is legal");
	assert.equal(ms.seek(99, GEM_STREAM_START), InvalidPos, "a START seek past the end is refused");
	assert.equal(ms.Pos, 99, "and the refused position is left in place, unclamped");
	assert.equal(ms.read(1), StreamError, "the failed seek left the position past the end");
	assert.deepEqual([ms.seek(1, GEM_STREAM_END), ms.Pos], [0, 3]);
	assert.equal(ascii(ms.read(1)), "d", "a later legal seek restores the stream (nothing latched)");
	// A negative END offset asks for size+1, which is past the buffer.
	const neg = stream("abcd");
	assert.deepEqual([neg.seek(-1, GEM_STREAM_END), neg.Pos], [InvalidPos, 5]);
	// Seeking from 0 by −1 goes negative in JS and wraps to SIZE_MAX in the C++ size_t; both
	// are refused and both leave the raw position behind. The follow-up read then differs: the
	// C++ position is past the size, so every read is Error, while a JS slice(−1, 0) is empty.
	const zero = stream("ab");
	assert.deepEqual([zero.seek(-1, 0), zero.Pos], [InvalidPos, -1], "JS keeps the raw −1");
	assert.equal(zero.read(1).length, 0, "a read at the wrapped position yields no bytes");
});

test("readLine: EOF, the final unterminated line, CRLF, a lone CR and tabs", () => {
	// DataStream.cpp:110–146.
	const eof = stream("");
	assert.equal(eof.readLine(), null, "an empty stream is at EOF before the first read");

	const last = stream("one\r\ntwo");
	assert.deepEqual(
		[last.readLine(), last.readLine()],
		["one", "two"],
		"the unterminated tail is returned",
	);
	assert.equal(last.readLine(), null, "the next call is Error");

	const mixed = stream("a\r\nb\nc\rd");
	assert.deepEqual(
		[mixed.readLine(), mixed.readLine(), mixed.readLine(), mixed.readLine()],
		["a", "b", "c", "d"],
	);
	assert.equal(mixed.readLine(), null);

	// `\r` peeks one byte: a non-LF is seeked back for the next call, so nothing is lost.
	const peek = stream("ab\rcd");
	assert.deepEqual(
		[peek.readLine(), peek.Pos],
		["ab", 3],
		"the CR is consumed, the peeked byte is not",
	);
	assert.equal(peek.readLine(), "cd");

	// Every tab is turned into one space before the text is handed to the caller, which is
	// why an IDS row may be tab-separated in GemRB (ids-symbols.md's first table row).
	const tab = stream("5\tFIVE\r\n");
	assert.equal(tab.readLine(), "5 FIVE");

	const blank = stream("\r\n\r\n");
	assert.deepEqual([blank.readLine(), blank.readLine(), blank.readLine()], ["", "", null]);
});

test("readLine's limit is L−1 bytes, and zero means the unsigned maximum", () => {
	// DataStream.cpp:120 — `i < (maxlen - 1)`; maxlen 0 underflows to SIZE_MAX, i.e. no bound.
	const probe = stream("IDS V1.0 5 FIVE\r\n");
	assert.deepEqual([probe.readLine(10), probe.Pos], ["IDS V1.0 ", 9], "the nine-byte probe");
	assert.equal(probe.readLine(), "5 FIVE", "the unread tail becomes the next line");

	const header = stream("IDS V1.0\r\n5 FIVE\r\n");
	assert.deepEqual(
		[header.readLine(10), header.Pos],
		["IDS V1.0", 10],
		"the 8-char header + CRLF fits",
	);

	const none = stream("abcd");
	assert.deepEqual([none.readLine(1), none.Pos], ["", 0], "a limit of 1 reads no byte at all");

	const unbounded = stream(`${"x".repeat(300)}\r\n`);
	assert.equal(unbounded.readLine(0).length, 300, "0 is no bound, not an empty line");
});

test("a bare CR as the last byte is a terminator, not an empty final line", () => {
	// DataStream.cpp:124–133 peeks after the CR, finds no byte, and steps back one: `i` then
	// loses the failed read's −1 and one more, wraps to SIZE_MAX and is returned as Error. The
	// port breaks out of the loop and returns the line instead, leaving Pos at the size. Both
	// readers see the same two calls — "ab", then end — so only the position differs.
	const ms = stream("ab\r");
	assert.deepEqual(
		[ms.readLine(), ms.Pos],
		["ab", 3],
		"the CR terminated the line and was consumed",
	);
	assert.equal(ms.readLine(), null, "the next call is at EOF, so there is no empty final row");
	// A CR that ends a row inside the data behaves the same way.
	const inner = stream("a\rb\r");
	assert.deepEqual([inner.readLine(), inner.readLine(), inner.readLine()], ["a", "b", null]);
});

test("both text readers drop an empty final row and keep a label-only last row", () => {
	// 2DAImporter.cpp:41–47,56–75 with ReadLine's Error terminator: a trailing newline is one
	// terminator, not a second line; an empty line is skipped; a label with no space is a row
	// with no cells; the header width never pads storage.
	const table = parse2da("2DA V1.0\n0\nA B\nr1 1 2\nr2\n\n", "T");
	assert.deepEqual(
		[table.rowNames, table.rowValues],
		[
			["r1", "r2"],
			[["1", "2"], []],
		],
	);
	assert.deepEqual(table.queryField(1, 0), "0", "a row with no cells reads the default");
	const crlf = parse2da("2DA V1.0\r\n0\r\nA B\r\nr1 1 2\r\n", "T");
	assert.deepEqual(
		[crlf.rowNames, crlf.rowValues],
		[["r1"], [["1", "2"]]],
		"CRLF is one terminator",
	);
	const loneCr = parse2da("2DA V1.0\r0\rA B\rr1 1 2\r", "T");
	assert.deepEqual(
		[loneCr.rowNames, loneCr.rowValues],
		[["r1"], [["1", "2"]]],
		"CR-only splits too",
	);

	// The same three shapes through the IDS reader (its own tab/CR/probe divergences are
	// pinned in ids-symbols.test.js; this only fixes the end-of-table behaviour).
	assert.deepEqual(parseIds("1 One\n2 Two\n", "T").pairCount, 2);
	assert.deepEqual(parseIds("1 One\n2 Two", "T").pairCount, 2);
	assert.deepEqual(parseIds("1 One\n\n", "T").pairCount, 1);
	assert.deepEqual(parseIds("", "T").pairCount, 0);
});

test("a table truncated before its column line: the port has no labels, the oracle reuses the last line", () => {
	// Divergence (ledger TBLR-4), recorded on the page and never reached by the four installed
	// trees: 2DAImporter.cpp:23–24 allocates `line` before the first read and ReadLine only
	// clears it after its `Pos >= size` test (DataStream.cpp:112–116), so at EOF the buffer
	// keeps the *previous* line. A file truncated after its default line therefore takes its
	// column names from that default line. The port's readLine returns null and the caller
	// substitutes "".
	const truncated = parse2da("2DA V1.0\n0\n", "T");
	assert.deepEqual(
		[truncated.version, truncated.defaultValue, truncated.columns, truncated.rowCount],
		["2DA V1.0", "0", [], 0],
		"JS: no column labels (the C++ would report ['0'])",
	);
	const signatureOnly = parse2da("2DA V1.0\n", "T");
	assert.deepEqual(
		[signatureOnly.defaultValue, signatureOnly.columns],
		["", []],
		"JS: no default either",
	);
	const empty = parse2da("", "T");
	assert.deepEqual([empty.columns, empty.rowCount], [[], 0]);
	// A whole table with a star default: DataStream read of the last cell never overruns.
	const star = parse2da("2DA V1.0\n*\nA\nr *\n", "T");
	assert.deepEqual(
		[star.queryField(0, 0), star.columnCountHeader],
		["*", 1],
		"a null default line stays empty",
	);
});

test("DataStream's abstract surface refuses instead of reading", () => {
	const base = new DataStream();
	assert.throws(() => base.read(1), /abstract/);
	assert.throws(() => base.write(bytes("x")), /abstract/);
	assert.throws(() => base.seek(0, GEM_STREAM_START), /abstract/);
	assert.equal(base.clone(), null, "DataStream.cpp:148–151 — the base clone is NULL");
});
