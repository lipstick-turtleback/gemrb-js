/**
 * Platform-injected contracts shared by every GemRB.js host (Node, browser,
 * Electron). The engine core must never import `node:*` or use DOM globals;
 * it talks to the world exclusively through these interfaces.
 *
 * @module resources/contracts
 */

/**
 * @typedef {Object} RandomAccessFile
 * @property {string} name display name used in diagnostics
 * @property {number} size total byte length
 * @property {(offset: number, length: number) => Promise<Uint8Array>} read
 *   Positional read; must resolve to exactly `length` bytes or reject with a
 *   `RangeError` when the window exceeds the file.
 * @property {() => Promise<void>} close
 */

/**
 * @typedef {Object} GameFilesystem
 * @property {(path: string) => Promise<RandomAccessFile>} open
 *   Open by POSIX-style relative path. Resolution must be case-insensitive
 *   the way GemRB's `ResolveFilePath` is on case-insensitive installs.
 * @property {(path: string) => Promise<boolean>} exists
 * @property {(path: string) => Promise<string[]>} list directory names (not recursive)
 */

/**
 * @typedef {Object} CompressionService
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
 * a DOM/UiService overlay (pixels-vs-DOM law). See docs/engine/platform-interface.md.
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
 * @property {(src: string|Uint8Array, opts?: {volume?:number,pan?:number,loop?:boolean}) => number} playSound
 * @property {(src: string|Uint8Array, opts?: {loop?:boolean}) => void} playMusic
 * @property {() => void} stopMusic
 * @property {(handle: number) => void} stopSound
 * @property {(v: number) => void} setMasterVolume
 * @property {(muted: boolean) => void} setMuted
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
