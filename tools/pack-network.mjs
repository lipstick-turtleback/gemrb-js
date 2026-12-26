/**
 * Packs a "Compact" network of Real-ESRGAN (SRVGGNetCompact: 3x3 convolutions with a PReLU after each) from an ONNX file
 * into the numbers alone, as half floats, for apps/game/compact-network.js.
 *
 *   node tools/pack-network.mjs realesr-general-x4v3.onnx apps/game/networks/real-esrgan-general-x4v3.bin
 *
 * For each layer, in order: the weights [out][in][3][3], one bias for each output and, but for the last layer, one slope.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { readFileSync, writeFileSync } from "node:fs";

/** The fields of one protobuf message: `[number, value]`, a view for those with a length. */
function* fields(bytes) {
	let at = 0;
	const varint = () => {
		let [value, scale] = [0, 1];
		for (;;) {
			// bound: every round takes a byte, and past the end `undefined < 128` is false but the next check throws
			const byte = bytes[at++];
			if (byte === undefined) throw new Error("the file ends in the middle of a number");
			value += (byte & 127) * scale;
			scale *= 128;
			if (byte < 128) return value;
		}
	};
	while (at < bytes.length) {
		const tag = varint();
		const [number, wire] = [Math.floor(tag / 8), tag & 7];
		if (wire === 0) yield [number, varint()];
		else if (wire === 2) {
			const length = varint();
			at += length;
			yield [number, bytes.subarray(at - length, at)];
		} else if (wire === 5) at += 4;
		else if (wire === 1) at += 8;
		else throw new Error(`unknown wire type ${wire}`);
	}
}
const text = (bytes) => new TextDecoder().decode(bytes);

/** The constant tensors of an ONNX file by name, and its steps (onnx.proto: ModelProto 7, GraphProto 1 and 5, TensorProto 1, 2, 8, 9). */
export function readOnnx(bytes) {
	const tensors = new Map();
	const nodes = [];
	for (const [number, graph] of fields(bytes)) {
		if (number !== 7) continue;
		for (const [part, value] of fields(graph)) {
			if (part === 1) {
				const node = { inputs: [], type: "" };
				for (const [n, v] of fields(value)) {
					if (n === 1) node.inputs.push(text(v));
					if (n === 4) node.type = text(v);
				}
				nodes.push(node);
			}
			if (part !== 5) continue;
			const tensor = { dims: [], type: 0, data: null };
			let name = "";
			for (const [n, v] of fields(value)) {
				if (n === 1) {
					if (typeof v === "number") tensor.dims.push(v);
					else for (let i = 0; i < v.length; i++) tensor.dims.push(v[i]); // packed; none is over 127 here
				}
				if (n === 2) tensor.type = v;
				if (n === 8) name = text(v);
				if (n === 9) tensor.data = v;
			}
			tensors.set(name, tensor);
		}
	}
	return { tensors, nodes };
}

if (import.meta.main) {
	const [from, to] = process.argv.slice(2);
	const { tensors, nodes } = readOnnx(readFileSync(from));
	const numbers = [];
	for (const { type, inputs } of nodes) {
		if (type !== "Conv" && type !== "PRelu") {
			console.log(`step ${type} ${inputs.join(" ")}`);
			continue;
		}
		for (const name of inputs.slice(1)) {
			const { dims, data, type: kind } = tensors.get(name);
			if (kind !== 1 || !data) throw new Error(`${name}: not plain 32 bit numbers`);
			const values = new Float32Array(new Uint8Array(data).buffer);
			if (values.length !== dims.reduce((a, b) => a * b, 1))
				throw new Error(`${name}: ${values.length} numbers for ${dims.join("x")}`);
			for (const value of values) numbers.push(value);
		}
	}
	const half = globalThis.Float16Array.from(numbers);
	writeFileSync(to, new Uint8Array(half.buffer));
	console.log(`${numbers.length} numbers, ${half.byteLength} bytes`);
}
