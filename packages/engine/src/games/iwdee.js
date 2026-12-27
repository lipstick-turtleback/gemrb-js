// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — what was measured and corrected for IWD:EE (see index.js).
// Its window files are those of BG2:EE with small changes (231 of 475 windows are the same), so it
// starts from that profile. Its own measurements and string numbers are still to come.

import { bg2ee } from "./bg2ee.js";

/** @type {import("./index.js").GameProfile} */
export const iwdee = Object.freeze({ ...bg2ee });
