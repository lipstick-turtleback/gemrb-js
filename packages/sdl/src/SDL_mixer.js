// SDL_mixer — the Mix_* subset GemRB's plugins/SDLAudio calls (SDLAudio.cpp,
// ChannelManager.cpp), with SDL_mixer 2.x semantics, so the driver ports 1:1:
//
//   Mix_OpenAudio / Mix_CloseAudio / Mix_QuerySpec      (mixer.c)
//   Mix_AllocateChannels / Mix_ReserveChannels / Mix_ChannelFinished
//   Mix_PlayChannel / Mix_Playing / Mix_GetChunk / Mix_HaltChannel / Mix_FadeOutChannel
//   Mix_Volume / Mix_VolumeChunk / Mix_QuickLoad_RAW / Mix_FreeChunk
//   Mix_SetPosition                                    (effect_position.c, stereo law)
//   Mix_HookMusic / Mix_PauseMusic / Mix_ResumeMusic / Mix_HaltMusic / Mix_PausedMusic (music.c)
//
// The mixing callback is `mix_channels` (mixer.c): silence, then the music mixer (a
// hook runs unconditionally — Mix_PauseMusic only gates SDL_mixer's own music player,
// which GemRB never uses), then every playing channel through its effects and
// SDL_MixAudioFormat at (channel volume × chunk volume) / MIX_MAX_VOLUME, with fades,
// expiry and looping as SDL_mixer does them.
//
// Quirks kept on purpose, because GemRB's code depends on them:
// - Mix_PlayChannel(-1) never steals: no free unreserved channel → "No free channels
//   available", -1 (SDLAudio.cpp:112–116 logs it).
// - Playing on a busy channel first calls the channel-finished callback for the old
//   chunk (ChannelManager.cpp:58–62 erases its owner).
// - A finished channel loses its effects (_Mix_channel_done_playing →
//   _Mix_remove_all_effects), so SDLAudio re-applies Mix_SetPosition after each play.
// - Mix_FreeChunk halts channels playing the chunk WITHOUT the finished callback.
// - Mix_SetPosition with angle > 180 on stereo swaps L/R after attenuating; this is the
//   reason for GemRB's "+180° on 2-channel hardware" (SDLAudio.cpp:28–29).
// SPDX-License-Identifier: Zlib

import {
	AUDIO_S16SYS,
	SDL_AUDIO_ALLOW_CHANNELS_CHANGE,
	SDL_AUDIO_ALLOW_FREQUENCY_CHANGE,
	SDL_AUDIO_BITSIZE,
	SDL_AudioSpec,
	SDL_MixAudioFormat,
} from "./SDL_audio.js";
import { SDL_GetError, SDL_SetError } from "./SDL_error.js";

export const MIX_CHANNELS = 8;
export const MIX_DEFAULT_FREQUENCY = 44100;
export const MIX_DEFAULT_FORMAT = AUDIO_S16SYS;
export const MIX_DEFAULT_CHANNELS = 2;
export const MIX_MAX_VOLUME = 128;
export const MIX_CHANNEL_POST = -2;

export const MIX_NO_FADING = 0;
export const MIX_FADING_OUT = 1;
export const MIX_FADING_IN = 2;

/** Mix_Chunk */
export class Mix_Chunk {
	constructor(abuf, alen) {
		this.allocated = 0;
		/** @type {Uint8Array} */
		this.abuf = abuf;
		this.alen = alen;
		this.volume = MIX_MAX_VOLUME;
		/**
		 * Port addition (GRADUAL-1): called before the mixer reads `abuf` up to this byte, for a sound that is still
		 * being decoded. SDL_mixer can do that for music only.
		 * @type {((end: number) => void) | null}
		 */
		this.fill = null;
	}
}

function newChannel() {
	return {
		chunk: null,
		samples: 0, // byte offset into chunk.abuf (C: a pointer)
		playing: 0, // bytes left
		looping: 0,
		volume: MIX_MAX_VOLUME,
		fade_volume: MIX_MAX_VOLUME,
		fade_volume_reset: MIX_MAX_VOLUME,
		fading: MIX_NO_FADING,
		fade_length: 0,
		ticks_fade: 0,
		tag: -1,
		expire: 0,
		start_time: 0,
		paused: 0,
		position: null, // the effect_position.c args, or null when unregistered
		serial: 0, // port addition: which play this is, for the sound thread
		placed: "", // port addition: the position the sound thread was told
		/** @type {Array<{f: Function, d: Function | null, arg: any}>} */
		effects: [], // effect_info list (mixer.h), in the order they were registered
	};
}

const f32 = Math.fround;

/**
 * Add the Mix_* functions to an SDL api object (needs its audio device functions,
 * SDL_GetTicks and SDL_WasInit).
 * @param {any} api
 */
export function createMixer(api) {
	let audio_opened = 0;
	let audio_device = 0;
	const mixer = new SDL_AudioSpec();
	/** @type {ReturnType<typeof newChannel>[]} */
	let mix_channel = [];
	let num_channels = 0;
	let reserved_channels = 0;
	let channel_done_callback = null;
	let mix_music = null; // the music mixer; a hook replaces it (Mix_HookMusic)
	let music_data = null;
	let music_active = true;
	/** @type {ReturnType<typeof newChannel>["effects"]} */
	let posteffects = [];
	/**
	 * Port addition: the mixer that makes the sound on a thread of its own (mixer-thread.js). While there is one, this mixer
	 * only keeps the books: nobody pulls its device.
	 * @type {ReturnType<typeof import("./mixer-thread.js").connectMixer> | null}
	 */
	let thread = null;
	let plays = 0;
	/** What an effect on the thread has to know from the start, by its name and method. @type {Map<string, any[]>} */
	const told = new Map();

	const valid = (which) => which >= 0 && which < num_channels;

	/** _Mix_channel_done_playing (mixer.c). */
	function channelDonePlaying(channel) {
		if (channel_done_callback) channel_done_callback(channel);
		mix_channel[channel].position = null; // _Mix_remove_all_effects
		mix_channel[channel].placed = "";
		removeAllEffects(channel);
	}

	/** _Mix_remove_all_effects (mixer.c): each effect's done callback runs. */
	function removeAllEffects(channel) {
		const post = channel === MIX_CHANNEL_POST;
		const list = post ? posteffects : mix_channel[channel].effects;
		if (!list.length) return;
		if (post) posteffects = [];
		else mix_channel[channel].effects = [];
		for (const { d, arg } of list) d?.(channel, arg);
	}

	/** The list an effect call names, or null with SDL's error set (get_channel… in mixer.c). */
	function effectsOf(channel) {
		if (channel === MIX_CHANNEL_POST) return posteffects;
		if (valid(channel)) return mix_channel[channel].effects;
		SDL_SetError("Invalid channel number");
		return null;
	}

	/** effect_position.c _Eff_position_* for the stereo/mono S16 and float layouts. */
	function applyPosition(args, buf) {
		const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
		const ch = mixer.channels;
		if (SDL_AUDIO_BITSIZE(mixer.format) !== 16) {
			// other formats: distance only (keeps the mix audible and bounded)
			if (mixer.format === 0x8120) {
				for (let i = 0; i + 3 < buf.length; i += 4)
					view.setFloat32(i, f32(view.getFloat32(i, true) * args.distance_f), true);
			}
			return;
		}
		if (ch === 1) {
			// _Eff_position_s16lsb mono: distance attenuation only
			for (let i = 0; i + 1 < buf.length; i += 2)
				view.setInt16(i, Math.trunc(f32(view.getInt16(i, true) * args.distance_f)), true);
			return;
		}
		const frame = 2 * ch;
		for (let i = 0; i + frame - 1 < buf.length; i += frame) {
			const l = view.getInt16(i, true);
			const r = view.getInt16(i + 2, true);
			// (Sint16) ((((float) sample) * left_f) * dist_f)
			const swapl = Math.trunc(f32(f32(l * args.left_f) * args.distance_f));
			const swapr = Math.trunc(f32(f32(r * args.right_f) * args.distance_f));
			if (args.room_angle === 180) {
				view.setInt16(i, swapr, true);
				view.setInt16(i + 2, swapl, true);
			} else {
				view.setInt16(i, swapl, true);
				view.setInt16(i + 2, swapr, true);
			}
		}
	}

	/** Mix_DoEffects — a copy of the input with the channel's effects applied. */
	function doEffects(chan, chunk, offset, len) {
		chunk.fill?.(offset + len);
		const src = chunk.abuf.subarray(offset, offset + len);
		const { position, effects } = mix_channel[chan];
		if (!position && !effects.length) return src;
		const copy = src.slice();
		if (position) applyPosition(position, copy);
		for (const { f, arg } of effects) f(chan, copy, len, arg);
		return copy;
	}

	/** mix_channels (mixer.c) — the device callback. */
	function mix_channels(_udata, stream, len) {
		stream.fill(mixer.silence);
		if (mix_music) mix_music(music_data, stream, len);
		const sdl_ticks = api.SDL_GetTicks();
		for (let i = 0; i < num_channels; ++i) {
			const c = mix_channel[i];
			if (c.paused) continue;
			if (c.expire > 0 && c.expire < sdl_ticks) {
				c.playing = 0;
				c.looping = 0;
				c.fading = MIX_NO_FADING;
				c.expire = 0;
				channelDonePlaying(i);
			} else if (c.fading !== MIX_NO_FADING) {
				const ticks = (sdl_ticks - c.ticks_fade) >>> 0;
				if (ticks >= c.fade_length) {
					api.Mix_Volume(i, c.fade_volume_reset); // restore the volume
					if (c.fading === MIX_FADING_OUT) {
						c.playing = 0;
						c.looping = 0;
						c.expire = 0;
						channelDonePlaying(i);
					}
					c.fading = MIX_NO_FADING;
				} else if (c.fading === MIX_FADING_OUT) {
					api.Mix_Volume(i, Math.trunc((c.fade_volume * (c.fade_length - ticks)) / c.fade_length));
				} else {
					api.Mix_Volume(i, Math.trunc((c.fade_volume * ticks) / c.fade_length));
				}
			}
			if (c.playing > 0) {
				let index = 0;
				let volume = Math.trunc((c.volume * c.chunk.volume) / MIX_MAX_VOLUME);
				while (c.playing > 0 && index < len) {
					const remaining = len - index;
					const mixable = Math.min(c.playing, remaining);
					const input = doEffects(i, c.chunk, c.samples, mixable);
					SDL_MixAudioFormat(stream.subarray(index), input, mixer.format, mixable, volume);
					c.samples += mixable;
					c.playing -= mixable;
					index += mixable;
					if (!c.playing && !c.looping) {
						c.fading = MIX_NO_FADING;
						c.expire = 0;
						channelDonePlaying(i);
						// "Update the volume after the application callback"
						volume = c.chunk ? Math.trunc((c.volume * c.chunk.volume) / MIX_MAX_VOLUME) : 0;
					}
				}
				// "If looping the sample and we are at its end, make sure we will still
				// return a full buffer". Every pass advances index by ≥ 1 byte (alen > 0 is
				// guaranteed by checkchunkintegral), so the loop ends (rule 21).
				while (c.looping && index < len) {
					const alen = c.chunk.alen;
					const remaining = Math.min(len - index, alen);
					const input = doEffects(i, c.chunk, 0, remaining);
					SDL_MixAudioFormat(stream.subarray(index), input, mixer.format, remaining, volume);
					if (c.looping > 0) --c.looping;
					c.samples = remaining;
					c.playing = alen - remaining;
					index += remaining;
				}
				if (!c.playing && c.looping) {
					if (c.looping > 0) --c.looping;
					c.samples = 0;
					c.playing = c.chunk.alen;
				}
			}
		}
		// "rcg06122001 run posteffects..." — Mix_DoEffects(MIX_CHANNEL_POST, stream, len)
		for (const { f, arg } of posteffects) f(MIX_CHANNEL_POST, stream, len, arg);
	}

	/** The thread is gone: this mixer goes on about where each sound is by the clock. */
	function takeBack() {
		const frame = (SDL_AUDIO_BITSIZE(mixer.format) / 8) * mixer.channels;
		for (const c of mix_channel) {
			c.placed = "";
			if (!c.playing && !c.looping) continue;
			const { alen } = c.chunk;
			const passed = Math.trunc(((api.SDL_GetTicks() - c.start_time) * mixer.freq) / 1000) * frame;
			c.samples = c.looping
				? (c.samples + passed) % alen
				: Math.min(c.samples + passed, alen - frame);
			c.playing = alen - c.samples;
		}
	}

	/** checkchunkintegral (mixer.c) — trims alen to whole frames; false when empty. */
	function checkchunkintegral(chunk) {
		let frame_width = 1;
		if ((mixer.format & 0xff) === 16) frame_width = 2;
		frame_width *= mixer.channels;
		chunk.alen -= chunk.alen % frame_width;
		return chunk.alen > 0;
	}

	Object.assign(api, {
		MIX_CHANNELS,
		MIX_DEFAULT_FREQUENCY,
		MIX_DEFAULT_FORMAT,
		MIX_DEFAULT_CHANNELS,
		MIX_MAX_VOLUME,
		MIX_NO_FADING,
		MIX_FADING_OUT,
		MIX_FADING_IN,
		Mix_Chunk,
		Mix_GetError: () => SDL_GetError(),
		Mix_SetError: (msg) => SDL_SetError(msg),

		/** Mix_OpenAudio → Mix_OpenAudioDevice(…, NULL, FREQUENCY | CHANNELS changes). */
		Mix_OpenAudio(frequency, format, nchannels, chunksize) {
			if (audio_opened) {
				if (format === mixer.format && nchannels === mixer.channels) {
					++audio_opened;
					return 0;
				}
				while (audio_opened) api.Mix_CloseAudio();
			}
			const desired = new SDL_AudioSpec({
				freq: frequency,
				format,
				channels: nchannels,
				samples: chunksize,
				callback: mix_channels,
				userdata: null,
			});
			const obtained = new SDL_AudioSpec();
			audio_device = api.SDL_OpenAudioDevice(
				null,
				0,
				desired,
				obtained,
				SDL_AUDIO_ALLOW_FREQUENCY_CHANGE | SDL_AUDIO_ALLOW_CHANNELS_CHANGE,
			);
			if (audio_device === 0) return -1;
			Object.assign(mixer, obtained);
			num_channels = MIX_CHANNELS;
			mix_channel = Array.from({ length: num_channels }, newChannel);
			reserved_channels = 0;
			mix_music = null;
			music_data = null;
			music_active = true;
			audio_opened = 1;
			api.SDL_PauseAudioDevice(audio_device, 0);
			return 0;
		},
		/** Mix_QuerySpec — JS returns the out-parameters: { opened, frequency, format, channels }. */
		Mix_QuerySpec() {
			if (!audio_opened) {
				SDL_SetError("Audio device hasn't been opened");
				return { opened: 0, frequency: 0, format: 0, channels: 0 };
			}
			return {
				opened: audio_opened,
				frequency: mixer.freq,
				format: mixer.format,
				channels: mixer.channels,
			};
		},
		Mix_CloseAudio() {
			if (!audio_opened) return;
			if (audio_opened === 1) {
				removeAllEffects(MIX_CHANNEL_POST);
				api.Mix_HaltChannel(-1);
				api.Mix_HaltMusic();
				api.Mix_SetThread(null);
				told.clear();
				api.SDL_CloseAudioDevice(audio_device);
				audio_device = 0;
				mix_channel = [];
				num_channels = 0;
				reserved_channels = 0;
				channel_done_callback = null;
				mix_music = null;
			}
			--audio_opened;
		},
		Mix_AllocateChannels(numchans) {
			if (numchans < 0 || numchans === num_channels) return num_channels;
			if (numchans < num_channels) {
				for (let i = numchans; i < num_channels; i++) {
					mix_channel[i].position = null; // Mix_UnregisterAllEffects
					api.Mix_HaltChannel(i);
				}
				mix_channel.length = numchans;
			} else {
				for (let i = num_channels; i < numchans; i++) mix_channel.push(newChannel());
			}
			num_channels = numchans;
			thread?.call("Mix_AllocateChannels", numchans);
			return num_channels;
		},
		Mix_ReserveChannels(num) {
			reserved_channels = Math.min(num, num_channels);
			return reserved_channels;
		},
		Mix_ChannelFinished(fn) {
			channel_done_callback = typeof fn === "function" ? fn : null;
		},
		Mix_QuickLoad_RAW(mem, len) {
			if (!audio_opened) {
				SDL_SetError("Audio device hasn't been opened");
				return null;
			}
			return new Mix_Chunk(mem, len);
		},
		Mix_FreeChunk(chunk) {
			if (!chunk) return;
			for (const c of mix_channel) {
				if (c.chunk === chunk) {
					c.playing = 0;
					c.looping = 0;
					thread?.call("Mix_HaltChannel", mix_channel.indexOf(c));
				}
			}
		},
		Mix_PlayChannel: (which, chunk, loops) => api.Mix_PlayChannelTimed(which, chunk, loops, -1),
		/** Port addition: `from`, the byte of the chunk to start at. */
		Mix_PlayChannelTimed(which, chunk, loops, ticks, from = 0) {
			if (!chunk) return SDL_SetError("Tried to play a NULL chunk");
			if (!checkchunkintegral(chunk)) return SDL_SetError("Tried to play a chunk with a bad frame");
			let ch = which;
			if (ch === -1) {
				let i = reserved_channels;
				for (; i < num_channels; ++i) {
					if (!api.Mix_Playing(i)) break;
				}
				if (i === num_channels) {
					SDL_SetError("No free channels available");
					ch = -1;
				} else {
					ch = i;
				}
			}
			if (valid(ch)) {
				const sdl_ticks = api.SDL_GetTicks();
				if (api.Mix_Playing(ch)) channelDonePlaying(ch);
				const c = mix_channel[ch];
				c.samples = from;
				c.playing = chunk.alen - from;
				c.looping = loops;
				c.chunk = chunk;
				c.paused = 0;
				c.fading = MIX_NO_FADING;
				c.start_time = sdl_ticks;
				c.expire = ticks > 0 ? sdl_ticks + ticks : 0;
				c.serial = ++plays;
				thread?.play(ch, c.serial, chunk, loops, ticks, from);
			}
			return ch;
		},
		Mix_Playing(which) {
			if (which === -1) {
				let status = 0;
				for (let i = 0; i < num_channels; ++i) if (api.Mix_Playing(i)) ++status;
				return status;
			}
			if (!valid(which)) return 0;
			const c = mix_channel[which];
			return c.playing > 0 || c.looping ? 1 : 0;
		},
		Mix_GetChunk: (channel) => (valid(channel) ? mix_channel[channel].chunk : null),
		Mix_HaltChannel(which) {
			if (which === -1) {
				for (let i = 0; i < num_channels; ++i) api.Mix_HaltChannel(i);
				return 0;
			}
			if (!valid(which)) return 0;
			const c = mix_channel[which];
			if (c.playing) {
				thread?.call("Mix_HaltChannel", which);
				channelDonePlaying(which);
				c.playing = 0;
				c.looping = 0;
			}
			c.expire = 0;
			if (c.fading !== MIX_NO_FADING) c.volume = c.fade_volume_reset; // restore volume
			c.fading = MIX_NO_FADING;
			return 0;
		},
		Mix_FadeOutChannel(which, ms) {
			let status = 0;
			if (!audio_opened) return 0;
			if (which === -1) {
				for (let i = 0; i < num_channels; ++i) status += api.Mix_FadeOutChannel(i, ms);
				return status;
			}
			if (!valid(which)) return 0;
			const c = mix_channel[which];
			if (c.playing && c.volume > 0 && c.fading !== MIX_FADING_OUT) {
				c.fade_volume = c.volume;
				c.fade_length = ms >>> 0;
				c.ticks_fade = api.SDL_GetTicks();
				// only change fade_volume_reset if we're not fading
				if (c.fading === MIX_NO_FADING) c.fade_volume_reset = c.volume;
				c.fading = MIX_FADING_OUT;
				thread?.call("Mix_FadeOutChannel", which, ms);
				++status;
			}
			return status;
		},
		Mix_Volume(which, volume) {
			if (which === -1) {
				if (!num_channels) return 0;
				let prev = 0;
				for (let i = 0; i < num_channels; ++i) prev += api.Mix_Volume(i, volume);
				return Math.trunc(prev / num_channels);
			}
			if (!valid(which)) return 0;
			const c = mix_channel[which];
			const prev = c.volume;
			if (volume >= 0) c.volume = Math.min(Math.trunc(volume), MIX_MAX_VOLUME);
			if (c.volume !== prev) thread?.call("Mix_Volume", which, c.volume);
			return prev;
		},
		Mix_VolumeChunk(chunk, volume) {
			if (!chunk) return -1;
			const prev = chunk.volume;
			if (volume >= 0) chunk.volume = Math.min(Math.trunc(volume), MIX_MAX_VOLUME);
			if (chunk.volume !== prev) thread?.chunkVolume(chunk, chunk.volume);
			return prev;
		},
		/** Mix_RegisterEffect (mixer.c) — `f(chan, stream, len, arg)` runs before the volume. */
		Mix_RegisterEffect(channel, f, d, arg) {
			const list = effectsOf(channel);
			if (!list) return 0;
			if (typeof f !== "function") {
				SDL_SetError("NULL effect callback");
				return 0;
			}
			list.push({ f, d: d ?? null, arg });
			return 1;
		},
		/** Mix_UnregisterEffect (mixer.c) — the first entry with this callback. */
		Mix_UnregisterEffect(channel, f) {
			const list = effectsOf(channel);
			if (!list) return 0;
			const at = list.findIndex((effect) => effect.f === f);
			if (at < 0) {
				SDL_SetError("No such effect registered");
				return 0;
			}
			const [{ d, arg }] = list.splice(at, 1);
			d?.(channel, arg);
			return 1;
		},
		/** Mix_UnregisterAllEffects (mixer.c). */
		Mix_UnregisterAllEffects(channel) {
			if (!effectsOf(channel)) return 0;
			if (channel !== MIX_CHANNEL_POST) mix_channel[channel].position = null;
			removeAllEffects(channel);
			return 1;
		},
		/**
		 * Mix_SetPosition (effect_position.c) — returns 1 on success, 0 on error. The
		 * effect lasts until the channel finishes (channelDonePlaying drops it).
		 */
		Mix_SetPosition(channel, angle, distance) {
			if (channel !== MIX_CHANNEL_POST && !valid(channel)) {
				SDL_SetError("Invalid channel number");
				return 0;
			}
			if (channel === MIX_CHANNEL_POST) return 1; // post-mix positioning: not used by GemRB
			// Sint16 angle, Uint8 distance, as the C signature casts them
			const a = Math.abs((angle << 16) >> 16) % 360; // "make angle between 0 and 359"
			const d = distance & 0xff;
			const placed = `${a} ${d}`;
			if (thread && mix_channel[channel].placed !== placed) {
				mix_channel[channel].placed = placed; // a game tells it for each channel whenever the view moves
				thread.call("Mix_SetPosition", channel, a, d);
			}
			// "Shortcut: unregister the effect if there's no positioning"
			if (!d && !a) {
				mix_channel[channel].position = null;
				return 1;
			}
			let room_angle = 0;
			if (mixer.channels === 2) room_angle = a > 180 ? 180 : 0; // exchange L and R
			// set_amplitudes, stereo: attenuate the far ear by quadrant
			let left = 255;
			let right = 255;
			if (mixer.channels === 2) {
				if (a < 90) left = 255 - Math.trunc(f32(255 * f32(a / 89)));
				else if (a < 180) left = Math.trunc(f32(255 * f32((a - 90) / 89)));
				else if (a < 270) right = 255 - Math.trunc(f32(255 * f32((a - 180) / 89)));
				else right = Math.trunc(f32(255 * f32((a - 270) / 89)));
			}
			const dist = 255 - d; // "flip it to our scale"
			mix_channel[channel].position = {
				left_f: f32((left & 0xff) / 255),
				right_f: f32((right & 0xff) / 255),
				distance_f: f32(dist / 255),
				room_angle,
			};
			return 1;
		},
		Mix_HookMusic(mix_func, arg) {
			if (typeof mix_func === "function") {
				music_data = arg;
				mix_music = mix_func;
			} else {
				music_data = null;
				mix_music = null; // back to the (idle) built-in music player
			}
		},
		// SDL_mixer's own music player is never used by GemRB; these only flip its state.
		Mix_PauseMusic() {
			music_active = false;
		},
		Mix_ResumeMusic() {
			music_active = true;
		},
		Mix_PausedMusic: () => (music_active ? 0 : 1),
		Mix_HaltMusic() {
			// halts SDL_mixer's own music player only — a hook keeps running
		},
		/**
		 * Port addition: from now on `to` makes the sound, or this mixer again (null). What plays goes on where it is.
		 * @param {NonNullable<typeof thread> | null} to
		 */
		Mix_SetThread(to) {
			if (thread) {
				thread.close();
				thread = null;
				takeBack();
			}
			if (!to) return;
			to.call("Mix_AllocateChannels", num_channels);
			for (const [effect, method, value] of told.values()) to.tell(effect, method, value);
			for (const [i, c] of mix_channel.entries()) {
				if (c.volume !== MIX_MAX_VOLUME) to.call("Mix_Volume", i, c.volume);
				if (!c.playing && !c.looping) continue;
				const now = api.SDL_GetTicks();
				c.start_time = now; // `samples` is where it is now (takeBack)
				to.play(
					i,
					c.serial,
					c.chunk,
					c.looping,
					c.expire ? Math.max(1, c.expire - now) : -1,
					c.samples,
				);
				if (c.fading === MIX_FADING_OUT)
					to.call("Mix_FadeOutChannel", i, Math.max(1, c.fade_length - (now - c.ticks_fade)));
			}
			thread = to;
		},
		/** Port addition: the thread has played this one to its end. */
		Mix_ThreadFinished(channel, serial) {
			const c = mix_channel[channel];
			if (c?.serial !== serial || (!c.playing && !c.looping)) return; // halted, or another plays there already
			c.playing = 0;
			c.looping = 0;
			c.expire = 0;
			if (c.fading !== MIX_NO_FADING) c.volume = c.fade_volume_reset;
			c.fading = MIX_NO_FADING;
			channelDonePlaying(channel);
		},
		/** Port addition: where the thread takes music, as a ring buffer does (mixer-thread.js), or null. */
		Mix_ThreadMusic: () => thread?.music ?? null,
		/**
		 * Port addition: calls a method of an effect on the thread.
		 * @param {boolean} [keep] also tell a thread that comes later
		 */
		Mix_TellThread(effect, method, value, keep = false) {
			if (keep) told.set(`${effect}.${method}`, [effect, method, value]);
			thread?.tell(effect, method, value);
		},
	});
	return api;
}
