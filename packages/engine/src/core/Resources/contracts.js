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
 * @typedef {Object} Surface
 * @property {number} width
 * @property {number} height
 * @property {Uint8Array} data RGBA pixels (row-major)
 */

/**
 * @typedef {Object} VideoService
 * The raster seam (GemRB `Video` plugin). World raster only; text/windows may use
 * a host UI overlay (the interim rendering-layer split). See docs/engine/platform-interface.md.
 * @property {(w: number, h: number) => Surface} createCanvas
 * @property {(src: Surface, dx: number, dy: number, opts?: object) => void} blit
 * @property {(src: Surface, dx: number, dy: number, dw: number, dh: number, opts?: object) => void} blitScaled
 * @property {(x: number, y: number, w: number, h: number, rgba: number) => void} fillRect
 * @property {(x0: number, y0: number, x1: number, y1: number, rgba: number) => void} drawLine
 * @property {(text: string, x: number, y: number, style?: object) => void} drawText
 * @property {(pal: Uint8Array) => void} setPalette
 * @property {(rgba: number) => void} setTint
 * @property {(rect?: {x:number,y:number,w:number,h:number}) => void} setClip
 * @property {() => void} present
 * @property {() => {w: number, h: number}} screenSize
 */

/**
 * @typedef {Object} AudioService
 * GemRB `Audio`/`SoundMgr`/`MusicMgr` seam.
 * @property {(src: string|Uint8Array, opts?: {volume?:number,pan?:number,angle?:number,loop?:boolean,name?:string}) => number} playSound
 * @property {(src: string|Uint8Array, opts?: {loop?:boolean,name?:string}) => void} playMusic
 * @property {() => void} stopMusic
 * @property {(handle: number) => void} stopSound
 * @property {(handle: number, ms?: number) => void} fadeOut
 * @property {(handle: number, angle?: number, distance?: number) => void} setPosition
 * @property {(handle: number, v: number) => void} setVolume
 * @property {(handle: number, rate: number) => void} setPlaybackRate
 * @property {(volume?: number, minQueueSize?: number) => ({feed:(rate:number,data:Float32Array)=>boolean,hasProcessed:()=>boolean,pause:()=>void,resume:()=>void,reclaim:()=>void,stop:()=>void,setVolume:(v:number)=>void}|null)} createMusicStream
 * @property {(bytes: Uint8Array) => Promise<{sampleRate:number,data:Float32Array}>} decodeMusic
 * @property {(v: number) => void} setMasterVolume
 * @property {(muted: boolean) => void} setMuted
 * @property {() => void} resume
 */

/**
 * @typedef {Object} InputEvent
 * @property {"mousemove"|"mousedown"|"mouseup"|"wheel"|"keydown"|"keyup"} type
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [button]
 * @property {number} [delta]
 * @property {string} [key]
 */

/**
 * @typedef {Object} InputService
 * GemRB `Interface` event pump seam — reports raw events; the engine decides actions.
 * @property {() => InputEvent[]} pollEvents
 * @property {() => {x:number,y:number,buttons:number}} mouseState
 * @property {(kind: string) => void} setCursor
 * @property {(code: string) => boolean} keyState
 */

/**
 * @typedef {Object} TimeService
 * GemRB `GlobalTimer` seam. The sim also exposes advanceTicks(n) for headless drive.
 * @property {() => number} now monotonic milliseconds
 * @property {(cb: () => void, ms: number) => number} schedule
 * @property {(id: number) => void} cancel
 */

/**
 * @typedef {Object} PlatformServices
 * The strict portability layer injected into the engine at boot. Replacing this
 * object is the ONLY change needed to run the engine on another device.
 * @property {GameFilesystem} filesystem
 * @property {CompressionService} compression
 * @property {VideoService} [video]
 * @property {AudioService} [audio]
 * @property {InputService} [input]
 * @property {TimeService} [time]
 */

export {};
