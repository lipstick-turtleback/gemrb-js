// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BlitFlags, Color, GameControl, GemPolygon, Point, Region } from "@gemrb-js/engine";
import { arc, inside, installFineShapes, outline } from "../src/drawing/fine-shapes.js";

const box = (xy) => {
	const [xs, ys] = [0, 1].map((k) => xy.filter((_, i) => i % 2 === k));
	return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
/** The area of triangles, each corner weighted by how solid it is. */
const area = (xy, solid) => {
	let sum = 0;
	for (let i = 0; i < xy.length; i += 6) {
		const [ax, ay, bx, by, cx, cy] = xy.slice(i, i + 6);
		const share = solid ? (solid[i / 2] + solid[i / 2 + 1] + solid[i / 2 + 2]) / 3 : 1;
		sum += (Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2) * share;
	}
	return sum;
};
const SQUARE = [new Point(0, 0), new Point(10, 0), new Point(10, 10), new Point(0, 10)];

test("a line has as much colour as the driver's line of one pixel", () => {
	const { xy, solid } = outline(SQUARE);
	assert.ok(Math.abs(area(xy, solid) - 40) < 1.5, `${area(xy, solid)} for 40 pixels of line`);
	assert.deepEqual(box(xy), [-0.75, -0.75, 10.75, 10.75], "corners are square");
});

test("points in one place, and a path that turns back, do no harm", () => {
	assert.deepEqual(outline([SQUARE[0], SQUARE[0], SQUARE[1]]).xy, []);
	const spike = outline([new Point(0, 0), new Point(10, 0), new Point(20, 0), new Point(10, 0)]);
	assert.ok(spike.xy.every(Number.isFinite));
	const needle = outline([new Point(0, 0), new Point(100, 1), new Point(0, 2)]);
	assert.ok(box(needle.xy)[2] < 103, "a sharp corner does not shoot out");
});

test("a circle is whole, and a piece of it ends where it should", () => {
	const whole = arc(0, 0, 10, 5);
	assert.ok(whole.length >= 24 && whole.length <= 96);
	const piece = arc(0, 0, 10, 5, 0, 0.25);
	assert.deepEqual(
		[piece[0], piece.at(-1)].map(({ x, y }) => [Math.round(x), Math.round(y)]),
		[
			[10, 0],
			[0, 5],
		],
	);
});

test("the inside is filled once, holes and corners included", () => {
	assert.equal(area(inside(SQUARE)), 100);
	const notch = [...SQUARE.slice(0, 3), new Point(5, 5), SQUARE[3]];
	assert.ok(Math.abs(area(inside(notch)) - 75) < 0.5);
});

function stage(sharp) {
	const log = [];
	const say =
		(name) =>
		(...args) =>
			log.push([name, ...args]);
	const video = {
		sharp,
		updateRenderTarget: say("target"),
		drawRawGeometry: (xy, colours, flags) => log.push(["shape", [...xy], [...colours], flags]),
		drawEllipseImp: say("ellipse"),
		drawPolygonImp: say("polygon"),
		drawPoint: say("point"),
		drawLine: say("line"),
	};
	class Control extends GameControl {}
	return { video, log, Control };
}
const GREEN = new Color(0, 255, 0, 255);

test("the switch works at once, both ways; without it the driver draws", () => {
	const { video, log, Control } = stage(false);
	installFineShapes(video, Control);
	const control = Object.create(Control.prototype);
	Object.defineProperty(control, "services", { value: { video } });
	const square = new GemPolygon([
		new Point(0, 0),
		new Point(9, 0),
		new Point(9, 9),
		new Point(0, 9),
	]);
	const draw = () => {
		video.drawEllipseImp(new Region(100, 50, 32, 24), GREEN, BlitFlags.NONE);
		video.drawPolygonImp(square, new Point(5, 7), GREEN, false, BlitFlags.NONE);
		control.drawTargetReticle(6, GREEN, new Point(200, 100));
		return new Set(log.splice(0).map(([name]) => name));
	};
	const drivers = new Set(["ellipse", "polygon", "line", "point"]);
	assert.deepEqual(draw(), drivers);
	video.sharp = true;
	assert.deepEqual(draw(), new Set(["target", "shape"]));
	video.sharp = false;
	assert.deepEqual(draw(), drivers);
});

test("circles and highlights keep their place, colour and blending", () => {
	const { video, log, Control } = stage(true);
	const own = video.drawEllipseImp;
	const restore = installFineShapes(video, Control);
	video.drawEllipseImp(new Region(100, 50, 32, 24), GREEN, BlitFlags.NONE);
	const [[, colour], [, xy, colours, flags]] = log.splice(0);
	assert.equal(colour, GREEN);
	assert.equal(flags, BlitFlags.BLENDED);
	const [l, t, r, b] = box(xy);
	for (const [got, want] of [
		[l, 100],
		[t, 50],
		[r, 132],
		[b, 74],
	])
		assert.ok(Math.abs(got - want) < 0.3, `${got} is not near ${want}`);
	assert.deepEqual(new Set(colours.filter((_, i) => i % 4 === 3)), new Set([0, 255]));

	const door = new GemPolygon([
		new Point(20, 20),
		new Point(40, 22),
		new Point(38, 60),
		new Point(21, 58),
	]);
	const half = new Color(0, 255, 255, 128);
	video.drawPolygonImp(door, new Point(5, 7), half, true, BlitFlags.MOD);
	const [, [, fill, tints, mode]] = log.splice(0);
	assert.equal(mode, BlitFlags.MOD);
	assert.deepEqual(new Set(tints.filter((_, i) => i % 4 === 3)), new Set([128]), "no faded rim");
	assert.ok(box(fill)[0] >= 5.5 && box(fill)[1] >= 7.5);
	video.drawPolygonImp(door, new Point(5, 7), half, false, BlitFlags.NONE);
	assert.equal(log.splice(0)[1][3], BlitFlags.BLENDED);

	video.drawEllipseImp(new Region(0, 0, 3, 3), GREEN, BlitFlags.NONE);
	assert.equal(log.splice(0)[0][0], "ellipse", "a dot stays the driver's");
	restore();
	assert.equal(video.drawEllipseImp, own);
	assert.ok(Object.hasOwn(Control.prototype, "drawTargetReticle"));
});

test("a target mark is four closed pieces around the same middle", () => {
	const { video, log, Control } = stage(true);
	installFineShapes(video, Control);
	const control = Object.create(Control.prototype);
	Object.defineProperty(control, "services", { value: { video } });
	control.drawTargetReticle(6, GREEN, new Point(200, 100));
	const shapes = log.filter(([name]) => name === "shape").map(([, xy]) => box(xy));
	assert.equal(shapes.length, 4);
	assert.ok(!log.some(([name]) => name === "point" || name === "line"));
	const [right, left, below, above] = shapes;
	assert.ok(right[0] > 195 && right[2] > 215 && left[2] < 205 && left[0] < 185);
	assert.ok(below[1] > 96 && below[3] > 110 && above[3] < 104 && above[1] < 90);
});
