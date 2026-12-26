// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the closed set of platform contracts
// (filesystem/video/audio/input/time) that GemRB reaches through `core->`; hosts inject them.
/**
 * Platform-injected contracts shared by every GemRB.js host (Node, web,
 * native). The engine core must never import `node:*` or use host globals;
 * it talks to the world exclusively through these interfaces.
 *
 * @module resources/contracts
 */

/**
 * @typedef {Object} RandomAccessFile
 * @property {string} name display name used in diagnostics
 * @property {number} size total byte length
 * @property {(offset: number, length: number) => Uint8Array} readSync
 *   Blocking positional read (GemRB PosixFile/fread) — exactly `length` bytes, or a
 *   `RangeError` when the window exceeds the file. The engine reads only through this.
 * @property {(offset: number, length: number) => Promise<Uint8Array>} [read]
 *   Optional async form for host-side tooling.
 * @property {(offset: number, length: number) => Promise<void> | null} [willNeed]
 *   Optional hint that this range will be read soon, as POSIX_FADV_WILLNEED: the host may bring it into memory in the
 *   background. The promise is for the host's own use; null when there is nothing to wait for (READAHEAD-1).
 * @property {() => (void|Promise<void>)} close
 */

/**
 * @typedef {Object} GameFilesystem
 * The one platform file seam (GemRB calls stat/opendir/fopen directly; the engine calls these,
 * synchronously, through core/System/VFS.js). Paths are POSIX-style, relative to the game root,
 * resolved case-insensitively like GemRB's `ResolveFilePath`.
 * @property {(path: string) => RandomAccessFile} openSync
 * @property {(path: string) => boolean} existsSync file or directory exists
 * @property {(path: string) => boolean} isDirectorySync
 * @property {(path: string) => string[]} listSync direct children (not recursive)
 * @property {(path: string) => string|null|undefined} [realNameSync] the last part of the path as it is stored,
 *   found whatever its case; null when nothing is there, undefined when the host has to be asked for a listing
 * @property {(path: string) => string|null} [resolveAbsolutePathSync] actual-case absolute OS path,
 *   or null when the host cannot inspect it (VFS ResolveCase boundary)
 * @property {(path: string) => Date|number|null} [modificationTimeSync] local modification time as a
 *   Date or epoch milliseconds; null when missing or unavailable (VFS.cpp:231–283)
 * @property {(path: string) => boolean} [makeDirectorySync] mkdir; true when created or already
 *   present (VFS.cpp:439–456). Hosts without it are read-only, as is the original data folder.
 * @property {(path: string, bytes: Uint8Array) => boolean} [writeFileSync] create or truncate a
 *   file and store the bytes (fopen "wb" + fwrite + fclose under PosixFile).
 * @property {(path: string) => boolean} [unlinkSync] remove a file; true when gone (VFS.cpp:637–645)
 * @property {(path: string) => boolean} [removeDirectorySync] rmdir of an empty directory; true when
 *   gone (VFS.cpp:647–655)
 * @property {(from: string, to: string) => boolean} [renameDirectorySync] move a directory to a
 *   free path, including its contents (SaveGameIterator.cpp:370–381)
 * @property {(path: string) => Promise<RandomAccessFile>} [open] async forms for host tooling
 * @property {(path: string) => Promise<boolean>} [exists]
 * @property {(path: string) => Promise<string[]>} [list]
 */

/**
 * @typedef {Object} CompressionService
 * @property {(deflateBytes: Uint8Array) => Uint8Array} inflateSync
 *   Blocking zlib inflate — the codec under ZLibManager (BIF/BIFC, BAMC, PVRZ).
 * @property {((bytes: Uint8Array) => {out: Uint8Array, consumed: number})?} [inflateSyncInfo]
 *   Inflate that also reports how many input bytes it consumed. A padded chunk leaves a tail
 *   past `Z_STREAM_END`, which upstream seeks back onto the source stream (`avail_in > 0`), so a
 *   codec that omits this reports the whole read as consumed and the next block desyncs
 *   (`plugins/ZLibManager/ZLibManager.js:52–68`).
 * @property {((bytes: Uint8Array) => Uint8Array)?} [deflateSync]
 * @property {(deflateBytes: Uint8Array) => Promise<Uint8Array>} inflate
 *   zlib (RFC 1950) inflate — the format GemRB's zlib compressor plugin uses
 *   for `BIF V1.0` / `BIFCV1.0` archives, BAMCV1/MOSCV1 containers, etc.
 * @property {((bytes: Uint8Array) => Promise<Uint8Array>)?} [deflate]
 *   zlib deflate — used by the PNG encoder for smaller IDAT chunks.
 */

/**
 * @typedef {Object} GameConfig
 * @property {string} gamePath
 * @property {string} [dataPath="data"]
 * @property {string} [overridePath="override"]
 * @property {string[]} [cdPaths=[]]
 * @property {string} [gameType] GemRB.cfg GameType ("bg2" | "bg2ee"); unset = detect
 */

/**
 * @typedef {Object} TimeService
 * The host's clock and scheduler (GemRB reads SDL_GetTicks through its video driver). The
 * engine also runs headless, driven tick by tick from tests.
 * @property {() => number} now monotonic milliseconds
 * @property {(cb: () => void, ms: number) => number} schedule
 * @property {(id: number) => void} cancel
 */

/**
 * @typedef {Object} PlatformServices
 * What a host supplies besides the SDL library: the file seam, zlib and a clock.
 * Drawing, sound and input are GemRB's own SDL drivers (`plugins/SDLVideo`,
 * `plugins/SDLAudio`) over the injected SDL2 API (`@gemrb-js/sdl`), so they are not listed
 * here. See docs/engine/platform-interface.md.
 * @property {GameFilesystem} filesystem
 * @property {CompressionService} compression
 * @property {TimeService} [time]
 */

export {};
