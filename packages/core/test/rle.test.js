import assert from "node:assert/strict";
import test from "node:test";
import { decodeRLEData, findRLEPos } from "../src/formats/rle.js";

test("decodes literal pixels and transparent runs", () => {
	// ck = 9: [1, 2, 9, 2, 3] → literal 1, 2, a 3-pixel transparent run, literal 3.
	const out = decodeRLEData(new Uint8Array([1, 2, 9, 2, 3]), 6, 9);
	assert.deepEqual([...out], [1, 2, 9, 9, 9, 3]);
});

test("clamps a run that would overshoot the image", () => {
	// One pixel short: the run of 1+4=5 must clamp to the 2 remaining pixels.
	const out = decodeRLEData(new Uint8Array([5, 9, 4]), 3, 9);
	assert.deepEqual([...out], [5, 9, 9]);
});

test("trailing run keeps colorkey value in output", () => {
	// A stream that ends inside a run still fills the image with colorkey.
	const out = decodeRLEData(new Uint8Array([9, 5]), 6, 9);
	assert.deepEqual([...out], [9, 9, 9, 9, 9, 9]);
});

test("throws when the stream ends early", () => {
	assert.throws(() => decodeRLEData(new Uint8Array([1]), 5, 9), /RLE stream ended/);
	assert.throws(
		() => decodeRLEData(new Uint8Array([1, 9]), 5, 9),
		/RLE stream ended inside a transparent run/,
	);
});

test("findRLEPos locates a pixel inside compressed rows", () => {
	// Row-major 4×2 image: [1, 9, 1, 4] [2, 3, 9, 0, 7]
	//                     px0  run2  px3   ...
	const data = new Uint8Array([1, 9, 1, 4, 2, 3, 9, 0, 7]);
	assert.equal(findRLEPos(data, 4, 3, 0, 9), 3); // points at literal 4
	assert.equal(findRLEPos(data, 4, 1, 1, 9), 5); // points at literal 3
});
