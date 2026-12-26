// SPDX-License-Identifier: GPL-2.0-or-later
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
/** The expected pictures, and the new ones as they are drawn: git shows the difference. */
export const PICTURES = fileURLToPath(new URL("../approved", import.meta.url));
/** The page with all of them. It can be deleted at any time. */
export const SHEET = join(ROOT, "grb-tmp/release-check");
/** Holds the reason when a scene could not be drawn. */
export const failureOf = (id) => join(SHEET, `${id}.failed`);
