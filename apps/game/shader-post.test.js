// Host-side post-processing chain (apps/game/shader-post.js) against a fake WebGL
// context: the pin is that a later `setShader` reports ITS OWN compile failure, not the
// value captured when the chain was created (r2089 HOST-3).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { createShaderPost } from "./shader-post.js";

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
	const state = { failCompile: false, logs: [] };
	const gl = {
		TEXTURE_2D: 3553,
		TEXTURE_MIN_FILTER: 10241,
		TEXTURE_MAG_FILTER: 10240,
		TEXTURE_WRAP_S: 10242,
		TEXTURE_WRAP_T: 10243,
		NEAREST: 9728,
		CLAMP_TO_EDGE: 33071,
		RGBA: 6408,
		UNSIGNED_BYTE: 5121,
		FRAMEBUFFER: 36160,
		COLOR_ATTACHMENT0: 36064,
		ARRAY_BUFFER: 34962,
		STATIC_DRAW: 35044,
		FLOAT: 5126,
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
		getUniformLocation: (_p, name) => (name === "decal" ? 7 : null),
		useProgram: () => {},
		createBuffer: () => ({ id: nextId++ }),
		bindBuffer: () => {},
		bufferData: () => {},
		createTexture: () => ({ id: nextId++ }),
		bindTexture: () => {},
		texParameteri: () => {},
		createFramebuffer: () => ({ id: nextId++ }),
		viewport: () => {},
		clear: () => {},
		clearColor: () => {},
		enable: () => {},
		disable: () => {},
		isEnabled: () => false,
		blendFunc: () => {},
		vertexAttribPointer: () => {},
		enableVertexAttribArray: () => {},
		activeTexture: () => {},
		uniform1i: () => {},
		uniform1f: () => {},
		uniform2f: () => {},
		uniformMatrix4fv: () => {},
		drawArrays: () => {},
		texImage2D: () => {},
		pixelStorei: () => {},
	};
	return { gl, state };
}

/** The smallest DOM the factory needs: `document.createElement`, a rect, ResizeObserver. */
function withFakeDom(fn) {
	const saved = {
		document: globalThis.document,
		ResizeObserver: globalThis.ResizeObserver,
	};
	globalThis.document = {
		createElement: () => ({
			className: "",
			width: 0,
			height: 0,
			style: {},
			remove() {},
			parentElement: null,
			getContext: null,
		}),
	};
	globalThis.ResizeObserver = class {
		observe() {}
		disconnect() {}
	};
	try {
		return fn();
	} finally {
		globalThis.document = saved.document;
		globalThis.ResizeObserver = saved.ResizeObserver;
	}
}

function makeSource(gl) {
	return {
		width: 640,
		height: 480,
		parentElement: { appendChild() {} },
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 480 }),
		offsetParent: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
		// the overlay canvas the factory creates asks for its context here
		__gl: gl,
	};
}

test("HOST-3: setShader reports the new selection's failure, not the creation-time one", () => {
	const { gl, state } = fakeGL();
	const source = makeSource();
	const logged = [];
	const post = withFakeDom(() => {
		const originalCreate = globalThis.document.createElement;
		globalThis.document.createElement = () => {
			const el = originalCreate();
			el.getContext = () => gl;
			return el;
		};
		return createShaderPost({
			sourceCanvas: source,
			shaders: [{ name: "good", source: SAMPLE }],
			log: (msg) => logged.push(msg),
		});
	});
	assert.equal(post.error, null, "the first selection compiles");
	assert.deepEqual(post.names, ["good"]);

	// A later selection whose pass fails to compile must replace `error`
	// (`error` used to be a value bound once at creation, so it stayed null).
	state.failCompile = true;
	post.setShader([{ name: "bad", source: SAMPLE }]);
	assert.deepEqual(post.names, []);
	assert.match(post.error ?? "", /shader "bad" failed to compile/);
	assert.ok(
		logged.some((msg) => msg.includes("bad#vertex") && msg.includes("compile failed")),
		"rule 12: the GL info log still reaches the host console",
	);

	// …and a later good selection clears it again.
	state.failCompile = false;
	post.setShader([{ name: "good2", source: SAMPLE }]);
	assert.equal(post.error, null);
	post.dispose();
});
