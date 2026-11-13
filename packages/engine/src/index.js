// @grb/engine — faithful 1:1 GemRB core port (docs/engine/full-port-roadmap.md).
// Wave 0 foundations land here first; the tree mirrors gemrb/core + gemrb/plugins.
// SPDX-License-Identifier: GPL-2.0-or-later

export {
	bg2TimeStruct,
	distance,
	EARelationResult,
	eaRelation,
	feet2Pixels,
	personalDistance,
	personalDistanceScriptables,
	personalLineDistance,
	ScriptableType,
	schedule,
	squaredDistance,
	squaredPersonalDistance,
	squaredPersonalDistanceScriptables,
	TimeStruct,
	withinAudibleRange,
	withinPersonalRange,
	withinRange,
} from "./core/Core.js";
export { DebugMode, inDebugMode, setDebugMode } from "./core/Debug.js";
export { GEM_EOF, GEM_ERROR, GEM_OK } from "./core/errors.js";
export {
	angleFromPoints,
	area2,
	collinear,
	distance as pointDistance,
	intersectSegmentScanline,
	intersectSegments,
	left,
	plotCircle,
	plotEllipse,
	rotatePoint,
	squaredDistance as pointSquaredDistance,
} from "./core/Geometry.js";
export {
	BitOp,
	CHARGE_COUNTERS,
	GFFlags,
	setBits,
	strtosigned,
	strtounsigned,
	validSignedNumber,
	validUnsignedNumber,
} from "./core/globals.js";
export {
	DiffMode,
	IE_VARIABLE_SIZE,
	ieStrRef,
	ieVarsMap,
	isStar,
	makeVariable,
	RESREF_SIZE,
} from "./core/ie_types.js";
export {
	BasePoint,
	Point,
	Region,
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	SearchmapPoint,
	Size,
} from "./core/Region.js";
export {
	getInstance,
	MT19937_64,
	RAND,
	RandomFlip,
	RandomPoint,
	RNG,
	seedInstance,
} from "./core/RNG.js";
export { AREVersion, CREVersion, GAMVersion } from "./core/versions.js";
export { IE } from "./includes/ie_stats.js";
