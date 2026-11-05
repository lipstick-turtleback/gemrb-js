/**
 * GemRB.js engine core public surface.
 */

export { BinaryFormatError, UnsupportedFormatError } from "./binary/errors.js";
export { BinaryReader } from "./binary/reader.js";
export { openBifArchive } from "./formats/bif.js";
export { parseIds } from "./formats/ids.js";
export { normalizeResRef, parseChitinKey, splitLocator } from "./formats/key.js";
export { parse2da, queryRow } from "./formats/table-2da.js";
export { parseTlk } from "./formats/tlk.js";
export { DirectorySource } from "./resources/directory-source.js";
export { createGameSources } from "./resources/game-sources.js";
export { KeySource } from "./resources/key-source.js";
export { MemoryFilesystem } from "./resources/memory-fs.js";
export { EXT_BY_TYPE, extToType, TYPE_BY_EXT, typeExt } from "./resources/resource-types.js";
export { ResourceScheduler } from "./resources/scheduler.js";
