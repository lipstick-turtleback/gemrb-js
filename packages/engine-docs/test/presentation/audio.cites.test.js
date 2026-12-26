// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the oracle half of packages/engine-docs/mechanics/presentation/audio.md: the numbers the page
// quotes and the spans it cites for them. Each row below is a sentence on the page; the test
// reads the oracle line and asserts the claim, so a moved function or a wrong span fails here
// rather than reading plausibly forever.
//
// Six of these spans were wrong when this file was written (wave 27): `SoundMgr.h:14` pointed at
// the class-comment close (`:15` has the class), `MusicMgr.h:18–33` started at `HardEnd` and so
// omitted `End()` (`:17`), `BufferCache.h:29` was a brace (`:32` has the typedef),
// `SDLAudio.cpp:363–364` was the tail of `CreatePlaybackSource` (`:366–368` has the
// `audioChannels * minQueueSize` ring), `WAVReader.cpp:139–143` was the `fmt` *header* read
// (`:147–148` is the `memset` + short read), and `SDLAudio.cpp:152–158` opened on a blank line
// (`:153`).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const ORACLE = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const absent = !existsSync(ORACLE) && "GemRB checkout absent";

/** Line `n` (1-based) of an oracle file, trimmed. */
function at(path, n) {
	return (readFileSync(new URL(path, ORACLE), "utf8").split("\n")[n - 1] ?? "").trim();
}

test("the cache sizes, the queue size and the device format are the page's numbers", {
	skip: absent,
}, () => {
	// Decoded-buffer LRU: 40 for playback, 60 for ambients (BufferCache.h:32 is the typedef).
	assert.match(at("core/Audio/Playback.h", 54), /AudioBufferCache bufferCache \{ 40 \};/u);
	assert.match(at("core/Audio/AmbientMgr.h", 87), /AudioBufferCache bufferCache \{ 60 \};/u);
	assert.match(
		at("core/Audio/BufferCache.h", 32),
		/using AudioBufferCache = LRUCache<BufferCacheEntry, BufferInUse>;/u,
	);
	// Stream queue: 16384 per queue, and the SDL ring is channels x minQueueSize.
	assert.match(
		at("core/Audio/AudioBackend.h", 17),
		/STREAM_QUEUE_MIN_SIZE = 16384;/u,
		"the size the page quotes, with the 'volume slider delay' comment above it",
	);
	assert.match(at("plugins/SDLAudio/SDLAudio.cpp", 368), /audioChannels \* minQueueSize/u);
	assert.match(at("plugins/SDLAudio/SDLAudio.cpp", 366), /CreateStreamable\(/u);
	// Device: 22050 Hz, stereo, 1024-sample buffer; 24 channels with one reserved.
	assert.match(
		at("plugins/SDLAudio/SDLAudio.cpp", 336),
		/Mix_OpenAudio\(22050, MIX_DEFAULT_FORMAT, 2, 1024\)/u,
	);
	assert.match(
		at("plugins/SDLAudio/SDLAudio.cpp", 340),
		/ChannelManager::Init\(24, RESERVED_CHANNELS\)/u,
	);
	assert.match(at("plugins/SDLAudio/SDLAudio.cpp", 17), /RESERVED_CHANNELS = 1;/u);
});

test("the three structural cites name the declaration the page says they do", {
	skip: absent,
}, () => {
	// `SoundMgr` is a Resource plugin base — at :15, not on the comment close at :14.
	assert.match(at("core/SoundMgr.h", 15), /class GEM_EXPORT SoundMgr : public Resource/u);
	assert.doesNotMatch(at("core/SoundMgr.h", 14), /class /u, "the page cited the comment close");
	// `MusicMgr`'s method block starts at End(), so a span that begins at :18 loses it.
	assert.match(at("core/MusicMgr.h", 17), /virtual void End\(void\) = 0;/u);
	assert.match(at("core/MusicMgr.h", 18), /virtual void HardEnd\(void\) = 0;/u);
	// The WAV law is the zero-fill plus the length-bounded read, not the 8-byte chunk header.
	assert.match(at("plugins/WAVReader/WAVReader.cpp", 147), /memset\(&fmt, 0, sizeof\(fmt\)\);/u);
	assert.match(at("plugins/WAVReader/WAVReader.cpp", 148), /str->Read\(&fmt, fmt_hdr\.length\);/u);
	// Positive control for the last pair: the chunk header really is read earlier, at :141–143.
	assert.match(at("plugins/WAVReader/WAVReader.cpp", 141), /str->Read\(&fmt_hdr\.fourcc, 4\);/u);
});

test("the listener re-apply cite is SetListenerPosition, not the chunk-load tail", {
	skip: absent,
}, () => {
	// Wave 31: the page cited `:396–405` for "re-applied on config/position/listener changes".
	// That range is the chunk-load error path plus GetListenerPosition; the re-apply loop is
	// SDLAudioBackend::SetListenerPosition, which re-runs every issued channel's ConfigChannel.
	assert.match(at("plugins/SDLAudio/SDLAudio.cpp", 409), /SDLAudioBackend::SetListenerPosition/u);
	assert.match(at("plugins/SDLAudio/SDLAudio.cpp", 415), /channel->ConfigChannel\(\);/u);
	// ConfigChannel is the half that sets both products (:153–158 in the page's first span).
	assert.match(
		at("plugins/SDLAudio/SDLAudio.cpp", 156),
		/MIX_MAX_VOLUME \* config\.masterVolume \/ 100/u,
	);
	// Positive control: the old end line really is the chunk-load failure branch.
	assert.match(at("plugins/SDLAudio/SDLAudio.cpp", 396), /if \(!chunk\) \{/u);
	assert.doesNotMatch(
		at("plugins/SDLAudio/SDLAudio.cpp", 405),
		/ConfigChannel|SetChannelPosition/u,
	);
});
