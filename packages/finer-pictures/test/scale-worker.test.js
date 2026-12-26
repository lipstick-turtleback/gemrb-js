// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createScaleClient } from "../src/making/scale-client.js";
import { createScaleHost } from "../src/making/scale-host.js";

/** The page and the worker in one place; `turn()` lets the worker work once. */
function pair(kinds) {
	const turns = [];
	const worker = new EventTarget();
	const host = createScaleHost(
		kinds,
		(data, give) =>
			worker.dispatchEvent(
				Object.assign(new Event("message"), { data: structuredClone(data, { transfer: give }) }),
			),
		(work) => turns.push(work),
	);
	let started = 0;
	worker.postMessage = (data) => host(structuredClone(data));
	worker.terminate = () => {
		worker.gone = true;
	};
	const scaleOf = createScaleClient(() => {
		started++;
		return worker;
	});
	return { scaleOf, worker, turn: () => turns.shift()?.(), turns, started: () => started };
}

test("a picture is asked for until the worker has it, and the worker keeps its own", () => {
	const made = Uint8Array.of(1, 2, 3, 4);
	let ready = false;
	const seen = [];
	const { scaleOf, turn, turns, started } = pair({
		windows: () => (rgba, w, h) => {
			seen.push([[...rgba], w, h]);
			return () => (ready ? made : null);
		},
		icons: () => () => () => Uint8Array.of(9),
	});
	assert.equal(started(), 0, "no worker before the first picture");
	const pixels = Uint8Array.of(5, 6, 7, 8);
	const finish = scaleOf("windows", assert.fail)(pixels, 1, 1);
	const other = scaleOf("icons", assert.fail)(pixels, 1, 1);
	assert.deepEqual(seen, [[[5, 6, 7, 8], 1, 1]]);
	assert.equal(pixels.length, 4, "the page still has the original");
	assert.equal(finish(), null);
	turn();
	assert.deepEqual([finish(), other()], [null, Uint8Array.of(9)], "each comes when it is ready");
	ready = true;
	turn();
	assert.deepEqual(finish(), made);
	assert.equal(made.length, 4, "what is still being written is not given away");
	assert.equal(turns.length, 0, "and the worker rests");
	assert.equal(started(), 1);
});

test("a kind gets ready before its first picture", () => {
	let asked = 0;
	const { scaleOf, turn, turns } = pair({
		windows: () => Object.assign(() => assert.fail(), { prepare: () => ++asked === 3 }),
	});
	assert.equal(scaleOf("windows", assert.fail).prepare(), true);
	// bound: three turns are asked for
	while (turns.length) turn();
	assert.equal(asked, 3);
});

test("what fails is said and answered", () => {
	const said = [];
	const { scaleOf, turn } = pair({
		windows: (log) => {
			log("not kept");
			return () => () => {
				throw new Error("no memory");
			};
		},
	});
	const finish = scaleOf("windows", (why) => said.push(why))(new Uint8Array(4), 1, 1);
	turn();
	assert.equal(finish(), undefined);
	assert.deepEqual(said, ["not kept", "a picture could not be enlarged: no memory"]);
});

test("without its worker nothing waits for ever, and it is said once", () => {
	const said = [];
	const { scaleOf, worker } = pair({ windows: () => () => () => null });
	const scale = scaleOf("windows", (why) => said.push(why));
	const finish = scale(new Uint8Array(4), 1, 1);
	assert.equal(finish(), null);
	worker.dispatchEvent(Object.assign(new Event("error"), { message: "lost" }));
	assert.equal(finish(), undefined);
	assert.equal(scale(new Uint8Array(4), 1, 1)(), undefined);
	assert.ok(worker.gone);
	assert.deepEqual(said, ["the worker that enlarges pictures stopped: lost"]);
	const none = createScaleClient(() => {
		throw new Error("no workers here");
	});
	assert.equal(none("icons", (why) => said.push(why))(new Uint8Array(4), 1, 1)(), undefined);
	assert.equal(said.length, 2);
});

test("a client that is closed ends its worker, and what was asked is never answered", async () => {
	const { scaleOf, worker } = pair({ icons: () => () => () => null });
	const scale = scaleOf("icons", assert.fail);
	const finish = scale(new Uint8Array(4), 1, 1);
	assert.equal(finish(), null);
	scaleOf.close();
	assert.ok(worker.gone);
	assert.equal(finish(), undefined);
	assert.equal(scale(new Uint8Array(4), 1, 1)(), undefined, "nor what is asked later");
});

test("a picture to keep is answered when it is written, and comes back only to be shown", async () => {
	const made = { key: "k", size: 7, fresh: true, pixels: Uint8Array.of(1, 2, 3, 4) };
	const about = { name: "A", title: null, kind: "windows" };
	const told = [];
	let ready = false;
	const { scaleOf, worker, turn } = pair({
		windows: () =>
			Object.assign(() => assert.fail(), {
				keep: (options) => {
					told.push(options.about);
					return () => (ready ? made : null);
				},
			}),
	});
	const scale = scaleOf("windows", assert.fail);
	const pixels = new Uint8Array(4);
	const [quiet, shown] = [false, true].map((show) => scale.keep({ show, about }, pixels, 1, 1));
	turn();
	ready = true;
	turn();
	assert.deepEqual(await quiet, { key: "k", size: 7, fresh: true, out: undefined });
	assert.deepEqual(await shown, { key: "k", size: 7, fresh: true, out: made.pixels });
	assert.deepEqual(told, [about, about], "its name goes along");
	assert.equal(made.pixels.length, 4, "the worker's own stays");
	const { scaleOf: other, worker: lost } = pair({
		windows: (log) => Object.assign(() => assert.fail(), { keep: () => () => null, log }),
	});
	const never = other("windows", () => {}).keep({ show: false }, pixels, 1, 1);
	lost.dispatchEvent(Object.assign(new Event("error"), { message: "lost" }));
	assert.equal(await never, undefined, "nobody waits for ever");
	assert.equal(await other("windows", () => {}).keep({ show: false }, pixels, 1, 1), undefined);
	assert.equal(worker.gone, undefined);
});
