// SPDX-License-Identifier: GPL-2.0-or-later
// HomePath/UserProfilePath (VFS.cpp:520–586) over an injected environment, and the absolute
// paths the profile folder needs on the write seam (it lives outside the install root).

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { homePathFromEnv, NodeFilesystem, userProfilePathFromEnv } from "../src/filesystem.js";

test("HomePath prefers HOME, then HOMEDRIVE+HOMEPATH, else empty (VFS.cpp:520–547)", () => {
	assert.equal(homePathFromEnv({ HOME: "/home/alb" }), "/home/alb");
	assert.equal(homePathFromEnv({ HOMEDRIVE: "C:", HOMEPATH: "\\Users\\alb" }), "C:\\Users\\alb");
	assert.equal(homePathFromEnv({}), "", "no home at all");
	assert.equal(homePathFromEnv({ HOMEDRIVE: "C:" }), "", "a drive alone is not a home");
});

test("UserProfilePath follows the platform arms (VFS.cpp:549–586)", () => {
	assert.equal(
		userProfilePathFromEnv({ HOME: "/Users/alb" }, () => false, "darwin"),
		join("/Users/alb", "Documents"),
		"macOS without an App Store container falls back to Documents",
	);
	const container = join(
		"/Users/alb",
		"Library",
		"Containers",
		"com.beamdog.baldursgateIIenhancededition",
		"Data",
		"Documents",
	);
	assert.equal(
		userProfilePathFromEnv({ HOME: "/Users/alb" }, (p) => p === container, "darwin"),
		container,
		"the first App Store container that exists wins (:531–542)",
	);
	assert.equal(
		userProfilePathFromEnv({ HOME: "/Users/alb" }, () => false, "win32"),
		join("/Users/alb", "Documents"),
	);
	assert.equal(
		userProfilePathFromEnv({ HOME: "/home/alb", XDG_DATA_HOME: "/xdg" }, () => false, "linux"),
		"/xdg",
		"XDG_DATA_HOME overrides the fallback",
	);
	assert.equal(
		userProfilePathFromEnv({ HOME: "/home/alb" }, () => false, "linux"),
		join("/home/alb", ".local", "share"),
	);
	assert.equal(
		userProfilePathFromEnv({}, () => false, "linux"),
		"",
		"no home → no profile",
	);
});

test("OWNFOLDER-1: GRB_USER_PROFILE stands in for the player's folder, and empty means none", () => {
	const env = (GRB_USER_PROFILE) => ({ HOME: "/Users/alb", GRB_USER_PROFILE });
	const never = () => assert.fail("no folder of the player is looked at");
	assert.equal(userProfilePathFromEnv(env("/elsewhere"), never, "darwin"), "/elsewhere");
	assert.equal(userProfilePathFromEnv(env(""), never, "darwin"), "");
	assert.equal(new NodeFilesystem(".").userProfilePath(), "", "and that is how every test runs");
});

test("the profile folder sits outside the install root and is written absolutely", (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-profile-root-"));
	const profileRoot = mkdtempSync(join(tmpdir(), "grb-profile-home-"));
	t.after(() => {
		rmSync(root, { recursive: true, force: true });
		rmSync(profileRoot, { recursive: true, force: true });
	});
	const fs = new NodeFilesystem(root);
	const profile = join(profileRoot, "Documents", "Baldur's Gate II - Enhanced Edition");

	assert.equal(fs.isDirectorySync(profile), false, "not there yet");
	assert.equal(fs.makeDirectorySync(profile), false, "mkdir needs its parent (:452)");
	assert.equal(fs.makeDirectorySync(join(profileRoot, "Documents")), true);
	assert.equal(fs.makeDirectorySync(profile), true);
	assert.equal(fs.isDirectorySync(profile), true, "absolute path, read back");
	assert.equal(fs.makeDirectorySync(profile), true, "existing directory, any case (EEXIST)");

	// The home arm mounts these under the profile folder (Interface.cpp:217–238); each must be
	// creatable from the absolute profile path, not the install root.
	for (const dir of ["Movies", "Portraits", "Sounds", "Scripts", "Override"]) {
		assert.equal(fs.makeDirectorySync(join(profile, dir)), true, `${dir} under the profile`);
	}
	assert.equal(fs.isDirectorySync(join(profile, "override")), true, "case-insensitive read");
	assert.equal(
		fs.isDirectorySync(join(root, "Documents")),
		false,
		"nothing leaked into the install",
	);
});
