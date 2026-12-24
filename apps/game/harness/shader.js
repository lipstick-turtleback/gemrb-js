// Shader harness: animated 2D canvas + the host post-processing chain, so any vendored
// libretro shader can be tried without game data. View/harness only — the engine is not
// involved.
// SPDX-License-Identifier: GPL-2.0-or-later

import { createShaderPost } from "../shader-post.js";
import { FIRST_SHADER, resolveShader, shaderRegistry } from "../shaders/index.js";

const canvas = document.getElementById("view");
const statusEl = document.getElementById("status");
const shaderEl = document.getElementById("shader");
const paramEl = document.getElementById("param");
const paramValueEl = document.getElementById("param-value");
const paramNumEl = document.getElementById("param-num");
const ctx = canvas.getContext("2d");

const errors = [];
const log = (msg) => {
	errors.push(msg);
	statusEl.textContent = `shader errors:\n${errors.join("\n")}`;
	console.error(`[shader-harness] ${msg}`);
};

let post = null;

async function applyShader(value) {
	errors.length = 0;
	// One chain at a time: each chain owns an overlay and its own frame tick.
	post?.dispose();
	post = null;
	if (!value || value === "off") {
		statusEl.textContent = "post-processing off (raw 2D canvas)";
		return;
	}
	try {
		const { passes, params } = await resolveShader(value);
		post = createShaderPost({ sourceCanvas: canvas, shaders: passes, paramOverrides: params, log });
		statusEl.textContent = post.error
			? `error: ${post.error}`
			: `post-processing: ${post.names.join(", ")} · params: ${post.params.map((p) => p.name).join(", ") || "none"}`;
		mountParams();
	} catch (error) {
		log(error.message);
	}
}

function mountParams() {
	paramEl.replaceChildren();
	for (const p of post?.params ?? []) {
		const opt = document.createElement("option");
		opt.value = p.name;
		opt.textContent = `${p.label} (${p.def})`;
		paramEl.appendChild(opt);
	}
	const sync = () => {
		const p = post?.params.find((q) => q.name === paramEl.value);
		if (!p) return;
		paramValueEl.min = String(p.min);
		paramValueEl.max = String(p.max);
		paramValueEl.step = String(p.step);
		paramValueEl.value = String(p.def);
		paramNumEl.textContent = paramValueEl.value;
		post?.setParam(p.name, Number(paramValueEl.value));
	};
	paramEl.onchange = sync;
	paramValueEl.oninput = () => {
		paramNumEl.textContent = paramValueEl.value;
		post?.setParam(paramEl.value, Number(paramValueEl.value));
	};
	sync();
}

for (const s of shaderRegistry) {
	const opt = document.createElement("option");
	opt.value = s.name;
	opt.textContent = s.label;
	opt.title = s.url;
	shaderEl.appendChild(opt);
}
shaderEl.onchange = () => applyShader(shaderEl.value);

const initial = new URLSearchParams(location.search).get("shader") ?? FIRST_SHADER;
shaderEl.value = initial;
applyShader(initial);

// Animated test pattern: gradient sky, moving sprite-ish tiles, text, scanline-ish grid.
function draw(now) {
	const w = canvas.width;
	const h = canvas.height;
	const g = ctx.createLinearGradient(0, 0, 0, h);
	g.addColorStop(0, "#20304f");
	g.addColorStop(1, "#4f2030");
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, w, h);
	ctx.strokeStyle = "rgba(255,255,255,0.08)";
	for (let y = 0; y < h; y += 16) {
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(w, y);
		ctx.stroke();
	}
	for (let i = 0; i < 12; i++) {
		const x = ((i * 97 + now / 20) % (w + 64)) - 32;
		const y = 80 + ((i * 53) % (h - 160));
		ctx.fillStyle = `hsl(${(i * 30 + now / 10) % 360} 70% 55%)`;
		ctx.fillRect(x, y, 48, 48);
		ctx.strokeStyle = "#000";
		ctx.strokeRect(x + 0.5, y + 0.5, 48, 48);
	}
	ctx.fillStyle = "#fff";
	ctx.font = "24px monospace";
	ctx.fillText(`shader harness ${(now / 1000).toFixed(1)}s`, 16, 32);
	ctx.font = "12px monospace";
	ctx.fillText("The quick brown fox jumps over the lazy dog 0123456789", 16, h - 16);
}

function frame(now) {
	draw(now);
	post?.render();
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
