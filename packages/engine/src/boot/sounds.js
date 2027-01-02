// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Sounds and music as bytes of the game: which file, which of its takes, how long.

import { LOG_LEVEL, logTo, mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { AcmReader, isAcmSound } from "@gemrb-js/formats/plugins/ACMReader/ACMReader.js";
import {
	isOggSound,
	OggReader,
	oggSoundInfo,
} from "@gemrb-js/formats/plugins/OGGReader/OGGReader.js";
import { parseWavHeader, WavPcmReader } from "@gemrb-js/formats/plugins/WAVReader/WAVReader.js";

/**
 * The SoundMgr resource extensions music is looked up under, in plugin registration
 * order: ACMReader registers acm + wav (ACMReader.cpp:132–133), OGGReader ogg
 * (OGGReader.cpp:163). MUSImporter::PlayMusic asks the ResourceManager for a SoundMgr
 * (MUSImporter.cpp:265), which tries these. BG2 and BG2:EE music is all .acm.
 */
export const MUSIC_SOUND_EXTS = Object.freeze(["acm", "wav", "ogg"]);

/**
 * `GetResourceHolder<SoundMgr>(resref)` for every play-by-resref seam (Playback.cpp:195):
 * the ResourceManager walks every descriptor registered for SoundMgr — the same
 * acm/wav/ogg list music uses — type by type, each across the whole search path
 * (ResourceManager.cpp:206–219), and reports a miss with every name it tried (:220–224).
 * The port used to ask for `.wav` alone, so an `.acm`/`.ogg`-only sound read as missing
 * (wave-15 W15-21).
 *
 * @param {{ getBytesSync(ref: string, type: number): Uint8Array|null }} scheduler
 * @param {string} key upper-cased resref
 * @param {{ warning(owner: string, fmt: string, ...args: unknown[]): void }|null} logger
 * @returns {Uint8Array|null}
 */
export function readSoundBytesSync(scheduler, key, logger) {
	for (const ext of MUSIC_SOUND_EXTS) {
		const bytes = scheduler.getBytesSync(key, extToType(ext));
		if (bytes) return bytes;
	}
	logger?.warning(
		"ResourceManager",
		"Couldn't find '{}'... Tried {}",
		key,
		MUSIC_SOUND_EXTS.map((ext) => `${key}.${ext}`).join(" "), // ResourceManager.js:81 shape
	);
	return null;
}

/**
 * Port addition (rule 25; SOUNDTAKE-1): the name to play a sound under. Icewind Dale II has lines of monsters, those of
 * gnolls, ettercaps and ghouls among them, that name a recording which the game has only as several takes, each with a
 * letter more: ETTER03 is ETTER03A and ETTER03B. The original engine plays nothing then.
 * @param {string} key upper-cased resref
 * @param {(ref: string) => boolean} exists
 * @param {(min: number, max: number) => number} [rand]
 */
export function soundTake(key, exists, rand = RAND) {
	if (!key || key.length > 7 || exists(key)) return key;
	const takes = ["A", "B", "C", "D"].filter((letter) => exists(key + letter));
	return takes.length ? key + takes[rand(0, takes.length - 1)] : key;
}

/**
 * Read one music file through the filesystem adapter. The adapter contract throws ENOENT
 * (`@gemrb-js/platform-node/filesystem.js`), so an unreadable track must be a logged miss, never
 * an exception that aborts the track load (r1739, wave-13 S1-20; rule 12).
 * @returns {Uint8Array|null} the file's bytes, or null when it could not be read
 */
export function readMusicBytes(filesystem, logger, path) {
	try {
		const f = filesystem.openSync(path);
		return f.readSync(0, f.size); // the FILE's size, not the VFS's
	} catch (err) {
		logTo(
			logger,
			LOG_LEVEL.ERROR,
			"MUSImporter",
			`open music file ${path}: ${err?.message ?? err}`,
		);
		return null;
	}
}

/**
 * Speech duration from the sound header (no full decode) — GSUtils.cpp:526–559
 * sets the speaker's wait to the audio length so voiced lines pause for the voice,
 * not a full round. Returns milliseconds (0 when undeterminable).
 * SoundMgr.h:29–35 GetLengthMs: trunc at each integer step, and ACM samples are the
 * interleaved total, so divide by channels as well (audit A1/A3, r1624).
 * Exported for the headless trunc-law pin.
 *
 * Reader dispatch (r1630): ResourceManager::GetResource tries every SoundMgr
 * reader for the resource class until one accepts the stream
 * (ResourceManager.cpp:207–220), and each reader sniffs its own signature —
 * ACMReader `WAVC`/IP_ACM (ACMReader.cpp:18–28), OGGReader `OggS`
 * (OGGReader.cpp:63–67), WAVReader `RIFF` (WAVReader.cpp:120). The order here
 * mirrors that: ACM first, then Ogg, then RIFF PCM. Ogg matters on the default
 * BG2:EE target, whose whole sound library is Ogg bytes inside .wav/.acm
 * resources (OGGReader.cpp:161–166 — “ees suck, eg. GAM_04.wav is actually an
 * ogg file”); without it every EE voice wait was 0.
 */
export function soundDurationMs(bytes) {
	try {
		const sig4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
		// OGGReader (OGGReader.cpp:61–110): channels/rate from the identification
		// header, frames from the last page's granule position (ov_pcm_total).
		if (isOggSound(bytes)) return oggSoundInfo({ name: "sfx", bytes }).lengthMs;
		if (!isAcmSound(bytes) && sig4 !== "RIFF") return 0; // no reader claims it
		const r = new MemoryStream("sfx", bytes);
		if (sig4 === "WAVC") r.seek(28, GEM_STREAM_START);
		else r.seek(0, GEM_STREAM_START);
		const marker = r.readDword();
		if (marker === 0x01032897) {
			// ACM: sampleCount / channels / sampleRate
			const sampleCount = r.readDword();
			const channels = r.readWord();
			const sampleRate = r.readWord();
			return sampleRate && channels
				? Math.trunc((Math.trunc(sampleCount / channels) * 1000) / sampleRate)
				: 0;
		}
		// WAV (RIFF): walk the chunks via parseWavHeader (WAVReader.cpp:131–169) —
		// r1626 SD-3: no fixed offsets. samples = dataLength (>>1 iff 16-bit)
		// (WAVReader.cpp:171–173); the GetLengthMs law divides by channels exactly
		// once and guards channels==0 || rate==0 → 0 (SoundMgr.h:31–35) — r1626
		// SD-1/SD-2: the old code divided by channels twice on the 8-bit path and
		// could return Infinity (bits=0 short fmt) into setWait.
		if (sig4 === "RIFF") {
			const h = parseWavHeader(bytes);
			const { channels, sampleRate } = h;
			return sampleRate && channels
				? Math.trunc((Math.trunc(h.samples / channels) * 1000) / sampleRate)
				: 0;
		}
	} catch (err) {
		// undeterminable: the line plays without a voice-length wait
		logTo(
			mainLogger,
			LOG_LEVEL.WARNING,
			"Sound",
			`sound length undeterminable: ${err?.message ?? err}`,
		);
	}
	return 0;
}

/**
 * ResourceManager::GetResourceHolder<SoundMgr> (ResourceManager.cpp:207–220): every SoundMgr
 * reader registered for the resource class gets the stream until one accepts it. Each
 * sniffs its own signature: ACMReader `WAVC`/IP_ACM (ACMReader.cpp:18–28), OGGReader `OggS`
 * (OGGReader.cpp:63–67, registered for wav and acm too: "ees suck"), WAVReader `RIFF`
 * (WAVReader.cpp:120). Returns a SoundMgr (getNumSamples/getChannels/getSampleRate/
 * readSamples/getLengthMs), or null when no reader takes it (logged, rule 12).
 * @param {Uint8Array} bytes
 * @param {string} name resource name, for the log
 */
export function createSoundMgr(bytes, name = "sound") {
	try {
		if (isAcmSound(bytes)) return soundMgrOf(new AcmReader({ name, bytes }));
		if (isOggSound(bytes)) return soundMgrOf(new OggReader({ name, bytes }));
		const sig4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
		if (sig4 === "RIFF") return soundMgrOf(new WavPcmReader(bytes, name));
		logTo(
			mainLogger,
			LOG_LEVEL.WARNING,
			"ResourceManager",
			`${name}: no SoundMgr reader accepts it`,
		);
	} catch (err) {
		logTo(
			mainLogger,
			LOG_LEVEL.WARNING,
			"ResourceManager",
			`${name}: SoundMgr import failed: ${err?.message ?? err}`,
		);
	}
	return null;
}

/** The SoundMgr accessors (SoundMgr.h:27–47) over a reader's fields. */
function soundMgrOf(reader) {
	return {
		reader,
		getNumSamples: () => reader.samples,
		getChannels: () => reader.channels,
		getSampleRate: () => reader.sampleRate,
		readSamples: (buf, n) => reader.readSamples(buf, n),
		readSamplesIntoChannels: (a, b, n) => reader.readSamplesIntoChannels(a, b, n),
		// SoundMgr::GetLengthMs (SoundMgr.h:29–35)
		getLengthMs: () =>
			reader.channels === 0 || reader.sampleRate === 0
				? 0
				: Math.floor((Math.floor(reader.samples / reader.channels) * 1000) / reader.sampleRate),
	};
}
