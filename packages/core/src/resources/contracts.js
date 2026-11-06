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

export {};
