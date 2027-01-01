// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: vendored directories stand in for Interface.cpp:347–399 and
// GUIScript.cpp:13241–13250. The hosts use engine.lua instead of GemRB.cfg (r2275–76).
import { gameProfile } from "../games/index.js";
import {
	OVERRIDE_BG1,
	OVERRIDE_BG2,
	OVERRIDE_BG2EE,
	OVERRIDE_BGEE,
	OVERRIDE_HOW,
	OVERRIDE_IWD,
	OVERRIDE_IWD2,
	OVERRIDE_PST,
} from "./override/index.js";
import { correctSurges } from "./unhardcoded/bgee-texts.js";
import {
	IWDEE_GUI_ART_SCALE,
	PSTEE_GUI_ART_SCALE,
	PSTEE_OVERRIDE,
	UNHARDCODED_BG1,
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_BGEE,
	UNHARDCODED_HOW,
	UNHARDCODED_IWD,
	UNHARDCODED_IWD2,
	UNHARDCODED_IWDEE,
	UNHARDCODED_PST,
	UNHARDCODED_PSTEE,
} from "./unhardcoded/index.js";

// r2280: the EE ITEMTYPE in the game files describes sounds, not equipment
// slots. Supply GemRB's slot matrix above it without BG2's content fixes.
const eeOverride = Object.freeze({
	...OVERRIDE_BGEE,
	"itemtype.2da": OVERRIDE_BG2EE["itemtype.2da"],
});

// Keep an install's two packs together. Only directory aliases need a scripts entry.
// IWD:EE has two scripts of its own over the shared ones, PST:EE classic PST windows (port extensions).
// IWE-2: oversized GUI BAMs are reduced once in the resource cache.
const installs = {
	bgee: { mode: 0, override: eeOverride, tables: UNHARDCODED_BGEE, scripts: "bg2" },
	bg2ee: { mode: 1, override: OVERRIDE_BG2EE, tables: UNHARDCODED_BG2EE, scripts: "bg2" },
	iwdee: {
		mode: 2,
		override: eeOverride,
		tables: UNHARDCODED_IWDEE,
		scale: IWDEE_GUI_ART_SCALE,
	},
	pstee: {
		mode: 3,
		override: PSTEE_OVERRIDE,
		tables: UNHARDCODED_PSTEE,
		scripts: "pst",
		scale: PSTEE_GUI_ART_SCALE,
	},
	bg1: { override: OVERRIDE_BG1, tables: UNHARDCODED_BG1 },
	bg2: { override: OVERRIDE_BG2, tables: UNHARDCODED_BG2 },
	iwd: { override: OVERRIDE_IWD, tables: UNHARDCODED_IWD },
	how: { override: OVERRIDE_HOW, tables: UNHARDCODED_HOW, scripts: "iwd" },
	iwd2: { override: OVERRIDE_IWD2, tables: UNHARDCODED_IWD2 },
	pst: { override: OVERRIDE_PST, tables: UNHARDCODED_PST },
};

// Build the existing public indexes once, without inheriting keys for unknown types.
const byType = (field, adapt = (_type, value) => value) => {
	const result = Object.create(null);
	for (const [type, install] of Object.entries(installs)) {
		if (install[field] !== undefined) result[type] = adapt(type, install[field]);
	}
	return Object.freeze(result);
};
// SURGETEXT-1: a game with its own numbers for the messages of wild surges has them in its profile.
export const OVERRIDE_BY_TYPE = byType("override", (gameType, files) => {
	const { surgeTexts } = gameProfile({ gameType });
	if (!surgeTexts) return files;
	return Object.freeze({
		...files,
		"wildmag.2da": correctSurges(files["wildmag.2da"], surgeTexts),
	});
});
export const UNHARDCODED_BY_TYPE = byType("tables");
export const GUI_SCRIPT_GAME_DIR = byType("scripts");
export const GUI_ART_SCALE_BY_TYPE = byType("scale");

const modes = Object.entries(installs).filter(([, install]) => install.mode !== undefined);
export const TYPE_BY_MODE = Object.freeze(
	Object.fromEntries(modes.map(([type, install]) => [install.mode, type])),
);
export const MODE_HELP = modes
	.map(([type, install]) => `${install.mode} ${type.toUpperCase()}`)
	.join(", ");
// r2004, UE-RES-3: compatibility guesses never authorize game-specific mounts.
export const CLASSIC_FALLBACK = "bg2";
export const EE_FALLBACK = "bg2ee";
