// SPDX-License-Identifier: GPL-2.0-or-later
// The options of the training's commands (packages/shadow-finder-training/README.md).
import assert from "node:assert/strict";
import test from "node:test";
import { filesOf, IN_GAME, networkToMeasure, OUTPUT, readArguments } from "../settings.js";

test("an unknown option, a wrong size and a missing value are refused before hours are lost", () => {
	const known = { hours: "8", size: undefined, new: false };
	assert.deepEqual(readArguments([], known), known);
	assert.deepEqual(readArguments(["--hours", "2", "--new", "--size", "large"], known), {
		hours: "2",
		size: "large",
		new: true,
	});
	assert.throws(() => readArguments(["--minutes", "60"], known), /no --minutes, only --hours/);
	assert.throws(() => readArguments(["--size", "huge"], known), /mini or small or normal or large/);
	assert.throws(() => readArguments(["--hours"], known), /--hours needs a value/);
	assert.throws(() => readArguments(["--size"], known), /--size needs a value/);
	assert.throws(() => readArguments(["--new", "yes"], known), /--new needs no value/);
	assert.throws(() => readArguments(["60"], known), /"60" belongs to no option/);
	const only = { only: undefined };
	assert.equal(readArguments(["--only", "real"], only).only, "real");
	assert.throws(() => readArguments(["--only", "both"], only), /real or generated, not both/);
});

test("each size has its folder, and what is asked for has to be there", () => {
	const mini = readArguments(["--size", "mini"], { size: undefined });
	assert.equal(filesOf(mini).network, `${OUTPUT}/mini/shadow-finder.bin`);
	assert.equal(filesOf({}).network, `${OUTPUT}/normal/shadow-finder.bin`);
	assert.equal(filesOf({ size: "large" }).network, `${OUTPUT}/large/shadow-finder.bin`);
	assert.equal(filesOf({ only: "real" }).network, `${OUTPUT}/only-real/shadow-finder.bin`);
	assert.equal(filesOf({ size: "large", folder: "try" }).measured, `${OUTPUT}/try/measured`);
	const [there, missing] = [() => true, () => false];
	assert.equal(networkToMeasure({}, there), filesOf({}).network);
	assert.equal(networkToMeasure({}, missing), IN_GAME);
	assert.throws(
		() => networkToMeasure({ size: "large" }, missing),
		/no packages\/shadow-finder-training\/_output_\/large/,
	);
});
