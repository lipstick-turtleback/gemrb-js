// SPDX-License-Identifier: GPL-2.0-or-later
import { clicks, key, play, scene, select, settle } from "./scene-steps.js";

const panel = (id, title, ...steps) =>
	scene("iwdee")(`iwdee-${id}`, title, "iwdee-easthaven", [...steps, ...settle()], {
		game: "iwdee",
		firstRun: true,
	});
const options = (id, title, ...buttons) =>
	panel(id, title, key("o"), play(200), ...clicks(...buttons));

export const IWDEE = [
	options("gameplay", "Gameplay settings", "GAMEPLAY"),
	options("options", "Options in Easthaven"),
	options("feedback", "Feedback settings", "GAMEPLAY", "FEEDBACK"),
	options("autopause", "Auto-pause settings", "GAMEPLAY", "AUTO-PAUSE"),
	options("enhancements", "GemRB enhancements", "GEMRB OPTIONS", "ENHANCEMENTS"),
	options("hidden", "Hidden settings", "GEMRB OPTIONS", "HIDDEN OPTIONS"),
	panel("mage-book", "Mage spells", select(2), key("w")),
	panel("priest-book", "Priest spells", select(1), key("p")),
	panel(
		"portrait",
		"Portrait selection",
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "APPEARANCE"),
	),
	panel("journal", "Journal in Easthaven", key("j")),
];
