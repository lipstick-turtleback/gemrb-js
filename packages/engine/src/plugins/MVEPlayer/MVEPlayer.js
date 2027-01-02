// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MVEPlayer/MVEPlayer.cpp plugins/MVEPlayer/MVEPlayer.h
// Purpose: MVEPlayer implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 8, wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/MVEPlayer/MVEPlayer.{h,cpp} (wave-13 S1-08).
//
// Structure mirrors upstream one-for-one: Import -> two setup chunks, then one
// DecodeFrame call per presented frame, each of which pulls whole chunks through
// ProcessChunksForFrame until a segment says END_OF_FRAME / END_OF_MOVIE
// (MVEPlayer.cpp:65–88, 203–244). The video decoders and the audio decoder are
// the sibling modules of this plugin, exactly as upstream splits them.
//
// DEVIATIONS (each also stated inline; all are seam or pointer-shape related):
//  * `core->GetAudioDrv()->CreateStreamable(...)` (MVEPlayer.cpp:31) is the audio
//    seam: `services.audioDriver` / the engine audio driver, and the compressed
//    audio decoder's `short*` output is an Int16Array view of a byte buffer.
//  * `microseconds` is a plain number of microseconds; `Wait` sleeps through the
//    injected `services.sleep` seam (MoviePlayer.cpp:110–121 uses the same one) —
//    the host owns time (rule 14).
//  * `GstMveDemuxStream`'s C pointers become indices into one byte array
//    (gstmvedemux.js explains the shape); `std::vector` buffers stay typed arrays
//    with upstream's size caps (MVEPlayer.cpp:24–27).
//  * `ImporterBase::str` (Plugin.h:42) is `this.str` here: the JS MoviePlayer base
//    carries no stream member, so the subclass owns the one upstream inherits.
//  * Every guard that upstream leaves silent logs through Log/logData (rule 12),
//    marked "port addition"; nothing about the decode flow changes with them.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { GEM_CURRENT_POS, StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { TypeID } from "@gemrb-js/formats/core/TypeID.js";
import { AudioBufferFormat } from "../../core/Audio/AudioBackend.js";
import { getAudioDrv, getAudioSettings } from "../../core/Interface.js";
import { MoviePlayer, registerMoviePlayerResource } from "../../core/MoviePlayer.js";
import { BufferFormat } from "../../core/Video/Video.js";
import { GstMveDemuxStream, gstReadUint16LE, gstReadUint32LE } from "./gstmvedemux.js";
import {
	MVE_AUDIO_16BIT,
	MVE_AUDIO_COMPRESSED,
	MVE_AUDIO_STEREO,
	MVE_DEFAULT_AUDIO_STREAM,
	MVE_OC_AUDIO_BUFFERS,
	MVE_OC_AUDIO_DATA,
	MVE_OC_AUDIO_SILENCE,
	MVE_OC_CODE_MAP,
	MVE_OC_CREATE_TIMER,
	MVE_OC_END_OF_CHUNK,
	MVE_OC_END_OF_STREAM,
	MVE_OC_PALETTE,
	MVE_OC_PALETTE_COMPRESSED,
	MVE_OC_PLAY_AUDIO,
	MVE_OC_PLAY_VIDEO,
	MVE_OC_VIDEO_BUFFERS,
	MVE_OC_VIDEO_DATA,
	MVE_OC_VIDEO_MODE,
	MVE_VIDEO_DELTA_FRAME,
} from "./mve.js";
import { ipaudio_uncompress } from "./mveaudiodec.js";
import { ipvideo_decode_frame8 } from "./mvevideodec8.js";
import { ipvideo_decode_frame16 } from "./mvevideodec16.js";

/** MVEPlayer.h:25–28 — the outcome of one chunk/segment step. */
export const FrameResult = Object.freeze({
	OK: 0,
	END_OF_FRAME: 1,
	END_OF_MOVIE: 2,
	ERROR: 3,
});

/** MVEPlayer.cpp:18 — the fixed signature length. */
const MVE_SIGNATURE_LEN = 26;

/**
 * MVEPlayer.cpp:21 — "at least enough fit 1s at 16b/22k, as some movies have that
 * much prebuffering and be a power of 2, to avoid crackling for unknown reasons".
 */
const MIN_QUEUE_SIZE = 65536;

/* Tainted alloc size limits (MVEPlayer.cpp:23–27) — "~10x what was seen in data". */
const MAX_BACKBUFSIZE = 12_300_000;
const MAX_PALETTENUMBYTES = 8000;
const MAX_AUDIOBUFFERSIZE = 900_000;
const MAX_SEGMENTSIZE = 65_000;

/**
 * "Interplay MVE File\x1A\x0\x1A\x0\x0\x1\x11\x33" (MVEPlayer.cpp:47), written out
 * byte-for-byte because the literal's own NULs are part of the signature.
 */
const MVE_SIGNATURE = Object.freeze([
	0x49, 0x6e, 0x74, 0x65, 0x72, 0x70, 0x6c, 0x61, 0x79, 0x20, 0x4d, 0x56, 0x45, 0x20, 0x46, 0x69,
	0x6c, 0x65, 0x1a, 0x00, 0x1a, 0x00, 0x00, 0x01, 0x11, 0x33,
]);

/**
 * The pacing arithmetic of DecodeFrame (MVEPlayer.cpp:70–88): the frame's own
 * `duration` minus the time ProcessChunksForFrame took and minus the time
 * CopyFrame took. `Wait` (MVEPlayer.cpp:90–110) then sleeps what is left; a
 * non-positive remainder means the frame overran and nothing is slept (upstream
 * `sleep_for` with a non-positive duration returns immediately).
 *
 * @param {number} duration microseconds per frame (MVE_OC_CREATE_TIMER)
 * @param {number} decodeMicros time spent in ProcessChunksForFrame
 * @param {number} copyMicros time spent in CopyFrame
 * @returns {number} microseconds to wait
 */
export function computeWaitUsec(duration, decodeMicros, copyMicros) {
	return duration - decodeMicros - copyMicros;
}

/** MVEPlayer (MVEPlayer.h:15–60). */
export class MVEPlayer extends MoviePlayer {
	/**
	 * `PLUGIN_IE_RESOURCE(MVEPlayer, "mve", (ieWord) IE_MVE_CLASS_ID)` (MVEPlayer.cpp:450)
	 * registers `&MVEPlayer::ID` with the plugin manager; this port's movie factory
	 * (MoviePlayer.js registerMoviePlayerResource) keys on the same static TypeID.
	 */
	static ID = new TypeID("MVEPlayer");

	/** Log-once flags for the two optional host seams (rule 12, no per-frame spam). */
	#warnedNoSleep = false;
	#warnedNoVideoBuffer = false;
	#warnedMovieTooLarge = false;

	constructor(services = {}) {
		super(services); // MoviePlayer() — the subtitle/state machine half

		/** ImporterBase::str (Plugin.h:42) — see the header note on the deviation. */
		this.str = null;

		// MVEPlayer.h:30
		this.endAfterNextFrame = false;

		/**
		 * MoviePlayer.h:71 — `movieFormat` is a protected base member upstream
		 * ("make sure any new movie plugins set these!"). The subclass sets its own
		 * initial value so the field exists whatever the base revision does.
		 */
		this.movieFormat = BufferFormat.DISPLAY;

		/** `Holder<SoundStreamSourceHandle> audioPlayer` (MVEPlayer.h:32). */
		this.audioPlayer = null;
		this.audioFormat = new AudioBufferFormat(); // :33
		this.audioCompressed = false; // :34
		this.audioLoadBuffer = new Uint8Array(0); // :35 std::vector<char>
		this.audioDecompressedBuffer = new Uint8Array(0); // :36 std::vector<char>
		/** Int16Array view over audioDecompressedBuffer, the `short*` of the decoder. */
		this.audioDecompressedView = new Int16Array(0);

		this.palette = new Palette(); // :38
		this.duration = 0; // :39 microseconds

		this.videoLoadBuffer = new Uint8Array(0); // :41 std::vector<unsigned char>
		this.gstData = new GstMveDemuxStream(); // :42
		this.codeMap = new Uint8Array(0); // :43 std::vector<char>
		this.videoBackBuffer = new Uint8Array(0); // :44 std::vector<char>
		/** The frame pixels the video seam blits: Uint16Array for RGB555, else the bytes. */
		this.framePixels = null;

		// :31 — core->GetAudioDrv()->CreateStreamable(ConfigPresetMovie(), MIN_QUEUE_SIZE)
		const audioDriver = services.audioDriver ?? getAudioDrv();
		this.audioPlayer =
			audioDriver?.createStreamable?.(getAudioSettings()?.configPresetMovie?.(), MIN_QUEUE_SIZE) ??
			null;
		if (!this.audioPlayer) {
			// Port addition (rule 12): upstream would dereference a null driver; a
			// movie simply plays without sound when the host has no audio backend.
			Log(
				LogLevel.WARNING,
				"MVEPlayer",
				"no audio driver/stream: movie audio chunks are skipped (MVEPlayer.cpp:31)",
			);
		}

		this.palette.setColor(1, ColorBlack); // :33
		// subtitle color (:34–35)
		this.palette.setColor(255, new Color(50, 50, 50, 255));
	}

	/**
	 * Import (MVEPlayer.cpp:38–62) — read and check the container signature, then
	 * pull the two A/V setup chunks.
	 *
	 * DEVIATION (upstream defect, documented for the coordinator): upstream compares
	 * the 26-byte buffer against `StringView{"Interplay MVE File\x1A\x0\x1A\x0\x0\x1\x11\x33"}`
	 * through `FixedSizeString::operator!=` (core/Strings/CString.h:206–216), which
	 * first compares `strnlen(buffer)` with the view length. The signature contains
	 * NUL bytes at offsets 19/21/22, so `strnlen` stops at 19 while the view is 26
	 * long and the two can never be equal — that check would reject every real MVE.
	 * The port compares all 26 bytes, which is what the literal says and what the
	 * format's own probe does.
	 *
	 * @param {object|Uint8Array} stream a DataStream (read/seek), or a resource
	 *   `{ name, bytes }` the plugin factory convention hands over (boot/resource-cache.js:525)
	 * @returns {boolean} true when the header and both setup chunks were read
	 */
	import(stream) {
		const str = toDataStream(stream);
		if (!str) {
			Log(LogLevel.ERROR, "MVEPlayer", "Import: no stream to read the MVE header from");
			return false;
		}
		this.str = str;

		const signatureBuffer = this.#readExact(MVE_SIGNATURE_LEN); // :40–43
		if (!signatureBuffer) {
			Log(LogLevel.ERROR, "MVEPlayer", `Import: shorter than ${MVE_SIGNATURE_LEN} bytes`);
			return false;
		}

		for (let i = 0; i < MVE_SIGNATURE_LEN; i++) {
			if (signatureBuffer[i] !== MVE_SIGNATURE[i]) {
				// :45–49 — upstream returns false silently; the mismatch is logged
				// here (rule 12) because a wrong .mve otherwise reads as "no movie".
				Log(
					LogLevel.ERROR,
					"MVEPlayer",
					`Import: not an Interplay MVE (byte ${i} is 0x${signatureBuffer[i].toString(16)}, expected 0x${MVE_SIGNATURE[i].toString(16)})`,
				);
				return false;
			}
		}

		this.endAfterNextFrame = false; // :51

		// :54–55 — "Assumed to cover A/V setup". The `&&` short-circuits exactly as upstream.
		const first = this.processChunk();
		if (first !== FrameResult.OK) {
			Log(LogLevel.ERROR, "MVEPlayer", `Import: first setup chunk failed (result ${first})`);
			return false;
		}
		const second = this.processChunk();
		if (second === FrameResult.ERROR) {
			Log(LogLevel.ERROR, "MVEPlayer", "Import: second setup chunk failed (result ERROR)");
			return false;
		}
		return true;
	}

	/**
	 * DecodeFrame (MVEPlayer.cpp:65–88) — copy out the frame that is ready, pull the
	 * next one, then sleep the remaining part of the frame's duration.
	 *
	 * @param {object} [videoBuffer] the host video buffer seam (copyPixels/size)
	 * @returns {boolean} true while the movie continues
	 */
	decodeFrame(videoBuffer) {
		let result = FrameResult.OK;
		if (this.framePos === 0) {
			result = this.processChunksForFrame(); // :67–69
		}

		if (result === FrameResult.ERROR) return false; // :71–73

		let now = this.getCurrentTime(); // :75
		this.copyFrame(videoBuffer); // :76
		if (this.endAfterNextFrame) return false; // :77–79

		const copyTime = this.getCurrentTime() - now; // :81
		this.framePos++; // :82

		let waitUsec = this.duration; // :84
		now = this.getCurrentTime(); // :85

		result = this.processChunksForFrame(); // :87
		if (result === FrameResult.ERROR) {
			return false; // :88–90
		} else if (result === FrameResult.END_OF_MOVIE) {
			this.endAfterNextFrame = true; // :91–92
		}

		waitUsec -= this.getCurrentTime() - now; // :94
		waitUsec -= copyTime; // :95
		this.wait(waitUsec); // :96

		return true;
	}

	/** Wait (MVEPlayer.cpp:92–112) — `sleep_for` is the host time seam here. */
	wait(us) {
		if (!(us > 0)) return; // sleep_for with a non-positive duration returns at once
		const sleep = this.services?.sleep;
		if (typeof sleep !== "function") {
			if (!this.#warnedNoSleep) {
				this.#warnedNoSleep = true;
				// Port addition (rule 12): a missing sleep seam silently un-paces the movie.
				Log(
					LogLevel.WARNING,
					"MVEPlayer",
					"no sleep seam: movie pacing is not applied (services.sleep)",
				);
			}
			return;
		}
		sleep(us);
	}

	/** InitializeAudio (MVEPlayer.cpp:114–143) — the audio-buffer segment. */
	initializeAudio(version) {
		if (this.#skip(2) !== 0) return FrameResult.ERROR; // :114–116

		const buffer = this.#readExact(8); // :118–121
		if (!buffer) return FrameResult.ERROR;

		const flags = gstReadUint16LE(buffer, 0); // :123
		/* bit 0: 0 = mono, 1 = stereo (:125) */
		this.audioFormat.channels = (flags & MVE_AUDIO_STEREO) + 1;
		/* bit 1: 0 = 8 bit, 1 = 16 bit (:127) */
		this.audioFormat.bits = (((flags & MVE_AUDIO_16BIT) >> 1) + 1) * 8;
		this.audioFormat.sampleRate = gstReadUint16LE(buffer, 2); // :128
		/* bit 2: 0 = uncompressed, 1 = compressed (:130) */
		this.audioCompressed = version > 0 && (flags & MVE_AUDIO_COMPRESSED) !== 0;
		/* "the docs say min_buffer_len is 16-bit for version 0, all other code
		 * just assumes 32-bit" (:132) */
		const audioBufferSize = gstReadUint32LE(buffer, 4); // :133
		if (audioBufferSize > MAX_AUDIOBUFFERSIZE) {
			// :134–136 — upstream is silent here (rule 12 port addition)
			Log(
				LogLevel.ERROR,
				"MVEPlayer",
				`InitializeAudio: ${audioBufferSize}-byte audio buffer exceeds the ${MAX_AUDIOBUFFERSIZE}-byte cap`,
			);
			return FrameResult.ERROR;
		}

		if (audioBufferSize > this.audioLoadBuffer.length) {
			// :138–141 — grow-only, like std::vector::resize on the same sizes
			this.audioLoadBuffer = new Uint8Array(audioBufferSize);
			this.#resizeDecompressed(audioBufferSize);
		}

		return FrameResult.OK;
	}

	/** InitializeVideo (MVEPlayer.cpp:147–201) — the video-buffer segment. */
	initializeVideo(version) {
		const buffer = this.#readExact(8); // :145–148
		if (!buffer) return FrameResult.ERROR;

		let format = 0; // :150–153
		if (version > 1) format = gstReadUint16LE(buffer, 6);
		this.movieFormat = format > 0 ? BufferFormat.RGB555 : BufferFormat.RGBPAL8; // :158

		this.gstData.width = gstReadUint16LE(buffer, 0) << 3; // :160
		this.gstData.height = gstReadUint16LE(buffer, 2) << 3; // :161

		const backBufSize = 2 * this.gstData.width * this.gstData.height * (format > 0 ? 2 : 1); // :163
		if (backBufSize > MAX_BACKBUFSIZE) {
			// :164–166 (port addition: logged)
			Log(
				LogLevel.ERROR,
				"MVEPlayer",
				`InitializeVideo: ${backBufSize}-byte back buffer exceeds the ${MAX_BACKBUFSIZE}-byte cap`,
			);
			return FrameResult.ERROR;
		}
		// :163–166 — `resize` + `std::fill(0)`: a fresh Uint8Array is zero-filled.
		this.videoBackBuffer = new Uint8Array(backBufSize);

		// :167–170 — back_buf2 is the second half; the struct keeps guint16 units.
		this.gstData.buffer = this.videoBackBuffer;
		this.gstData.back_buf1 = 0;
		this.gstData.back_buf2 = Math.trunc(backBufSize / 2 / 2);
		// :174 — (guint32) of (height - 7) * width - 8; a degenerate size wraps upstream
		// too, and the decoders' explicit store check is what refuses it (rule 21).
		this.gstData.max_block_offset = ((this.gstData.height - 7) * this.gstData.width - 8) >>> 0;

		// The blittable pixels: RGB555 reads 16-bit samples, RGBPAL8 reads bytes. This is the
		// buffer *base* only — CopyFrame takes the view at the live `back_buf1` (see below),
		// because RenderFrame alternates halves on every delta frame (MVEPlayer.cpp:422–426).
		this.framePixels =
			this.movieFormat === BufferFormat.RGB555
				? new Uint16Array(
						this.videoBackBuffer.buffer,
						this.videoBackBuffer.byteOffset,
						this.gstData.width * this.gstData.height,
					)
				: this.videoBackBuffer;

		return FrameResult.OK; // :173
	}

	/** The pixels `gstData.back_buf1` points at (MVEPlayer.cpp:187: `CopyPixels(…, back_buf1, …)`).
	 * A `guint16*` into the back buffer, so the byte base is `back_buf1 * 2` for both formats. */
	presentedPixels() {
		const base = this.gstData.back_buf1 * 2;
		if (this.movieFormat === BufferFormat.RGB555) {
			return new Uint16Array(
				this.videoBackBuffer.buffer,
				this.videoBackBuffer.byteOffset + base,
				this.gstData.width * this.gstData.height,
			);
		}
		return this.videoBackBuffer.subarray(base, base + this.gstData.width * this.gstData.height);
	}

	/** CopyFrame (MVEPlayer.cpp:179–190). */
	copyFrame(videoBuffer) {
		if (!videoBuffer || typeof videoBuffer.copyPixels !== "function") {
			// Port addition (rule 12): the codec half must still run headlessly; the
			// host video seam (Video.h:44 CopyPixels) is what paints the frame.
			if (!this.#warnedNoVideoBuffer) {
				this.#warnedNoVideoBuffer = true;
				Log(
					LogLevel.WARNING,
					"MVEPlayer",
					"CopyFrame: no video buffer seam, frames are decoded but not presented",
				);
			}
			return;
		}

		const s = videoBuffer.size(); // :203
		// :204–205 — `int dX = unsigned(s.w - gstData.width) >> 1`; the cast is kept so
		// an undersized target behaves exactly as upstream instead of turning negative.
		const dX = ((s.w - this.gstData.width) >>> 0) >> 1;
		const dY = ((s.h - this.gstData.height) >>> 0) >> 1;
		if (s.w < this.gstData.width || s.h < this.gstData.height) {
			// Port addition (rule 12): the unsigned subtraction above makes the offset
			// meaningless; say so once instead of blitting at a wrapped position (and
			// without a line per frame).
			if (this.#warnedMovieTooLarge) return;
			this.#warnedMovieTooLarge = true;
			Log(
				LogLevel.WARNING,
				"MVEPlayer",
				`CopyFrame: ${this.gstData.width}x${this.gstData.height} movie does not fit the ${s.w}x${s.h} buffer`,
			);
		}

		// :207–212 — CopyPixels(Region, back_buf1, nullptr, &palette). The half comes from the
		// live `back_buf1`, not from a view pinned at byte 0: RenderFrame swaps the halves on
		// every delta frame (:419–423), so a pinned view presented the *previous* frame's half.
		videoBuffer.copyPixels(
			new Region(dX, dY, this.gstData.width, this.gstData.height),
			this.presentedPixels(),
			null,
			this.palette,
		);
	}

	/** ProcessChunksForFrame (MVEPlayer.cpp:192–201) — chunks until one ends the frame. */
	processChunksForFrame() {
		let result = FrameResult.OK;

		// Termination: processChunk either reports a non-OK result (the loop's exit)
		// or consumed a chunk header plus its segments; a truncated stream returns
		// ERROR from its own read and also ends the loop.
		do {
			result = this.processChunk();
		} while (result === FrameResult.OK);

		return result;
	}

	/** ProcessChunk (MVEPlayer.cpp:203–244). */
	processChunk() {
		const buffer = this.#readExact(4); // :205–208
		if (!buffer) return FrameResult.ERROR;

		let lastResult = FrameResult.OK; // :210
		const chunkSize = gstReadUint16LE(buffer, 0); // :211
		let offset = 0; // :212 — uint16_t upstream, masked below

		// Termination (rule 21): `offset` advances by 4 + segmentSize >= 4 per pass
		// unless a segment ends the chunk, and every pass consumes 4 bytes of a finite
		// stream — a wrapped uint16 offset therefore still cannot loop forever; the
		// stream read returns ERROR at the end of the file.
		while (offset < chunkSize) {
			const header = this.#readExact(4); // :216–219
			if (!header) return FrameResult.ERROR;

			const segmentSize = gstReadUint16LE(header, 0); // :221
			const segmentType = header[2]; // :222
			const segmentVersion = header[3]; // :223
			if (segmentSize > MAX_SEGMENTSIZE) {
				// :224–226 (port addition: logged)
				Log(
					LogLevel.ERROR,
					"MVEPlayer",
					`ProcessChunk: segment size ${segmentSize} exceeds ${MAX_SEGMENTSIZE}`,
				);
				return FrameResult.ERROR;
			}

			lastResult = this.processSegment(segmentSize, segmentType, segmentVersion); // :226
			if (lastResult !== FrameResult.OK) break; // :227–229

			offset = (offset + 4 + segmentSize) & 0xffff; // :231 — uint16_t, kept as-is
		}

		return lastResult; // :234
	}

	/** ProcessSegment (MVEPlayer.cpp:237–278) — the opcode 0x0–0x13 dispatch switch. */
	processSegment(size, type, version) {
		switch (type) {
			case MVE_OC_CREATE_TIMER:
				return this.updateFrameDuration(); // :250
			case MVE_OC_AUDIO_BUFFERS:
				return this.initializeAudio(version); // :252
			case MVE_OC_VIDEO_BUFFERS:
				return this.initializeVideo(version); // :254
			case MVE_OC_AUDIO_DATA:
			case MVE_OC_AUDIO_SILENCE:
				return this.queueAudio(type === MVE_OC_AUDIO_SILENCE, size); // :256–258
			case MVE_OC_VIDEO_MODE:
				return this.updateVideoMode(); // :259–260
			case MVE_OC_PALETTE:
				return this.updatePalette(); // :261–262
			case MVE_OC_CODE_MAP:
				return this.updateCodeMap(size); // :263–264
			case MVE_OC_VIDEO_DATA:
				return this.renderFrame(size); // :265–266
			case MVE_OC_END_OF_STREAM:
				this.#skip(size); // :267–269
				return FrameResult.END_OF_MOVIE;
			case MVE_OC_PLAY_VIDEO:
				this.#skip(size); // :270–272
				return FrameResult.END_OF_FRAME;
			case 0x13:
			case 0x14:
			case 0x15:
			case MVE_OC_END_OF_CHUNK:
			case MVE_OC_PALETTE_COMPRESSED:
			case MVE_OC_PLAY_AUDIO:
				/* ignore (:273–281) */
				this.#skip(size);
				break;
			default:
				this.#skip(size); // :282–284
				Log(
					LogLevel.WARNING,
					"MVEPlayer",
					`Skipping unknown segment type 0x${Number(type).toString(16)}`,
				);
		}

		return FrameResult.OK;
	}

	/** UpdateFrameDuration (MVEPlayer.cpp:280–294) — the create-timer segment. */
	updateFrameDuration() {
		const buffer = this.#readExact(6); // :305–308
		if (!buffer) return FrameResult.ERROR;

		/* new frame every (timerRate * timerSubdiv) microseconds (:310–314) */
		const timerRate = gstReadUint32LE(buffer, 0);
		const timerSubdiv = gstReadUint16LE(buffer, 4);

		this.duration = timerRate * timerSubdiv; // :316

		return FrameResult.OK;
	}

	/** UpdateVideoMode (MVEPlayer.cpp:296–307) — the presentation size. */
	updateVideoMode() {
		const buffer = this.#readExact(6); // :298–301
		if (!buffer) return FrameResult.ERROR;

		this.movieSize.w = gstReadUint16LE(buffer, 0); // :303
		this.movieSize.h = gstReadUint16LE(buffer, 2); // :304

		return FrameResult.OK;
	}

	/** UpdatePalette (MVEPlayer.cpp:309–344) — 3-byte RGB triples, shifted << 2. */
	updatePalette() {
		const buffer = this.#readExact(4); // :311–314
		if (!buffer) return FrameResult.ERROR;

		const startIdx = gstReadUint16LE(buffer, 0); // :316
		const numEntries = gstReadUint16LE(buffer, 2); // :317
		const paletteNumBytes = numEntries * 3; // :318
		if (paletteNumBytes > MAX_PALETTENUMBYTES) {
			// :319–321 (port addition: logged)
			Log(
				LogLevel.ERROR,
				"MVEPlayer",
				`UpdatePalette: ${paletteNumBytes} palette bytes exceed ${MAX_PALETTENUMBYTES}`,
			);
			return FrameResult.ERROR;
		}
		if (startIdx + numEntries > 255) {
			// :322–324 (port addition: logged)
			Log(
				LogLevel.ERROR,
				"MVEPlayer",
				`UpdatePalette: entries ${startIdx}+${numEntries} run past the 255-entry palette`,
			);
			return FrameResult.ERROR;
		}

		const paletteData = this.#readExact(paletteNumBytes); // :326–331
		if (!paletteData) return FrameResult.ERROR;

		const palBuffer = []; // std::array<Color, 256> (:333)
		for (let i = startIdx, j = 0; i < startIdx + numEntries; i++, j += 3) {
			palBuffer[i] = new Color(
				paletteData[j] << 2, // :335
				paletteData[j + 1] << 2, // :336
				paletteData[j + 2] << 2, // :337
				0xff, // :338
			);
		}

		// :341 — CopyColors(startIdx, +startIdx, +startIdx+numEntries)
		this.palette.copyColors(startIdx, palBuffer.slice(startIdx, startIdx + numEntries));

		return FrameResult.OK;
	}

	/** QueueAudio (MVEPlayer.cpp:346–393) — the audio-data / audio-silence segments. */
	queueAudio(silence, size) {
		const buffer = this.#readExact(6); // :348–351
		if (!buffer) return FrameResult.ERROR;

		const streamMask = gstReadUint16LE(buffer, 2); // :353
		const audioSize = gstReadUint16LE(buffer, 4); // :354

		const dataSize = size - 6; // :356
		if (!this.audioPlayer) {
			this.#skip(dataSize); // :357–360
			return FrameResult.OK;
		}

		if (!(streamMask & MVE_DEFAULT_AUDIO_STREAM)) {
			this.#skip(dataSize); // :362–365
			return FrameResult.OK;
		}

		if (audioSize > this.audioLoadBuffer.length) {
			// Port addition (rule 21/12): upstream writes past its load buffer here.
			Log(
				LogLevel.ERROR,
				"MVEPlayer",
				`QueueAudio: ${audioSize} audio bytes do not fit the ${this.audioLoadBuffer.length}-byte buffer`,
			);
			return FrameResult.ERROR;
		}

		let readBuffer = this.audioLoadBuffer; // :367
		if (silence) {
			this.audioLoadBuffer.fill(0, 0, audioSize); // :369
		} else if (this.audioCompressed) {
			if (dataSize > this.audioLoadBuffer.length) {
				// Port addition (rule 21/12): upstream reads dataSize bytes into a buffer
				// sized audioBufferSize, which overflows when the two disagree.
				Log(
					LogLevel.ERROR,
					"MVEPlayer",
					`QueueAudio: ${dataSize} compressed bytes do not fit the ${this.audioLoadBuffer.length}-byte buffer`,
				);
				return FrameResult.ERROR;
			}
			if (!this.#readInto(this.audioLoadBuffer, dataSize)) return FrameResult.ERROR; // :372–374

			readBuffer = this.audioDecompressedBuffer; // :376
			ipaudio_uncompress(
				this.audioDecompressedView,
				audioSize,
				this.audioLoadBuffer,
				this.audioFormat.channels,
			); // :377–381
		} else {
			if (!this.#readInto(this.audioLoadBuffer, audioSize)) return FrameResult.ERROR; // :383–385
		}

		// "Queue now, reduce underrun risk" (:389–390)
		this.audioPlayer.feed(this.audioFormat, readBuffer, audioSize);

		return FrameResult.OK;
	}

	/** UpdateCodeMap (MVEPlayer.cpp:395–405) — one 4-bit opcode per 8x8 block. */
	updateCodeMap(size) {
		this.codeMap = new Uint8Array(size); // :397
		if (!this.#readInto(this.codeMap, size)) return FrameResult.ERROR; // :398–400

		this.gstData.code_map = this.codeMap; // :402

		return FrameResult.OK;
	}

	/** RenderFrame (MVEPlayer.cpp:407–443) — the video-data segment. */
	renderFrame(size) {
		if (this.#skip(12) !== 0) return FrameResult.ERROR; // :409–411

		const flagsBuffer = this.#readExact(2); // :413–419
		if (!flagsBuffer) return FrameResult.ERROR;
		const flags = gstReadUint16LE(flagsBuffer, 0);

		// :421 — `size -= 14` on a uint16_t: the mask keeps upstream's wrap when a
		// malformed segment is smaller than the 14 header bytes it already consumed.
		const dataSize = (size - 14) & 0xffff;

		if (flags & MVE_VIDEO_DELTA_FRAME) {
			// swap the back buffers (:422–426)
			const temp = this.gstData.back_buf1;
			this.gstData.back_buf1 = this.gstData.back_buf2;
			this.gstData.back_buf2 = temp;
		}

		if (this.videoLoadBuffer.length < dataSize) {
			this.videoLoadBuffer = new Uint8Array(dataSize); // :428–430
		}

		if (!this.#readInto(this.videoLoadBuffer, dataSize)) return FrameResult.ERROR; // :432–434

		const rc =
			this.movieFormat === BufferFormat.RGB555
				? ipvideo_decode_frame16(this.gstData, this.videoLoadBuffer, dataSize)
				: ipvideo_decode_frame8(this.gstData, this.videoLoadBuffer, dataSize); // :436–440
		if (rc !== 0) {
			// Port addition (rule 12): upstream discards the decoder result, so a
			// broken frame used to vanish; the flow stays the same (OK, next segment).
			Log(
				LogLevel.WARNING,
				"MVEPlayer",
				`RenderFrame: decoder refused the frame (${rc}) at frame position ${this.framePos}`,
			);
		}

		return FrameResult.OK; // :442
	}

	/** Read exactly n bytes, or null (logged) — `str->Read(buf, n) < n` in every caller. */
	#readExact(n) {
		if (!this.str) {
			Log(LogLevel.ERROR, "MVEPlayer", "no stream (Import was not called)");
			return null;
		}
		if (!(n >= 0)) {
			Log(LogLevel.ERROR, "MVEPlayer", `refusing a ${n}-byte read`);
			return null;
		}
		const bytes = this.str.read(n);
		if (bytes === StreamError || !bytes || bytes.length < n) {
			// :40–43 / :118–121 / :206–209 / :305–308 / :322–325 / :335–338 all
			// return ERROR on a short read and say nothing; the choke point names it.
			Log(
				LogLevel.ERROR,
				"MVEPlayer",
				`short read: wanted ${n} bytes at offset ${this.str.Pos} of ${this.str.size}`,
			);
			return null;
		}
		return bytes;
	}

	/** `str->Read(dest, n)` into an existing buffer (no allocation per chunk). */
	#readInto(dest, n) {
		const bytes = this.#readExact(n);
		if (!bytes) return false;
		dest.set(bytes.subarray(0, n), 0);
		return true;
	}

	/** `str->Seek(n, GEM_CURRENT_POS)` with the failure logged (rule 12). */
	#skip(n) {
		if (!n) return 0;
		if (!this.str) {
			Log(LogLevel.ERROR, "MVEPlayer", "no stream to skip in (Import was not called)");
			return -1;
		}
		const rc = this.str.seek(n, GEM_CURRENT_POS);
		if (rc !== 0) {
			Log(LogLevel.ERROR, "MVEPlayer", `seek past ${n} bytes failed (${rc})`);
		}
		return rc === 0 ? 0 : -1;
	}

	/**
	 * Grow-only (re)allocation of the decompressed audio buffer (:138–141). Kept
	 * exactly as upstream: the decompressed buffer is only (re)sized when the LOAD
	 * buffer had to grow, so a movie that flips MVE_AUDIO_COMPRESSED on a later
	 * audio-buffer segment keeps an empty buffer. ipaudio_uncompress then refuses
	 * loudly (mveaudiodec.js:41-sized store) instead of writing past it.
	 */
	#resizeDecompressed(audioBufferSize) {
		const bytes = this.audioCompressed ? audioBufferSize : 0;
		this.audioDecompressedBuffer = new Uint8Array(bytes);
		this.audioDecompressedView = new Int16Array(
			this.audioDecompressedBuffer.buffer,
			this.audioDecompressedBuffer.byteOffset,
			bytes >> 1,
		);
	}
}

/**
 * Accept either a DataStream (upstream `Import(DataStream*)`) or the resource
 * record the plugin factory hands over (`{ name, bytes }`, boot/resource-cache.js:525).
 *
 * @param {object|Uint8Array} stream
 * @returns {object|null} something with read/seek, or null (logged by the caller)
 */
function toDataStream(stream) {
	if (stream && typeof stream.read === "function" && typeof stream.seek === "function") {
		return stream;
	}
	if (stream instanceof Uint8Array) return new MemoryStream("", stream);
	if (stream?.bytes) {
		const bytes = stream.bytes instanceof Uint8Array ? stream.bytes : new Uint8Array(stream.bytes);
		return new MemoryStream(stream.name ?? "", bytes);
	}
	return null;
}

// ── plugin registration (MVEPlayer.cpp:445–451) ─────────────────────────────────────────────
// PLUGIN_IE_RESOURCE(MVEPlayer, "mve", (ieWord) IE_MVE_CLASS_ID) — importing this module
// declares it, exactly like the upstream macro. `registerMoviePlayerResource` is the port's
// `mgr->RegisterResource(&MVEPlayer::ID, CreateResource<MVEPlayer>::func, "mve", ie_id)`.
registerMoviePlayerResource(MVEPlayer, "mve", { keyType: 2 }); // IE_MVE_CLASS_ID
