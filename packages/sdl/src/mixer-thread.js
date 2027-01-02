// The mixer on a thread of its own. SDL runs the audio callback on one, so a program that is busy for a moment leaves no hole in
// the sound. A page's sound thread (an AudioWorklet) shares no memory with it, only messages. So both run the same mixer
// (SDL_mixer.js): the page's keeps the books and answers every Mix_* call at once; the thread's makes the sound and tells which
// channels have ended. This file is what goes between the two. It knows no browser, only a MessagePort.
// SPDX-License-Identifier: Zlib

import { AUDIO_S16SYS, SDL_MixAudioFormat } from "./SDL_audio.js";
import { createMixer, MIX_MAX_VOLUME, Mix_Chunk } from "./SDL_mixer.js";

/** A sound that is decoded while it plays (Mix_Chunk.fill) goes over in parts: so much at once, the rest soon after. */
const FIRST_PART_SECONDS = 0.5;
const NEXT_PART_SECONDS = 0.25;
/** So much music lies ready at the thread: the longest time a page may be busy without a hole in it. */
const MUSIC_SECONDS = 4;
/** The thread tells how much music it has played each time it was so much. */
const MUSIC_REPORT_SECONDS = 0.05;

/** The bytes as a message that owns them. */
const copied = (bytes) => bytes.slice();

/**
 * The page's end, for `SDL.Mix_SetThread`.
 * @param {{ postMessage(message: any, transfer?: any[]): void, onmessage: any }} port
 * @param {{ freq: number, channels: number }} spec the opened device, 16 bits
 * @param {{ finished(channel: number, serial: number): void, error(text: string): void }} told
 */
export function connectMixer(port, { freq, channels }, told) {
	const second = freq * channels * 2;
	/** @type {WeakMap<Mix_Chunk, number>} the chunks that the thread has */
	const known = new WeakMap();
	const gone = new FinalizationRegistry((id) => port.postMessage({ free: id }));
	let chunks = 0;
	let closed = false;

	const sendPart = (id, chunk, from, to) => {
		chunk.fill?.(to);
		const bytes = copied(chunk.abuf.subarray(from, to));
		port.postMessage({ part: id, size: chunk.alen, at: from, bytes }, [bytes.buffer]);
	};
	/** The rest of a long sound, a part each time the page has a moment. It ends with the sound. */
	const sendRest = (id, held, from) => {
		const chunk = held.deref();
		if (closed || !chunk || from >= chunk.alen) return;
		const to = Math.min(chunk.alen, from + Math.ceil(freq * NEXT_PART_SECONDS) * channels * 2);
		sendPart(id, chunk, from, to);
		setTimeout(() => sendRest(id, held, to), 0);
	};
	const idOf = (chunk, from) => {
		let id = known.get(chunk);
		if (id) return id;
		id = ++chunks;
		known.set(chunk, id);
		gone.register(chunk, id);
		const first = Math.ceil(freq * FIRST_PART_SECONDS) * channels * 2;
		const to = chunk.fill ? Math.min(chunk.alen, from + first) : chunk.alen;
		sendPart(id, chunk, 0, to);
		if (to < chunk.alen) setTimeout(() => sendRest(id, new WeakRef(chunk), to), 0);
		return id;
	};

	const music = {
		capacity: MUSIC_SECONDS * second,
		/** Bytes that the thread has and has not played yet. */
		waiting: 0,
		epoch: 0,
		loud: -1,
		/** @type {(() => void) | null} called when there is room again */
		onroom: null,
		/** As a ring buffer: takes what there is room for. @returns {number} how many bytes */
		fill(memory, length, from = 0) {
			const most = Math.min(length, music.capacity - music.waiting);
			const size = most - (most % (channels * 2));
			if (size <= 0) return 0;
			const bytes = copied(memory.subarray(from, from + size));
			music.waiting += size;
			port.postMessage({ music: bytes, epoch: music.epoch }, [bytes.buffer]);
			return size;
		},
		/** Silence, and what was on its way is not played. */
		reset() {
			music.epoch++;
			music.waiting = 0;
			port.postMessage({ musicStop: music.epoch });
		},
		/** From 0 to MIX_MAX_VOLUME; heard at once, whatever waits. */
		setVolume(volume) {
			if (volume === music.loud) return;
			music.loud = volume;
			port.postMessage({ musicVolume: volume });
		},
	};

	port.onmessage = ({ data }) => {
		if (closed) return;
		if (data.error) told.error(data.error);
		else if (data.heard) {
			if (data.epoch !== music.epoch) return;
			music.waiting -= data.heard;
			music.onroom?.();
		} else told.finished(data.ended, data.serial);
	};

	return {
		music,
		call: (name, ...args) => port.postMessage({ call: name, args }),
		play: (channel, serial, chunk, loops, ticks, from) =>
			port.postMessage({
				play: idOf(chunk, from),
				volume: chunk.volume,
				args: [channel, loops, ticks, from],
				serial,
			}),
		chunkVolume(chunk, volume) {
			const id = known.get(chunk);
			if (id) port.postMessage({ chunkVolume: id, volume });
		},
		tell: (effect, method, value) => port.postMessage({ effect, method, value }),
		close() {
			closed = true;
			port.postMessage({ close: true });
		},
	};
}

/**
 * The thread's end: a mixer that does what comes through the port.
 * @param {{ postMessage(message: any): void, onmessage: any }} port
 * @param {object} options
 * @param {number} options.freq @param {number} options.channels of the device, 16 bits
 * @param {() => number} options.now milliseconds
 * @param {Record<string, (SDL: any, spec: { rate: number, channels: number }) => any>} [options.effects]
 *   what the program adds to the mixer (Mix_RegisterEffect), by the names that `Mix_TellThread` uses
 * @returns {{ mix(stream: Uint8Array): void, closed(): boolean }}
 */
export function serveMixer(port, { freq, channels, now, effects = {} }) {
	let callback = null;
	const SDL = createMixer({
		SDL_GetTicks: () => Math.trunc(now()),
		SDL_OpenAudioDevice(_device, _capture, desired, obtained) {
			Object.assign(obtained, desired);
			callback = desired.callback;
			return 1;
		},
		SDL_PauseAudioDevice() {},
		SDL_CloseAudioDevice() {},
	});
	SDL.Mix_OpenAudio(freq, AUDIO_S16SYS, channels, 512);

	const added = Object.fromEntries(
		Object.entries(effects).map(([name, make]) => [name, make(SDL, { rate: freq, channels })]),
	);
	/** @type {Map<number, Mix_Chunk>} */
	const chunks = new Map();
	const serials = [];
	SDL.Mix_ChannelFinished((channel) =>
		port.postMessage({ ended: channel, serial: serials[channel] }),
	);

	// the music: pieces in a row, each played once
	/** @type {Uint8Array[]} */
	let pieces = [];
	let at = 0;
	let epoch = 0;
	let loud = MIX_MAX_VOLUME;
	let heard = 0;
	const report = MUSIC_REPORT_SECONDS * freq * channels * 2;
	SDL.Mix_HookMusic((_arg, stream, length) => {
		let done = 0;
		while (done < length && pieces.length) {
			const piece = pieces[0];
			const size = Math.min(length - done, piece.length - at);
			SDL_MixAudioFormat(
				stream.subarray(done),
				piece.subarray(at, at + size),
				AUDIO_S16SYS,
				size,
				loud,
			);
			done += size;
			at += size;
			if (at === piece.length) {
				pieces.shift();
				at = 0;
			}
		}
		heard += done;
		if (heard >= report || (heard && !pieces.length)) {
			port.postMessage({ heard, epoch });
			heard = 0;
		}
	}, null);

	const receive = (data) => {
		if (data.part) {
			let chunk = chunks.get(data.part);
			if (!chunk) {
				const whole = data.at === 0 && data.bytes.length === data.size;
				chunk = new Mix_Chunk(whole ? data.bytes : new Uint8Array(data.size), data.size);
				chunks.set(data.part, chunk);
				if (whole) return;
			}
			chunk.abuf.set(data.bytes, data.at);
		} else if (data.play) {
			const chunk = chunks.get(data.play);
			chunk.volume = data.volume;
			const [channel, loops, ticks, from] = data.args;
			SDL.Mix_PlayChannelTimed(channel, chunk, loops, ticks, from);
			serials[channel] = data.serial;
		} else if (data.call) SDL[data.call](...data.args);
		else if (data.music) {
			if (data.epoch === epoch) pieces.push(data.music);
		} else if (data.musicStop !== undefined) {
			epoch = data.musicStop;
			pieces = [];
			at = 0;
			heard = 0;
		} else if (data.musicVolume !== undefined) loud = data.musicVolume;
		else if (data.chunkVolume) SDL.Mix_VolumeChunk(chunks.get(data.chunkVolume), data.volume);
		else if (data.effect) added[data.effect][data.method](data.value);
		else if (data.free) chunks.delete(data.free);
		else if (data.close) closed = true;
	};
	let closed = false;
	port.onmessage = ({ data }) => {
		try {
			receive(data);
		} catch (error) {
			// rule 12: exempt — cannot log here, the sound thread has no log; the page does (`told.error`)
			port.postMessage({ error: `${Object.keys(data)[0]}: ${error?.message ?? error}` });
		}
	};

	return {
		mix(stream) {
			stream.fill(0);
			callback(null, stream, stream.length);
		},
		closed: () => closed,
	};
}
