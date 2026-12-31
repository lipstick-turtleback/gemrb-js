// The filter chain against a fake WebGL2 context and a fake layout: failures that are told, an overlay that
// follows its source when it moves, the size it draws at, each step's size and reading, its own tick, settings.
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import test from "node:test";
import { createFilterChain, loadFilter, outputSize } from "@gemrb-js/screen-filters";

const SAMPLE = `#version 130
#if defined(VERTEX)
IN vec4 VertexCoord;
uniform mat4 MVPMatrix;
void main() { gl_Position = MVPMatrix * VertexCoord; }
#elif defined(FRAGMENT)
uniform sampler2D decal;
IN vec2 texCoord;
void main() { FragColor = texture2D(decal, texCoord); }
#endif
`;

/** Every GL entry point `compilePass`/`buildPasses` touches, with a failing-compile switch. */
function fakeGL() {
	let nextId = 1;
	const state = { failCompile: false, logs: [], calls: [], samplers: ["decal"], missing: [] };
	const rec =
		(name) =>
		(...args) =>
			state.calls.push([name, ...args]);
	const gl = {
		TEXTURE_2D: 3553,
		TEXTURE_MIN_FILTER: 10241,
		TEXTURE_MAG_FILTER: 10240,
		TEXTURE_WRAP_S: 10242,
		TEXTURE_WRAP_T: 10243,
		NEAREST: 9728,
		LINEAR: 9729,
		UNPACK_FLIP_Y_WEBGL: 37440,
		CLAMP_TO_EDGE: 33071,
		RGBA: 6408,
		UNSIGNED_BYTE: 5121,
		FRAMEBUFFER: 36160,
		COLOR_ATTACHMENT0: 36064,
		ARRAY_BUFFER: 34962,
		STATIC_DRAW: 35044,
		FLOAT: 5126,
		RGBA16F: 34842,
		HALF_FLOAT: 5131,
		getExtension: (name) => (state.missing.includes(name) ? null : {}),
		TEXTURE0: 33984,
		TRIANGLE_STRIP: 5,
		VERTEX_SHADER: 35633,
		FRAGMENT_SHADER: 35632,
		COMPILE_STATUS: 35713,
		LINK_STATUS: 35714,
		createShader: () => ({ id: nextId++ }),
		shaderSource: () => {},
		compileShader: () => {},
		getShaderParameter: () => !state.failCompile,
		getShaderInfoLog: () => "synthetic compile failure",
		deleteShader: () => {},
		createProgram: () => ({ id: nextId++ }),
		attachShader: () => {},
		linkProgram: () => {},
		getProgramParameter: () => true,
		getProgramInfoLog: () => "",
		deleteProgram: () => {},
		getAttribLocation: (_p, name) => (name === "VertexCoord" ? 0 : -1),
		getUniformLocation: (_p, name) => (state.samplers.includes(name) ? { name } : null),
		useProgram: () => {},
		createBuffer: () => ({ id: nextId++ }),
		bindBuffer: () => {},
		bufferData: () => {},
		createTexture: () => ({ id: nextId++ }),
		bindTexture: () => {},
		texParameteri: rec("texParameteri"),
		createFramebuffer: () => ({ id: nextId++ }),
		viewport: rec("viewport"),
		clear: () => {},
		clearColor: () => {},
		enable: () => {},
		disable: () => {},
		isEnabled: () => false,
		blendFunc: () => {},
		vertexAttribPointer: () => {},
		enableVertexAttribArray: () => {},
		activeTexture: () => {},
		uniform1i: rec("uniform1i"),
		uniform1f: rec("uniform1f"),
		uniform2f: () => {},
		uniformMatrix4fv: () => {},
		drawArrays: rec("drawArrays"),
		texImage2D: rec("texImage2D"),
		texSubImage2D: rec("texSubImage2D"),
		framebufferTexture2D: () => {},
		bindFramebuffer: rec("bindFramebuffer"),
		pixelStorei: () => {},
	};
	return { gl, state };
}

/** A fake layout: the stage, the game canvas inside it, ResizeObserver with a manual trigger. */
function fakeLayout(gl) {
	const observers = [];
	const stage = {
		rect: { left: 0, top: 50, width: 1200, height: 800 },
		clientLeft: 0,
		clientTop: 0,
		getBoundingClientRect() {
			return { ...this.rect };
		},
		appendChild(el) {
			el.offsetParent = stage;
		},
	};
	const source = {
		width: 1024,
		height: 768,
		rect: { left: 100, top: 50, width: 1024, height: 768 },
		parentElement: stage,
		getBoundingClientRect() {
			return { ...this.rect };
		},
	};
	const saved = { document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
	globalThis.document = {
		createElement: () => ({
			className: "",
			width: 0,
			height: 0,
			style: {},
			offsetParent: null,
			remove() {},
			getContext: (kind) => (kind === "webgl2" ? gl : null),
		}),
	};
	globalThis.ResizeObserver = class {
		constructor(cb) {
			this.cb = cb;
			this.targets = [];
			observers.push(this);
		}
		observe(target, opts) {
			this.targets.push({ target, opts });
		}
		disconnect() {
			this.targets = [];
		}
	};
	/** Fire every observer as the browser would after a layout change. */
	const fire = (entries = []) => {
		for (const o of observers) o.cb(entries);
	};
	const restore = () => {
		globalThis.document = saved.document;
		globalThis.ResizeObserver = saved.ResizeObserver;
	};
	return { stage, source, observers, fire, restore };
}

/** Build a chain with a manual frame scheduler. */
function makeChain(passes, { gamePixels, ...extra } = {}) {
	const { gl, state } = fakeGL();
	const layout = fakeLayout(gl);
	const frames = [];
	const logged = [];
	try {
		const post = createFilterChain({
			source: layout.source,
			filter: { passes, gamePixels },
			log: (msg) => logged.push(msg),
			requestFrame: (cb) => frames.push(cb),
			cancelFrame: () => {},
			...extra,
		});
		const runFrame = () => {
			const pending = frames.splice(0);
			for (const cb of pending) cb();
		};
		return { post, gl, state, layout, frames, runFrame, logged };
	} finally {
		layout.restore();
	}
}

/** The size of every pass drawn since the last look. */
const sizes = (state) =>
	state.calls.splice(0).flatMap(([n, , , w, h]) => (n === "viewport" ? [[w, h]] : []));
const draws = (state) => state.calls.filter(([n]) => n === "drawArrays").length;

test("setFilter reports the new selection's failure, not the creation-time one", () => {
	const { post, state, logged } = makeChain([{ name: "good", source: SAMPLE }]);
	assert.equal(post.error, null, "the first selection compiles");
	assert.deepEqual(post.names, ["good"]);

	// A later selection whose pass fails to compile must replace `error`
	// (`error` used to be a value bound once at creation, so it stayed null).
	state.failCompile = true;
	post.setFilter({ passes: [{ name: "bad", source: SAMPLE }] });
	assert.deepEqual(post.names, []);
	assert.match(post.error ?? "", /shader "bad" failed to compile/);
	assert.ok(
		logged.some((msg) => msg.includes("bad#vertex") && msg.includes("compile failed")),
		"the reason of the graphics driver is told as well",
	);
	// An empty chain hides the overlay instead of covering the picture with a black canvas.
	assert.equal(post.canvas.style.display, "none");

	// …and a later good selection clears it again.
	state.failCompile = false;
	post.setFilter({ passes: [{ name: "good2", source: SAMPLE }] });
	assert.equal(post.error, null);
	assert.equal(post.canvas.style.display, "");
	post.dispose();
});

test("the overlay follows a canvas that MOVES without resizing (letterbox drift)", () => {
	const { post, layout } = makeChain([{ name: "good", source: SAMPLE }]);
	assert.equal(post.canvas.style.left, "100px");
	assert.equal(post.canvas.style.top, "0px");
	const watched = layout.observers.flatMap((o) => o.targets.map((t) => t.target));
	assert.ok(watched.includes(layout.stage), "the stage is observed, not only the canvas");
	// The stage widens; the height still limits the scale, so flex centring shifts the
	// canvas right while its size stays the same. Only the stage's observation fires.
	layout.stage.rect.width = 1600;
	layout.source.rect.left = 288;
	layout.fire([{ target: layout.stage }]);
	assert.equal(post.canvas.style.left, "288px");
	assert.equal(post.canvas.style.width, "1024px");
	post.dispose();
});

test("outputSize renders at the displayed device-pixel size, never below the frame", () => {
	assert.deepEqual(outputSize({ w: 1024, h: 768 }, { w: 2560, h: 1920 }), { w: 2560, h: 1920 });
	// A display smaller than the frame keeps the frame size (no sub-1× pass).
	assert.deepEqual(outputSize({ w: 1024, h: 768 }, { w: 928, h: 696 }), { w: 1024, h: 768 });
	// Before the first observation there is no display size: the frame size.
	assert.deepEqual(outputSize({ w: 1024, h: 768 }, null), { w: 1024, h: 768 });
	assert.deepEqual(outputSize({ w: 0, h: 0 }, { w: 0, h: 0 }), { w: 1, h: 1 });
});

test("the last pass draws at the observed device-pixel box, not a fixed 3× frame", () => {
	const { post, layout, state } = makeChain([{ name: "good", source: SAMPLE }]);
	layout.fire([
		{
			target: layout.source,
			devicePixelContentBoxSize: [{ inlineSize: 2048, blockSize: 1536 }],
		},
	]);
	post.render();
	assert.equal(post.canvas.width, 2048);
	assert.equal(post.canvas.height, 1536);
	assert.deepEqual(state.calls.filter(([n]) => n === "viewport").at(-1), [
		"viewport",
		0,
		0,
		2048,
		1536,
	]);
	post.dispose();
});

test("per-pass filter and scale follow the libretro preset (filter_linearN, scale_typeN)", () => {
	const { post, layout, state, gl } = makeChain([
		{ name: "sharpen", source: SAMPLE, filter: "nearest", scale: "source" },
		{ name: "upscale", source: SAMPLE, filter: "linear" },
	]);
	layout.fire([
		{ target: layout.source, devicePixelContentBoxSize: [{ inlineSize: 2048, blockSize: 1536 }] },
	]);
	state.calls.length = 0;
	post.render();
	const viewports = state.calls.filter(([n]) => n === "viewport").map((c) => c.slice(3));
	// pass 0 at source scale (the frame), pass 1 at the display.
	assert.deepEqual(viewports, [
		[1024, 768],
		[2048, 1536],
	]);
	const mag = state.calls
		.filter(([n, , pname]) => n === "texParameteri" && pname === gl.TEXTURE_MAG_FILTER)
		.map((c) => c[3]);
	// The old chain forced NEAREST everywhere, so sharp-bilinear/FSR lost their bilinear taps.
	assert.deepEqual(mag, [gl.NEAREST, gl.LINEAR]);
	post.dispose();
});

test("a per-axis source scale sizes each pass from its input (NNEDI3-style 1×2 then 2×1)", () => {
	const { post, layout, state } = makeChain([
		{ name: "double-y", source: SAMPLE, scale: { x: 1, y: 2 } },
		{ name: "double-x", source: SAMPLE, scale: { x: 2, y: 1 } },
		{ name: "fix", source: SAMPLE, scale: "source" },
		{ name: "out", source: SAMPLE },
	]);
	layout.fire([
		{ target: layout.source, devicePixelContentBoxSize: [{ inlineSize: 3000, blockSize: 2250 }] },
	]);
	state.calls.length = 0;
	post.render();
	const viewports = state.calls.filter(([n]) => n === "viewport").map((c) => c.slice(3));
	assert.deepEqual(viewports, [
		[1024, 1536],
		[2048, 1536],
		[2048, 1536],
		[3000, 2250],
	]);
	post.dispose();
});

test("a float pass gets a texture for numbers below zero, or the chain is refused", () => {
	const network = [
		{ name: "conv", source: SAMPLE, scale: "source", float: true },
		{ name: "out", source: SAMPLE },
	];
	const { post, state } = makeChain(network);
	post.render();
	const kinds = () => state.calls.filter(([n]) => n === "texImage2D").map((c) => c[3]);
	assert.equal(kinds().filter((k) => k === 34842).length, 1);
	assert.equal(post.error, null);
	state.missing.push("EXT_color_buffer_float");
	post.setFilter({ passes: network });
	assert.match(post.error, /"conv" needs float render targets/);
	assert.equal(post.canvas.style.display, "none", "the plain picture shows");
	post.dispose();
});

test("the chain draws on its own tick, and skips a frame a host loop already rendered", () => {
	const { post, state, runFrame } = makeChain([{ name: "good", source: SAMPLE }]);
	state.calls.length = 0;
	runFrame(); // a loop that never calls render() (start menu, chargen) is still covered
	assert.equal(draws(state), 1);
	post.render(); // the world loop renders right after presenting…
	runFrame(); // …so the tick does not draw the same frame again
	assert.equal(draws(state), 2);
	runFrame();
	assert.equal(draws(state), 3, "without an explicit render the tick draws again");
	post.setEnabled(false);
	runFrame();
	assert.equal(draws(state), 3, "a disabled chain stops ticking");
	post.dispose();
});

test("setFilter starts parameter values over from the new overrides", () => {
	const PARAM_SAMPLE = SAMPLE.replace(
		"#version 130\n",
		'#version 130\n#pragma parameter MASK_STRENGTH "Mask" 0.3 0.0 1.0 0.05\n',
	);
	const { post, state } = makeChain([{ name: "a", source: PARAM_SAMPLE }], {
		params: { MASK_STRENGTH: 0.9 },
	});
	state.samplers.push("MASK_STRENGTH");
	post.setFilter({ passes: [{ name: "a", source: PARAM_SAMPLE }] }, { MASK_STRENGTH: 0.9 });
	state.calls.length = 0;
	post.render();
	assert.deepEqual(state.calls.find(([n]) => n === "uniform1f")?.slice(2), [0.9]);
	// A new shader with the same parameter name gets its own default, not the old 0.9.
	post.setFilter({ passes: [{ name: "b", source: PARAM_SAMPLE }] });
	state.calls.length = 0;
	post.render();
	assert.deepEqual(state.calls.find(([n]) => n === "uniform1f")?.slice(2), [0.3]);
	post.dispose();
});

test("Hyllian-style s_p samplers are bound like decal/Texture", () => {
	const { post, state, logged } = makeChain([]);
	state.samplers = ["s_p"];
	post.setFilter({ passes: [{ name: "sp", source: SAMPLE.replace("decal", "s_p") }] });
	state.calls.length = 0;
	post.render();
	assert.ok(!logged.some((m) => m.includes("has no")), "no missing-sampler warning");
	assert.deepEqual(state.calls.find(([n]) => n === "uniform1i")?.slice(2), [0]);
	post.dispose();
});

test("a filter for pixel art gets the game's own pixels, and letters go back over it", () => {
	let density = 2;
	const chain = [
		{ name: "double", source: SAMPLE, scale: { x: 2, y: 2 } },
		{ name: "out", source: SAMPLE },
	];
	const { post, layout, state } = makeChain(chain, {
		gamePixels: "detail",
		density: () => density,
	});
	layout.fire([
		{ target: layout.source, devicePixelContentBoxSize: [{ inlineSize: 2048, blockSize: 1536 }] },
	]);
	const [game, dense, out] = [
		[512, 384],
		[1024, 768],
		[2048, 1536],
	];
	const passes = () => {
		state.calls.length = 0;
		post.render();
		return sizes(state);
	};
	assert.deepEqual(passes(), [game, game, dense, out], "gather, where detail is, the two passes");
	post.setFilter({ passes: chain, gamePixels: "only" });
	assert.deepEqual(passes(), [game, dense, out], "a tube screen covers the letters too");
	post.setFilter({ passes: chain });
	assert.deepEqual(passes(), [out, out], "a filter that takes any picture");
	post.setFilter({ passes: chain, gamePixels: "detail" });
	density = 1;
	assert.deepEqual(passes(), [out, out], "nothing to gather");
	post.dispose();
});

test("one axis at the display's size, the other by the input's (CRT-Lottes)", () => {
	const { post, layout, state } = makeChain([
		{ name: "across", source: SAMPLE, scale: { x: "viewport", y: 2 } },
		{ name: "down", source: SAMPLE },
	]);
	layout.fire([
		{ target: layout.source, devicePixelContentBoxSize: [{ inlineSize: 3000, blockSize: 2250 }] },
	]);
	state.calls.length = 0;
	post.render();
	assert.deepEqual(sizes(state), [
		[3000, 1536],
		[3000, 2250],
	]);
	post.dispose();
});

test("a picture that is already shown is not filtered again", () => {
	let pictures = 1;
	const { post, state, layout, runFrame } = makeChain([{ name: "good", source: SAMPLE }], {
		presented: () => pictures,
	});
	const drawn = (work = () => {}) => {
		work();
		state.calls.length = 0;
		runFrame();
		return draws(state);
	};
	assert.equal(drawn(), 1);
	assert.equal(drawn(), 0, "the same picture");
	assert.equal(
		drawn(() => pictures++),
		1,
		"a new one",
	);
	assert.equal(
		drawn(() => post.setParam("a", 1)),
		1,
		"another setting",
	);
	assert.equal(
		drawn(() => post.setFilter({ passes: [{ name: "b", source: SAMPLE }] })),
		1,
		"another filter",
	);
	const devicePixelContentBoxSize = [{ inlineSize: 2048, blockSize: 1536 }];
	assert.equal(
		drawn(() => layout.fire([{ target: layout.source, devicePixelContentBoxSize }])),
		1,
		"another size",
	);
	assert.equal(drawn(), 0);
	post.setEnabled(false);
	assert.equal(
		drawn(() => post.setEnabled(true)),
		1,
		"shown again",
	);
	post.dispose();
});

test("the settings of a filter are its own, those of the caller come first", () => {
	const source = SAMPLE.replace(
		"#version 130\n",
		'#version 130\n#pragma parameter GLOW "Glow" 0.3 0.0 1.0 0.1\n',
	);
	const { post, state } = makeChain([]);
	state.samplers.push("GLOW");
	const used = (params, overrides) => {
		post.setFilter({ passes: [{ name: "a", source }], params }, overrides);
		state.calls.length = 0;
		post.render();
		return state.calls.find(([n]) => n === "uniform1f")[2];
	};
	assert.equal(used(), 0.3);
	assert.equal(used({ GLOW: 0.5 }), 0.5);
	assert.equal(used({ GLOW: 0.5 }, { GLOW: 0.7 }), 0.7);
	assert.deepEqual(
		post.params.map(({ name, max }) => [name, max]),
		[["GLOW", 1]],
	);
	post.dispose();
});

test("an image or a video is filtered at its own size, and not before it is there", () => {
	const { post, state, layout } = makeChain([
		{ name: "same", source: SAMPLE, scale: "source" },
		{ name: "out", source: SAMPLE },
	]);
	const drawn = (size) => {
		Object.assign(layout.source, size);
		state.calls.length = 0;
		post.render();
		return sizes(state)[0];
	};
	assert.equal(drawn({ naturalWidth: 0, naturalHeight: 0 }), undefined);
	assert.deepEqual(drawn({ naturalWidth: 320, naturalHeight: 200 }), [320, 200]);
	assert.deepEqual(drawn({ videoWidth: 640, videoHeight: 360 }), [640, 360]);
	post.dispose();
});

test("without WebGL2 the picture stays plain, and the reason is told", () => {
	const layout = fakeLayout(null);
	const told = [];
	try {
		const post = createFilterChain({ source: layout.source, log: (line) => told.push(line) });
		post.setFilter({ passes: [] });
		post.render();
		assert.equal(post.canvas, null);
		assert.deepEqual(told, [post.error]);
	} finally {
		layout.restore();
	}
});

test("Retina letters over game pixels use the display size down to the logical frame", () => {
	const passes = [{ name: "out", source: SAMPLE }];
	const { post, layout, state } = makeChain(passes, { gamePixels: "detail", density: () => 2 });
	const game = [1366, 768];
	const dense = [2732, 1536];
	[layout.source.width, layout.source.height] = dense;
	const render = ([inlineSize, blockSize]) => {
		layout.fire([
			{ target: layout.source, devicePixelContentBoxSize: [{ inlineSize, blockSize }] },
		]);
		state.calls.length = 0;
		post.render();
		return sizes(state);
	};
	for (const screen of [
		[1920, 1080],
		[2560, 1440],
		[3840, 2160],
	])
		assert.deepEqual(render(screen), [game, game, screen]);
	assert.deepEqual(render([960, 540]), [game, game, game]);
	post.setFilter({ passes, gamePixels: "only" });
	assert.deepEqual(render([1920, 1080]), [game, [1920, 1080]]);
	post.setFilter({ passes });
	assert.deepEqual(render([1920, 1080]), [dense]);
	post.dispose();
});

test("Cathode spreads light on game pixels and draws the slots at display resolution", async () => {
	const filter = await loadFilter("crt-cathode");
	const { post, layout, state } = makeChain([], { density: () => 2 });
	post.setFilter(filter);
	layout.fire([
		{ target: layout.source, devicePixelContentBoxSize: [{ inlineSize: 1536, blockSize: 1152 }] },
	]);
	state.calls.length = 0;
	post.render();
	assert.deepEqual(sizes(state), [
		[512, 384], // gather the dense source
		[512, 384], // glass
		[1536, 1152], // mask over the whole picture
	]);
	assert.deepEqual(
		filter.passes.map((pass) => pass.filter),
		["linear", "linear"],
	);
	assert.match(filter.passes[1].source, /texture\(First,/);
	post.dispose();
});
