// SPDX-License-Identifier: GPL-2.0-or-later
// Which projects a change can break (docs/engine/plans/package-split-plan.md).

import { execFileSync } from "node:child_process";
import { packageOf, withUsers } from "./projects.js";

/** What every project stands on without saying so. */
const EVERYTHING = /^(?:package(?:-lock)?\.json|\.nvmrc|packages\/test-kit\/.*)$/;

/**
 * @param {import("./projects.js").Project[]} projects
 * @param {string[]} files that changed, from the root
 * @param {{ only?: boolean }} [options] `only`: without the projects that use the changed ones
 * @returns {{ changed: object[], chosen: object[], skipped: object[], why: string|null }} `why`: the file that means everything
 */
export function affected(projects, files, { only = false } = {}) {
	const why = files.find((file) => EVERYTHING.test(file)) ?? null;
	const changed = [...new Set(files.map((file) => packageOf(projects, file)))];
	const chosen = why && !only ? projects : only ? changed : withUsers(projects, changed);
	return { changed, chosen, skipped: projects.filter((p) => !chosen.includes(p)), why };
}

/** The files that differ from where this branch left `since`: committed, not committed, and new ones. */
export function changedFiles(root, since) {
	const git = (...args) =>
		execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 2 ** 28 });
	const base = git("merge-base", since, "HEAD").trim();
	// a moved file counts at both places
	const changed = git("diff", "--name-only", "--no-renames", "-z", base);
	const added = git("ls-files", "--others", "--exclude-standard", "-z");
	return [...new Set(`${changed}${added}`.split("\0").filter(Boolean))].sort();
}
