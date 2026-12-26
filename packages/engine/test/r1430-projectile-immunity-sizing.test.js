// r1430 — Actor ctor sizes projectileImmunity from the ProjectileServer's
// GetHighestProjectileNumber (Actor.cpp:284–285 `projectileImmunity.resize(...)`).
// boot now wires services.projectileServer, so real boots no longer hit the
// fallback WARNING; headless actors without the seam still log once (rule 12).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Actor } from "../src/index.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

test("r1430 Actor sizes projectileImmunity from getHighestProjectileNumber (Actor.cpp:284)", () => {
	const { lines, result: actor } = capture(
		() =>
			new Actor({ projectileServer: { getHighestProjectileNumber: () => 7 }, getString: () => "" }),
	);
	assert.equal(actor.projectileImmunity.length, 7, "resized to the server count");
	assert.ok(
		actor.projectileImmunity.every((v) => v === false),
		"value-initialized false like resize",
	);
	assert.ok(
		!lines.some((l) => l.includes("projectileImmunity")),
		`no fallback warning when the seam is wired: ${JSON.stringify(lines)}`,
	);
	// reads/writes behave like the resized vector
	assert.equal(actor.isProjectileImmune?.(3) ?? actor.projectileImmunity[3] === true, false);
	actor.projectileImmunity[3] = true;
	assert.equal(actor.projectileImmunity[3], true);
});

test("r1430 without the seam the actor logs the missing-service WARNING once and continues", () => {
	const { lines, result: actor } = capture(() => new Actor({ getString: () => "" }));
	assert.deepEqual(actor.projectileImmunity, []);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("WARNING [Actor]") && l.includes("getHighestProjectileNumber service missing"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
});
