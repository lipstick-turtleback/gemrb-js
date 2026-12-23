// Foot circles, target marks and the outlines of doors, chests and items as smooth lines, where the
// picture has more than one real pixel for each of the game's ("Sharp text and lines"; owner request
// 2026-12-23; docs/engine/mechanics/presentation/rendering.md § Fine circles and outlines).
// The engine still decides what is drawn, where, when and in which colour. This only replaces how the
// driver fills the pixels of an ellipse (SDLVideo.cpp:394-398) and of a polygon (SDL20Video.cpp:701-730).
// SPDX-License-Identifier: GPL-2.0-or-later
import { BlitFlags, GameControl } from "@grb/engine";

/** Half the width of a line, in game pixels, where it is solid and where it has faded out: as much
 * colour in all as the driver's line of one pixel. */
const SOLID = 0.25;
const FADED = 0.75;
/** A corner's point reaches at most this many times the line's width. */
const LONGEST_CORNER = 2.5;

/** An arc as points; `turns` of 1 is the whole ellipse, without its first point again at the end. */
export function arc(x, y, rx, ry, from = 0, turns = 1) {
	const whole = Math.min(96, Math.max(24, Math.ceil((rx + ry) * 1.2)));
	const n = Math.max(1, Math.ceil(whole * Math.abs(turns)));
	const out = [];
	for (let i = 0; i < n + (Math.abs(turns) < 1 ? 1 : 0); i++) {
		const angle = from + (i / n) * turns * 2 * Math.PI;
		out.push({ x: x + rx * Math.cos(angle), y: y + ry * Math.sin(angle) });
	}
	return out;
}

/**
 * The triangles of a closed line: solid in the middle, fading out to both sides.
 * @param {{x: number, y: number}[]} path
 * @returns {{ xy: number[], solid: number[] }} places, and 1 or 0 for each: solid or gone
 */
export function outline(path) {
	const points = path.filter((p, i) => {
		const before = path[(i || path.length) - 1];
		return Math.hypot(p.x - before.x, p.y - before.y) > 0.01;
	});
	const n = points.length;
	const xy = [];
	const solid = [];
	if (n < 3) return { xy, solid };
	const normal = (a, b) => {
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		return { x: (a.y - b.y) / length, y: (b.x - a.x) / length };
	};
	/** Sideways at each point: both lines that meet there keep their width. */
	const side = points.map((p, i) => {
		const a = normal(points[(i || n) - 1], p);
		const b = normal(p, points[(i + 1) % n]);
		const x = a.x + b.x;
		const y = a.y + b.y;
		const square = x * x + y * y; // 4 on a straight line, 0 where it turns back
		if (square < 1e-6) return { x: b.x, y: b.y };
		const scale = Math.min(2 / square, LONGEST_CORNER / Math.sqrt(square));
		return { x: x * scale, y: y * scale };
	});
	const rails = [-FADED, -SOLID, SOLID, FADED];
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		for (let k = 0; k < 3; k++) {
			for (const [p, rail] of [
				[i, k],
				[j, k],
				[i, k + 1],
				[i, k + 1],
				[j, k],
				[j, k + 1],
			]) {
				xy.push(points[p].x + side[p].x * rails[rail], points[p].y + side[p].y * rails[rail]);
				solid.push(rail === 1 || rail === 2 ? 1 : 0);
			}
		}
	}
	return { xy, solid };
}

/** The inside of a polygon (even-odd, as the driver's) in rows of half a pixel, as triangles. */
export function inside(points) {
	let top = Number.POSITIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	for (const { y } of points) {
		top = Math.min(top, y);
		bottom = Math.max(bottom, y);
	}
	const xy = [];
	for (let row = Math.floor(top * 2); row < Math.ceil(bottom * 2); row++) {
		const y = row / 2 + 0.25;
		const cuts = [];
		points.forEach((a, i) => {
			const b = points[(i + 1) % points.length];
			if (a.y <= y !== b.y <= y) cuts.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
		});
		cuts.sort((a, b) => a - b);
		for (let i = 0; i + 1 < cuts.length; i += 2) {
			const [l, r, t, b] = [cuts[i], cuts[i + 1], row / 2, row / 2 + 0.5];
			xy.push(l, t, r, t, l, b, l, b, r, t, r, b);
		}
	}
	return xy;
}

/** Draw shapes finely on `video` from now on, if it has the pixels for it; returns the way back. */
export function installFineShapes(video, ControlClass = GameControl) {
	if (!(video.density > 1)) return () => {};
	/** Shapes of polygons relative to their first corner's box; gone with the polygon. */
	const shapes = new WeakMap();
	let xy = new Float32Array(4096);
	let colours = new Uint8Array(8192);

	const paint = (places, solid, dx, dy, color, flags) => {
		const n = places.length / 2;
		if (!n) return;
		if (xy.length < n * 2) {
			xy = new Float32Array(n * 3);
			colours = new Uint8Array(n * 6);
		}
		for (let i = 0; i < n; i++) {
			xy[i * 2] = places[i * 2] + dx;
			xy[i * 2 + 1] = places[i * 2 + 1] + dy;
			colours[i * 4] = color.r;
			colours[i * 4 + 1] = color.g;
			colours[i * 4 + 2] = color.b;
			colours[i * 4 + 3] = solid && !solid[i] ? 0 : color.a;
		}
		video.updateRenderTarget(color, flags);
		video.drawRawGeometry(xy.subarray(0, n * 2), colours.subarray(0, n * 4), flags);
	};
	const line = (path, color, flags) => {
		const { xy: places, solid } = outline(path);
		paint(places, solid, 0, 0, color, flags | BlitFlags.BLENDED);
	};

	const own = { drawEllipseImp: video.drawEllipseImp, drawPolygonImp: video.drawPolygonImp };
	video.drawEllipseImp = function (rect, color, flags) {
		const { x, y, w, h } = rect;
		// PlotEllipse keeps the pixels inside the rect (Geometry.cpp:202); lines run through their middle
		if (w < 4 || h < 4) return own.drawEllipseImp.call(this, rect, color, flags);
		line(arc(x + w / 2, y + h / 2, (w - 1) / 2, (h - 1) / 2), color, flags);
	};
	video.drawPolygonImp = function (poly, origin, color, fill, flags) {
		if (poly.vertices.length < 3 || (fill && !poly.rasterData?.length))
			return own.drawPolygonImp.call(this, poly, origin, color, fill, flags);
		let shape = shapes.get(poly);
		if (!shape) {
			const { x, y } = poly.BBox;
			const points = poly.vertices.map((v) => ({ x: v.x - x + 0.5, y: v.y - y + 0.5 }));
			shape = { line: outline(points), inside: inside(points) };
			shapes.set(poly, shape);
		}
		const { x, y } = origin;
		if (fill) paint(shape.inside, null, x, y, color, flags);
		else paint(shape.line.xy, shape.line.solid, x, y, color, flags | BlitFlags.BLENDED);
	};

	// DrawTargetReticle (GameControl.cpp:317-395) draws four pieces of an ellipse, each joined to its
	// middle by two lines. The lines hold the corners of all four; the points between are the arcs.
	const proto = ControlClass.prototype;
	const reticle = proto.drawTargetReticle;
	proto.drawTargetReticle = function (size, color, p, radialOffset = 0) {
		const target = this.services.video;
		if (target !== video) return reticle.call(this, size, color, p, radialOffset);
		const calls = [];
		const { drawPoint, drawLine } = video;
		video.drawPoint = (...args) => calls.push([drawPoint, args]);
		video.drawLine = (...args) => calls.push([drawLine, args]);
		try {
			reticle.call(this, size, color, p, radialOffset);
		} finally {
			video.drawPoint = drawPoint;
			video.drawLine = drawLine;
		}
		const lines = calls.filter(([draw]) => draw === drawLine).map(([, args]) => args);
		if (lines.length !== 8) {
			for (const [draw, args] of calls) draw.apply(video, args); // too small to have four pieces
			return;
		}
		const rx = size * 4 - 5 + radialOffset; // GameControl.cpp:322-325
		const ry = size * 3 - 5 + radialOffset;
		// right, left, below and above: the two lines of each, in the order they are drawn
		for (const [first, last] of [
			[0, 3],
			[1, 2],
			[4, 5],
			[6, 7],
		]) {
			const middle = lines[first][1];
			const angle = ([tip]) => Math.atan2((tip.y - middle.y) / ry, (tip.x - middle.x) / rx);
			const from = angle(lines[first]);
			let turn = angle(lines[last]) - from;
			if (turn > Math.PI) turn -= 2 * Math.PI; // the short way round
			if (turn < -Math.PI) turn += 2 * Math.PI;
			line(
				[middle, ...arc(middle.x, middle.y, rx - 0.5, ry - 0.5, from, turn / (2 * Math.PI))],
				color,
				BlitFlags.NONE,
			);
		}
	};
	return () => {
		Object.assign(video, own);
		proto.drawTargetReticle = reticle;
	};
}
