// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GameCheck.py — game-family and installation probes the
// GUI scripts branch on. Upstream reads the `GemRB` module globals; the port
// takes the same values through a `svc` seam that mirrors the GUIScript facade:
//   gameType             GemRB.GameType ("bg2", "bg2ee", "demo", …)
//   getVar(name)         GemRB.GetVar (GUI dictionary)
//   hasResource(name, type, silent?)  GemRB.HasResource
//   getSystemVariable(id)             GemRB.GetSystemVariable (SV_GAMEPATH)
//   readTextFile(path)                platform seam for weidu.log
//   bg2Demo              the `GemRB.BG2Demo` flag
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { RES } from "./ieRestype.js";

/** GUIDefines.py:316–318 — the GetSystemVariable ids GUI scripts ask for. */
export const SV_WIDTH = 1;
export const SV_HEIGHT = 2;
const SV_GAMEPATH = 3;

/** GameCheck.py:13 `GemRB.GetVar("MaxPartySize")`. The value lives in the GUI
 * dictionary at runtime; InterfaceConfig keeps the same authored default (6,
 * clamped to 1–10 in InterfaceConfig.js:93/158). */
export const MAX_PARTY_SIZE = 6;

/** GameCheck.MAX_PARTY_SIZE resolved through the dictionary, with the authored
 * default when the value is not set. */
export function maxPartySize(svc) {
	return svc?.getVar?.("MaxPartySize") ?? MAX_PARTY_SIZE;
}

/**
 * `min(6, MAX_PARTY_SIZE)` — the portrait block's stride in the save and load windows
 * (`GUISAVE.py:76–79`, `GUILOAD.py:55–56`). One home, because the save page, the load page and the
 * PST/IWD2 variants each spelled it themselves and two of them read a constant instead
 * (SVLW56-2, r2149).
 * @param {object} svc the GUI-script facade
 * @returns {number} the stride
 */
export function portraitsPerRow(svc) {
	return portraitStride(maxPartySize(svc));
}

/**
 * The arithmetic of {@link portraitsPerRow} for a caller that already holds `MAX_PARTY_SIZE`
 * (the bg2 load page takes it as an option). `min(6, MAX_PARTY_SIZE)` — `GUILOAD.py:55–56`,
 * `GUISAVE.py:76–79`. bg2's `GUILOAD.js` spelled its own copy with `|| 6` after round 56 made
 * this the one home (RV59-2, r2153).
 * @param {unknown} maxParty the `MaxPartySize` value
 * @returns {number} the stride
 */
export function portraitStride(maxParty) {
	return Math.min(6, Number(maxParty) || 0);
}

function gameType(svc) {
	return svc?.gameType ?? "";
}

/** IsPST (GameCheck.py:15–16). */
export function isPST(svc) {
	// Port extension (decisions.md 2026-12-14): PST:EE runs the pst scripts against the classic
	// PST CHU packs it ships, so it takes every pst branch, as iwdee takes the bg2ee ones (r2275).
	// IsPSTEE stays the EE-only test.
	const t = gameType(svc);
	return t === "pst" || t === "pstee";
}

/** IsIWD (GameCheck.py:18–19). */
export function isIWD(svc) {
	return gameType(svc) === "iwd";
}

/** IsHOW (GameCheck.py:21–22). */
export function isHOW(svc) {
	return gameType(svc) === "how";
}

/** IsIWD1 (GameCheck.py:24–25) — IWD and HOW share the game. */
export function isIWD1(svc) {
	const t = gameType(svc);
	return t === "iwd" || t === "how";
}

/** IsIWD2 (GameCheck.py:27–28). */
export function isIWD2(svc) {
	return gameType(svc) === "iwd2";
}

/** IsBG1 (GameCheck.py:30–31). */
export function isBG1(svc) {
	return gameType(svc) === "bg1";
}

/** IsBG1OrEE (GameCheck.py:33–34). */
export function isBG1OrEE(svc) {
	const t = gameType(svc);
	return t === "bg1" || t === "bgee";
}

/** IsBG2 (GameCheck.py:36–37). */
export function isBG2(svc) {
	return gameType(svc) === "bg2";
}

/** IsBG2OrEE (GameCheck.py:39–40). */
export function isBG2OrEE(svc) {
	const t = gameType(svc);
	return t === "bg2" || t === "bg2ee";
}

/** IsBG2EE (GameCheck.py:42–43). */
export function isBG2EE(svc) {
	return gameType(svc) === "bg2ee";
}

/** IsBGEE (GameCheck.py:45–46). */
export function isBGEE(svc) {
	return gameType(svc) === "bgee";
}

/** IsPSTEE (GameCheck.py:48–49). */
export function isPSTEE(svc) {
	return gameType(svc) === "pstee";
}

/** IsAnyEE (GameCheck.py:51–52). */
export function isAnyEE(svc) {
	return isBG2EE(svc) || isBGEE(svc) || isIWDEE(svc) || isPSTEE(svc);
}

/** IWD:EE (port extension, r2275; decisions.md) — no GameCheck.py counterpart. */
export function isIWDEE(svc) {
	return gameType(svc) === "iwdee";
}

/** IsBG2Demo (GameCheck.py:54–55) — the `BG2Demo` attribute flag. */
export function isBG2Demo(svc) {
	return svc?.bg2Demo === true;
}

/** IsGemRBDemo (GameCheck.py:57–58). */
export function isGemRBDemo(svc) {
	return gameType(svc) === "demo";
}

/** IsBGT (GameCheck.py:60–63) — a PlayMode row under BGT or Tutu. */
export function isBGT(svc, mode) {
	const modes = { bg1: 0, soa: 1, tob: 2 };
	const index = modes[mode];
	if (index === undefined) {
		// Python raises KeyError upstream; the port logs and refuses (rule 12).
		Log(LogLevel.ERROR, "GameCheck", "IsBGT: unknown play mode {}", mode);
		return false;
	}
	const bgt = hasBGT(svc) || hasTutu(svc);
	return bgt && svc?.getVar?.("PlayMode") === index;
}

// Port deviation (owner directive, IWDCAMPAIGN-1): the shared EE installation
// includes worldm25 and startbp even without these campaigns (GameCheck.py:65–72).
function usesIcewindCampaigns(svc) {
	return isIWDEE(svc) || isIWD1(svc) || isIWD2(svc);
}

/** IsTOB (GameCheck.py:65–66) — the ToB world map plus an unset oldgame. */
export function isTOB(svc) {
	return (
		!usesIcewindCampaigns(svc) &&
		Boolean(svc?.hasResource?.("worldm25", RES.RES_WMP)) &&
		svc?.getVar?.("oldgame") === 0
	);
}

/**
 * Whether the campaign being started is BG2:EE's The Black Pits II. Port addition (owner request
 * 2026-12-23): GemRB leaves its menu button unwired (Start.py:60), so the port follows the game's
 * own data instead — STARTBP.2DA (area, position, XP) and TBPPARTY.2DA (the default party).
 */
export function isBlackPits(svc) {
	return !usesIcewindCampaigns(svc) && svc?.getVar?.("BlackPits") === 1;
}

/** STARTBP.2DA's opening area, or "" when the game has no such table. */
export function blackPitsStartArea(svc) {
	if (usesIcewindCampaigns(svc)) return "";
	const table = svc?.loadTable?.("startbp") ?? svc?.gameData?.loadTable?.("startbp", true);
	return String(table?.queryField(table.getRowIndex("START_AREA"), "VALUE") ?? "").toUpperCase();
}

/**
 * Port addition (TUTORIAL-1): whether the area of the tutorial is there. Every Enhanced Edition names one in STARTARE.2DA,
 * and Icewind Dale's names the area of Baldur's Gate, which it does not have.
 */
export function hasTutorial(svc) {
	const table = svc?.loadTable?.("STARTARE") ?? svc?.gameData?.loadTable?.("STARTARE", true);
	const area = table?.queryField(table.getRowIndex("START_AREA_TUTORIAL"), "VALUE");
	return Boolean(area) && Boolean(svc.hasResource?.(area, RES.RES_ARE, true));
}

/**
 * Port addition: whether the running game, new or loaded, is The Black Pits. The menu variable above
 * is no guide for a loaded game, so this reads the game: the hero stands in STARTBP's opening area, or
 * the campaign's own capture global (set by OHBCUT00 in that area) has started.
 */
export function inBlackPits(svc) {
	const start = blackPitsStartArea(svc);
	if (!start) return false;
	const hero = svc.game?.getPC?.(0, false);
	if (String(hero?.AreaName ?? "").toUpperCase() === start) return true;
	return (svc.game?.getGlobal?.("OHB_BP2_CAPTURE", 0) ?? 0) > 0;
}

/** UsesBG2GUI (GameCheck.py:68–69). */
export function usesBG2GUI(svc) {
	const t = gameType(svc);
	// iwdee (r2275, port extension): the EE CHUs are BG2-layout windows, as for bgee.
	return t === "bg2" || t === "bg2ee" || t === "bgee" || t === "iwdee" || isBG2Demo(svc);
}

/** HasTOB (GameCheck.py:71–72). */
export function hasTOB(svc) {
	return (
		!isBGEE(svc) &&
		!usesIcewindCampaigns(svc) &&
		Boolean(svc?.hasResource?.("worldm25", RES.RES_WMP))
	);
}

/** HasHOW (GameCheck.py:74–75). */
export function hasHOW(svc) {
	return Boolean(svc?.hasResource?.("expmap", RES.RES_WMP));
}

/** HasTOTL (GameCheck.py:77–78). */
export function hasTOTL(svc) {
	return Boolean(svc?.hasResource?.("ar9700", RES.RES_ARE));
}

/** HasBGT (GameCheck.py:80–81). */
export function hasBGT(svc) {
	return Boolean(svc?.hasResource?.("ar7200", RES.RES_ARE));
}

/** HasTutu (GameCheck.py:83–84). */
export function hasTutu(svc) {
	return Boolean(svc?.hasResource?.("fw0125", RES.RES_ARE));
}

/** HasTOTSC (GameCheck.py:86–87). */
export function hasTOTSC(svc) {
	return Boolean(svc?.hasResource?.("toscst", RES.RES_2DA));
}

/** HasCA (GameCheck.py:89–90). */
export function hasCA(svc) {
	return Boolean(svc?.hasResource?.("tclute01", RES.RES_ITM));
}

/**
 * HasMod (GameCheck.py:92–109) — no marker files exist, so scan weidu.log for
 * the mod name outside an "Uninstalled" line. The file read is a platform seam
 * (`svc.readTextFile`, latin-1 decoded by the host); the build path uses "/"
 * like every other engine path, hosts map it to their separator.
 */
export function hasMod(svc, modName) {
	// GemRB.GetSystemVariable(SV_GAMEPATH) answers the path or, when it is unset, the int 0
	// (GUIScript.cpp:9709–9715) — `os.path.join(0, "weidu.log")` raises upstream, so the port names
	// the miss and keeps the InterfaceConfig default "." (InterfaceConfig.h:38).
	const raw = svc?.getSystemVariable?.(SV_GAMEPATH);
	const gamePath = typeof raw === "string" && raw.length ? raw : null;
	if (gamePath === null && raw !== 0 && raw !== undefined) {
		Log(LogLevel.WARNING, "GameCheck", "HasMod: SV_GAMEPATH is not a path ({})", raw);
	}
	const base = gamePath ?? ".";
	const weiduLogPath = `${base}/weidu.log`;
	const readTextFile = svc?.readTextFile;
	if (!readTextFile) {
		Log(
			LogLevel.WARNING,
			"GameCheck",
			"HasMod: no readTextFile seam; cannot check {} in {}",
			modName,
			weiduLogPath,
		);
		return false;
	}
	let weiduLog;
	try {
		weiduLog = readTextFile(weiduLogPath);
	} catch (e) {
		Log(LogLevel.WARNING, "GameCheck", "HasMod: cannot read {}: {}", weiduLogPath, e?.message);
		return false;
	}
	if (!weiduLog) {
		// OSError upstream is silent; the port marks the normal unmodded case.
		Log(LogLevel.DEBUG, "GameCheck", "HasMod: {} not present", weiduLogPath);
		return false;
	}
	for (const line of String(weiduLog).split(/\r?\n/)) {
		if (line.includes(modName) && !line.includes("Uninstalled")) return true;
	}
	return false;
}

/** HasWideScreenMod (GameCheck.py:112–114). */
export function hasWideScreenMod(svc) {
	return hasMod(svc, "~WIDESCREEN/");
}

/** HasTobEx (GameCheck.py:115–116). */
export function hasTobEx(svc) {
	return hasMod(svc, "~TOBEX/");
}
