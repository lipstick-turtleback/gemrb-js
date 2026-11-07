// Human-readable actor labels for debug output ("MEPHIT#1004") — mirrors how
// GemRB's logs name actors (e.g. Actor.cpp:4658 uses GetName()).
// SPDX-License-Identifier: GPL-2.0-or-later

export function describeActor(a) {
	if (!a) return "null";
	const name = a.scriptName || a.name || "";
	const id = a.globalId ?? "?";
	return name ? `${name.toUpperCase()}#${id}` : `#${id}`;
}
