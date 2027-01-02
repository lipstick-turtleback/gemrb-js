// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MUSImporter/MUSImporter.cpp plugins/MUSImporter/MUSImporter.h
// Purpose: MUSImporter implementation for resource or engine plugin behavior.
// Readiness: seam
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/MUSImporter/MUSImporter.{h,cpp} (round 1190).
// MUSImporter is a MusicMgr plugin: it parses the playlist text under
// <GamePath>/music, walks entries with the loop/end law, and hands decoded
// sounds to the MusicLoop. File access and sound decoding are platform
// seams (rule 14): `services.openPlaylist(name)` returns a sync line reader,
// `services.getSound(name)` a SoundMgr resource holder.

import { isStar } from "../../core/ie_types.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { MusicMgr } from "../../core/MusicMgr.js";

// static char musicsubfolder[6] = "music" (MUSImporter.cpp:14)
const musicsubfolder = "music";

// MUSString = FixedSizeString<10> (MUSImporter.h:16) — 9 chars + terminator.
const MUS_SIZE = 9;

/** PLString (MUSImporter.h:21). */
class PLString {
	constructor() {
		this.PLFile = "";
		this.PLLoop = "";
		this.PLTag = "";
		this.PLEnd = "";
		this.soundID = 0; // :22
	}
}

const isblank = (ch) => ch === " " || ch === "\t"; // isblank (:63)

/**
 * Port deviation (rule 25; MUSLOOP-1): names in a playlist are compared without case. Upstream's MUSString compares with
 * case (MUSImporter.h:20, CString.h:86), and `chants` of BG1:EE loops to "a" while its only entry is "A".
 */
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

/** MUSImporter (MUSImporter.h:29). */
export class MUSImporter extends MusicMgr {
	/**
	 * @param {{
	 *   services?: { openPlaylist?: (name:string) => {readLine:()=>string|null}|null,
	 *                getSound?: (name:string) => object|null,
	 *                musicLoop?: object|null, audioDriverName?: string },
	 *   gamePath?: string,
	 *   log?: Function,
	 * }} [opts]
	 */
	constructor(opts = {}) {
		super();
		this.services = opts.services ?? {};
		this.gamePath = opts.gamePath ?? "";
		this.initialized = false; // Initialized (MUSImporter.h:31)
		this.playing = false; // Playing (:29)
		this.plName = ""; // PLName (:30)
		this.plNameNew = ""; // PLNameNew (:31)
		this.plInterrupted = ""; // port addition (FILMMUSIC-1)
		this.plPos = 0; // PLpos (:32)
		this.plNext = -1; // PLnext (:33)
		/** @type {PLString[]} */
		this.playlist = []; // playlist (:35)
		this.lastSound = 0xffffffff; // lastSound (:36)
	}

	/** Init (MUSImporter.cpp:30–34). */
	init() {
		this.initialized = true; // :31
		return true; // :32
	}

	/** OpenPlaylist (MUSImporter.cpp:46–134). */
	openPlaylist(name) {
		// :63 — already playing or already loaded: nothing to do
		if (this.playing || this.isCurrentPlayList(name)) return true;
		this.playlist = []; // :65
		this.plPos = 0; // :66
		this.plName = ""; // :67
		if (isStar(name)) return false; // :68–70
		// Port addition (QUIETLOG-1): what the SONGLIST.2DA of the Enhanced Editions names where there is no song,
		// and the row BLANK of the MUSIC.2DA of Icewind Dale II, whose file was never shipped.
		if (/^(missing|mx0000)(\.mus)?$/i.test(name)) {
			Log(LogLevel.MESSAGE, "MUSImporter", "No song here");
			return false;
		}

		const path = `${this.gamePath}/${musicsubfolder}/${name}`; // :71
		Log(LogLevel.MESSAGE, "MUSImporter", `Loading ${path}...`); // :72
		const str = this.services.openPlaylist?.(name); // :73 (FileStream::Open seam)
		if (!str) {
			Log(LogLevel.ERROR, "MUSImporter", `Didn't find playlist '${path}'.`); // :74–76
			return false;
		}

		// :78–86 — playlist display name, trailing blanks trimmed
		const nameLine = str.readLine() ?? "";
		this.plName = nameLine;
		let c = this.plName.length;
		while (c > 0) {
			if (isblank(this.plName[c - 1])) this.plName = this.plName.slice(0, c - 1);
			else break;
			c--;
		}

		// :88–89 — entry count. r1626 MP-D2: upstream reads with ReadLine(line, 5)
		// (DataStream.cpp:120 reads at most maxlen-1 = 4 chars), so atoi caps the
		// count at 9999 — mirror that instead of parsing the whole line, and stop
		// at EOF (rule 21: bounded loop, bounded playlist).
		const countLine = str.readLine() ?? "";
		let count = parseInt(countLine.slice(0, 4), 10);
		if (!Number.isFinite(count)) count = 0; // atoi (:89)

		while (count !== 0) {
			// :91–137 — one entry: PLFile [PLTag [@PLLoop]] PLEnd
			const line = str.readLine();
			if (line === null) {
				// r1626 MP-D2: EOF mid-playlist — upstream caps the count at 4 chars so
				// this only happens on a truncated file; stop with a rule-12 log.
				Log(
					LogLevel.WARNING,
					"MUSImporter",
					`playlist '${path}': EOF after ${this.playlist.length} of ${count} remaining entries`,
				);
				break;
			}
			let i = 0;
			const len = line.length;
			const pls = new PLString();

			// :94–102 — PLFile token, then skip blanks
			let p = 0;
			while (i < len) {
				if (!isblank(line[i])) {
					pls.PLFile += line[i++]; // :96
					p++;
				} else {
					while (i < len && isblank(line[i])) i++; // SKIP_BLANKS (:62–68)
					break;
				}
			}

			if (i < len && line[i] !== "@") {
				// :105–114 — tag token; a following '@' aliases the loop to the tag
				const tag = this.#fillVar(line, i);
				i += tag.consumed; // r1626 MP-D6: advance by the raw token length (:55–63)
				pls.PLTag = tag.value;
				while (i < len && isblank(line[i])) i++; // SKIP_BLANKS (:107)
				if (line[i] === "@") {
					// :108–110 — `pls.PLLoop = pls.PLTag;`: the *string* slot is
					// copied, not the token record (r1648 W10-PLG-2: storing the
					// `{value, consumed}` record made the next line's
					// `pls.PLLoop.slice(0, MUS_SIZE)` throw on real data).
					pls.PLLoop = tag.value;
					// cpp leaves the pointer at '@'; the token-skip below absorbs it
				} else {
					const loop = this.#fillVar(line, i); // :112
					i += loop.consumed; // r1626 MP-D6
					pls.PLLoop = loop.value;
				}
				while (i < len && isblank(line[i])) i++; // SKIP_BLANKS (:114)
			} else {
				pls.PLTag = ""; // :116–118
				pls.PLLoop = "";
			}
			// :121–127 — skip the (optional) loop token, land on PLEnd
			while (i < len) {
				if (!isblank(line[i])) i++;
				else {
					while (i < len && isblank(line[i])) i++;
					break;
				}
			}
			const ple = this.#fillVar(line, i); // :128
			i += ple.consumed; // r1626 MP-D6
			pls.PLEnd = ple.value;
			pls.PLFile = pls.PLFile.slice(0, MUS_SIZE); // MUSString cap (:53–60)
			pls.PLTag = pls.PLTag.slice(0, MUS_SIZE);
			pls.PLLoop = pls.PLLoop.slice(0, MUS_SIZE);
			pls.PLEnd = pls.PLEnd.slice(0, MUS_SIZE);
			this.playlist.push(pls); // :130
			count--; // :131
		}
		return true; // :138
	}

	// fillVar (:55–63): copy non-blank chars into a fixed slot, terminate.
	// r1626 MP-D6: returns { value, consumed } — value is capped at MUS_SIZE
	// (var[var.Size-1] = 0, :60) but `consumed` is the RAW token length, because
	// upstream advances its read pointer past every non-blank char of the token
	// regardless of the write index (:55–63).
	#fillVar(line, from) {
		let out = "";
		let i = from;
		while (i < line.length) {
			if (line[i] === " " || line[i] === "\t") break; // !isblank (:57)
			out += line[i++]; // :58
		}
		return { value: out.slice(0, MUS_SIZE), consumed: i - from }; // :60
	}

	/**
	 * The entry that entry `pos` jumps to: the first whose file has the name of the loop (:146–151, :212–217). Port
	 * addition: without such a one upstream goes on with whatever number is left, also of another playlist; here the
	 * piece repeats itself.
	 */
	#loopTarget(pos) {
		const { PLLoop } = this.playlist[pos];
		const found = this.playlist.findIndex((entry) => sameName(entry.PLFile, PLLoop));
		if (found !== -1) return found;
		Log(
			LogLevel.WARNING,
			"MUSImporter",
			`playlist '${this.plName}' has no '${PLLoop}' to go on with`,
		);
		return pos;
	}

	/** Start (MUSImporter.cpp:141–157). */
	start() {
		if (this.playing) return; // :143
		if (this.playlist.length === 0) return; // :144
		if (!this.plName) {
			if (!this.plInterrupted) {
				Log(LogLevel.MESSAGE, "MUSImporter", "Start: no music was interrupted, so none goes on");
				return;
			}
			this.plName = this.plInterrupted; // FILMMUSIC-1
		}
		this.plPos = 0; // :145
		if (this.playlist[this.plPos].PLLoop) {
			this.plNext = this.#loopTarget(this.plPos); // :146–151
		} else {
			// :152–155 — sequential, wrapping
			this.plNext = this.plPos + 1;
			if (this.plNext >= this.playlist.length) this.plNext = 0;
		}
		this.#playMusicPos(this.plPos); // :156
		this.lastSound = this.playlist[this.plPos].soundID; // :157 (unsaved here)
		this.playing = true; // :158
	}

	/** End (MUSImporter.cpp:161–174). */
	end() {
		if (!this.playing) return; // :161
		if (this.playlist.length === 0) return; // :162
		// Port deviation (rule 25; ENDTWICE-1): the ending already plays. Upstream looks for it again, without the name
		// cleared below, finds nothing and cuts the music off; so does a party that passes two areas quickly.
		if (!this.plName && this.plNext === -1) return;
		const cur = this.playlist[this.plPos]; // :163
		if (cur.PLEnd && !sameName(cur.PLEnd, "end")) {
			this.#playMusicName(cur.PLEnd); // :164
		} else {
			this.hardEnd(); // :166
		}
		this.plName = ""; // :168
		this.plNext = -1; // :169
	}

	/** HardEnd (MUSImporter.cpp:175–181). */
	hardEnd() {
		// Port deviation (rule 25; FILMMUSIC-1): keep the name of a playlist cut off in the middle, so that
		// start() can go on with it. Upstream clears it, looks for "/A" after every film and stays silent.
		this.plInterrupted = this.playing && this.plNext !== -1 ? this.plName : "";
		this.#musicLoop()?.stop?.(); // :175
		this.playing = false; // :176
		this.plName = ""; // :177
		this.plPos = 0; // :178
	}

	/** SwitchPlayList (MUSImporter.cpp:184–203) — nonzero on error. */
	switchPlayList(name, hard) {
		if (this.playing) {
			// "don't do anything if the requested song is already playing" (:184–187)
			if (this.isCurrentPlayList(name)) return 0; // :185–187
			if (hard)
				this.hardEnd(); // :188–190
			else this.end(); // :191
			// "if still playing, then don't insist on trying to open it now" (:192–198)
			if (this.playing) {
				this.plNameNew = name; // :194
				return 0; // :195
			}
		}
		if (this.openPlaylist(name)) {
			this.start(); // :199
			return 0; // :200
		}
		return -1; // :202
	}

	/** PlayNext (MUSImporter.cpp:212–243). */
	playNext() {
		if (!this.playing) return; // :206–208
		if (this.plNext !== -1) {
			this.#playMusicPos(this.plNext); // :210
			this.plPos = this.plNext; // :211
			if (this.playlist[this.plPos].PLLoop) {
				this.plNext = this.#loopTarget(this.plPos); // :212–217
			} else {
				// :219–224 — "end" sets -1, else advance; the unsigned cast then wraps
				// -1 (0xFFFFFFFF) >= size back to 0, so an "end"-tagged entry RESTARTS
				// the playlist at 0 (upstream quirk, preserved)
				if (sameName(this.playlist[this.plNext].PLEnd, "end")) this.plNext = -1;
				else this.plNext = this.plPos + 1;
				if (this.plNext >>> 0 >= this.playlist.length) this.plNext = 0; // :225–227
			}
		} else {
			this.playing = false; // :226
			// "start new music after the old faded out" (:227–233)
			if (this.plNameNew) {
				if (this.openPlaylist(this.plNameNew)) this.start();
				this.plNameNew = ""; // :232
			}
		}
	}

	// PlayMusic(int pos) (MUSImporter.cpp:237–240).
	#playMusicPos(pos) {
		this.#playMusicName(this.playlist[pos].PLFile); // :239
	}

	/** PlayMusic(const ResRef&) (MUSImporter.cpp:242–262). */
	#playMusicName(name) {
		let fName;
		// MUSImporter.cpp:264–270 — `strnicmp`, i.e. case-insensitive (AUD-F2, r2111).
		const lower = name.toLowerCase();
		if (lower.startsWith("mx9000")) {
			fName = `mx9000/${name}`; // :244–246 (iwd2)
		} else if (lower.startsWith("mx0000")) {
			fName = `mx0000/${name}`; // :247–249 (iwd)
		} else if (!lower.startsWith("spc")) {
			// :250–253 (bg2) — file = PLName + name, path = PLName/file
			fName = `${this.plName}/${this.plName}${name}`;
		} else {
			fName = name; // :254–256
		}

		const sound = this.services.getSound?.(fName) ?? null; // :258
		if (sound && (this.services.audioDriverName ?? "none") !== "none") {
			this.#musicLoop()?.load?.(sound); // :259–261
			Log(LogLevel.MESSAGE, "MUSImporter", `Playing ${fName}...`); // :260
		} else {
			// :262–263 — r1626 MP-D3: rule-12 port addition (upstream is silent here):
			// name the refusal instead of dropping it.
			Log(
				LogLevel.WARNING,
				"MUSImporter",
				`Cannot play '${name}': sound missing or audio driver 'none' (:262–263)`,
			);
			this.#musicLoop()?.stop?.(); // :262–263
		}
	}

	/** IsPlaying (MUSImporter.h:65–65). */
	isPlaying() {
		return this.playing; // :53
	}

	/** IsCurrentPlayList (MUSImporter.cpp:276–280) — ignores the ".mus" suffix. */
	isCurrentPlayList(name) {
		// :267–268 — `strnicmp(name, plName, len)`; both sides fold case (AUD-F2, r2111).
		return (
			name.toLowerCase().startsWith(this.plName.toLowerCase()) &&
			name.length - 4 === this.plName.length
		);
	}

	#musicLoop() {
		return this.services.musicLoop ?? null;
	}
}
