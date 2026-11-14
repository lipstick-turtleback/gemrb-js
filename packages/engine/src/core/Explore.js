// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/FogRenderer.h
// Purpose: FogRenderer declarations for core engine behavior.
// Readiness: partial, unmeasured
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata


import { BasePoint, SearchmapPoint } from "./Region.js";

export const MAX_VISIBILITY = 30; // GameData.h:104

/** FogRenderer.h:44–54. Search-map samples use the cell's top-left pixel. */
export class FogPoint extends BasePoint {
	constructor(point) {
		const pixel = point instanceof SearchmapPoint ? point.toNavmapOrigin() : point;
		super((pixel.x / 32) | 0, (pixel.y / 32) | 0);
	}
}

/** Explore::Init and AddLOS (GameData.cpp:1048–1112). */
function visibilityRays(largeFog) {
	const rays = [];
	const radius = MAX_VISIBILITY;
	const offset = Number(largeFog);
	const addRay = (x, y) => {
		rays.push(
			Array.from(
				{ length: radius },
				(_, i) =>
					new SearchmapPoint(
						Math.trunc((x * i + radius / 2) / radius) + offset,
						Math.trunc((y * i + radius / 2) / radius) + offset,
					),
			),
		);
	};
	let x = radius;
	let error = 0;
	let xChange = 1 - 2 * radius;
	let yChange = 1;
	for (let y = 0; x >= y; y++) {
		addRay(x, y);
		addRay(-x, y);
		addRay(-x, -y);
		addRay(x, -y);
		addRay(y, x);
		addRay(-y, x);
		addRay(-y, -x);
		addRay(y, -x);
		error += yChange;
		yChange += 2;
		if (2 * error + xChange > 0) {
			x--;
			error += xChange;
			xChange += 2;
		}
	}
	return rays;
}

export const VISIBILITY_RAYS = [visibilityRays(false), visibilityRays(true)];
