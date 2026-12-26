// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/GUIScript/PythonConversions.cpp plugins/GUIScript/PythonConversions.h
// Purpose: PythonConversions implementation for resource or engine plugin behavior.
// Readiness: replaced
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";

/**
 * ColorFromPy (PythonConversions.cpp:16–39) — a script colour dict `{r, g, b[, a]}` to a Color.
 * A missing channel reads `PyLong_AsLong(NULL) == -1`, which the `== -1 ? 0` guard turns into 0;
 * a missing `a` is 0xff, so a three-channel dict is opaque. `Clamp<unsigned char>` converts the
 * long to `unsigned char` before it clamps, so out-of-range values wrap mod 256. Anything that
 * is not a dict is `Color()`; upstream is silent there, the port logs it (rule 12).
 * @param {{r?: number, g?: number, b?: number, a?: number} | null | undefined} obj
 */
export function colorFromPy(obj) {
	if (!obj || typeof obj !== "object") {
		Log(LogLevel.WARNING, "GUIScript", "ColorFromPy: {} is not a colour dict", String(obj));
		return new Color();
	}
	const channel = (v) => (v === undefined || v === -1 ? 0 : Math.trunc(v) & 0xff);
	return new Color(
		channel(obj.r),
		channel(obj.g),
		channel(obj.b),
		obj.a === undefined ? 0xff : channel(obj.a),
	);
}
