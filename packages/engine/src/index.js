// @grb/engine — faithful 1:1 GemRB core port (docs/engine/full-port-roadmap.md).
// Wave 0 foundations land here first; the tree mirrors gemrb/core + gemrb/plugins.
// SPDX-License-Identifier: GPL-2.0-or-later

export {
	angleFromPoints,
	area2,
	collinear,
	distance,
	intersectSegmentScanline,
	intersectSegments,
	left,
	plotCircle,
	plotEllipse,
	rotatePoint,
	squaredDistance,
} from "./core/Geometry.js";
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
