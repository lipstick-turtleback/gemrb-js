#!/usr/bin/env node
// Engine purity guard (AGENTS.md rule 14, owner directive 2026-11-24): the ported engine
// is universal JS that knows nothing about any particular host. It may be driven by a
// browser today and a native Vulkan host tomorrow, so `packages/engine/src/**` must not
// reference DOM/browser globals or idioms — not in code, and not even in comments (write
// "the host"). The replaceable boundaries are the platform contracts only: video/drawing,
// audio, mouse + keyboard events, filesystem, time (docs/engine/platform-interface.md).
//
// Two severities:
//   error — a real dependency: a DOM global, method or attribute name used in code.
//   warn  — host vocabulary in prose (comments/JSDoc), which misleads the next reader
//           into thinking the engine is allowed to care about that host.
// SPDX-License-Identifier: GPL-2.0-or-later

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const ENGINE = join(ROOT, "packages", "engine", "src");

/** Names that may never appear in engine code. */
const FORBIDDEN = [
	["document.", "DOM document"],
	["navigator", "DOM navigator"],
	["localStorage", "Web storage"],
	["sessionStorage", "Web storage"],
	["indexedDB", "Web storage"],
	["addEventListener(", "DOM event registration"],
	["removeEventListener(", "DOM event registration"],
	["elementFromPoint", "DOM hit-testing"],
	["getElementById", "DOM lookup"],
	["querySelector", "DOM lookup"],
	["innerHTML", "DOM markup"],
	["outerHTML", "DOM markup"],
	["classList", "DOM class list"],
	["setAttribute(", "DOM attribute"],
	["getAttribute(", "DOM attribute"],
	["removeAttribute(", "DOM attribute"],
	["aria-", "accessibility attribute (host concern)"],
	["requestAnimationFrame", "browser frame clock"],
	["requestIdleCallback", "browser frame clock"],
	["userAgent", "browser identification"],
	["FileReader", "browser file API"],
	["URL.createObjectURL", "browser file API"],
	// Host runtime globals that are NOT part of the closed platform contract
	// (docs/engine/platform-interface.md): time and process control arrive through the
	// injected seams, never from a global. r1683 W10-SVC-11 — MoviePlayer read
	// `performance.now()` and the gate that exists to catch exactly that had no entry.
	["performance.", "host performance clock"],
	["process.", "host process API"],
];

/** `window` is a legitimate engine identifier (the GUI scripts name their window
 * object exactly like the upstream Python does), so only the browser global's own
 * members count as a dependency. */
const WINDOW_MEMBERS = [
	"document",
	"navigator",
	"localStorage",
	"sessionStorage",
	"indexedDB",
	"addEventListener",
	"removeEventListener",
	"innerWidth",
	"innerHeight",
	"devicePixelRatio",
	"getComputedStyle",
	"requestAnimationFrame",
	"matchMedia",
	"location",
	"history",
	"screen",
	"Blob",
	"Image",
];

/** Host vocabulary that must not appear in prose either (rule 14). */
const PROSE = [
	[/\bDOM\b/g, "the DOM"],
	[/\bbrowser\b/gi, "a browser"],
	[/\bWebGL\b/g, "WebGL"],
	[/\bWebAudio\b/gi, "WebAudio"],
	[/\bImageData\b/g, "ImageData"],
	[/\bCanvas2D\b/g, "Canvas2D"],
	[/\bElectron\b/g, "Electron"],
	[/\bIndexedDB\b/g, "Web storage"],
	[/\bOPFS\b/g, "Web filesystem"],
	[/\baria\b/gi, "accessibility"],
	[/\bHTML\b/g, "HTML"],
	[/\bCSS\b/g, "CSS"],
];

/** Prose that may stand: the platform contract's own wording, not a dependency. */
const PROSE_ALLOW = [
	// "canvas drawing" is rule 4's name for the video platform seam, not a DOM reference.
	/canvas drawing/i,
];

/** Walk a tree and return its .js files. */
function walk(dir) {
	const out = [];
	for (const entry of readdirSync(dir)) {
		const p = join(dir, entry);
		const st = statSync(p);
		if (st.isDirectory()) out.push(...walk(p));
		else if (entry.endsWith(".js")) out.push(p);
	}
	return out;
}

/**
 * Scan one tree of engine files (r1683 W10-SVC-11 made this importable so the gate's own
 * coverage is pinned: a FORBIDDEN list that misses a host global is a silent hole).
 * @param {string} engineDir
 * @param {string} rootDir the path `file` is reported relative to
 * @returns {{problems: Array<{file:string,line:number,severity:string,text:string,why:string}>, files: number}}
 */
export function scanEngine(engineDir, rootDir) {
	const files = walk(engineDir);
	const problems = [];
	for (const file of files) {
		const rel = relative(rootDir, file);
		const lines = readFileSync(file, "utf8").split("\n");
		lines.forEach((line, i) => {
			const trimmed = line.trim();
			const isComment =
				trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*");
			for (const [needle, why] of FORBIDDEN) {
				if (isComment) continue;
				if (!line.includes(needle)) continue;
				problems.push({ file: rel, line: i + 1, severity: "error", text: trimmed, why });
			}
			if (!isComment) {
				for (const member of WINDOW_MEMBERS) {
					const re = new RegExp(`(^|[^.\\w$])window\\.${member}\\b`);
					if (!re.test(line)) continue;
					problems.push({
						file: rel,
						line: i + 1,
						severity: "error",
						text: trimmed,
						why: `window.${member} (browser global)`,
					});
				}
			}
			for (const [re, why] of PROSE) {
				if (!re.test(line)) continue;
				if (PROSE_ALLOW.some((allow) => allow.test(line))) continue;
				problems.push({ file: rel, line: i + 1, severity: "warn", text: line.trim(), why });
			}
		});
	}
	return { problems, files: files.length };
}

if (import.meta.main) {
	const { problems, files } = scanEngine(ENGINE, ROOT);
	for (const p of problems) {
		console.log(
			`${p.severity === "error" ? "ERROR" : "warn "} ${p.file}:${p.line}  [${p.why}]  ${p.text.slice(0, 140)}`,
		);
	}
	const errors = problems.filter((p) => p.severity === "error").length;
	const warns = problems.length - errors;
	console.log(
		`\nengine purity: ${errors} error(s), ${warns} host-vocabulary warning(s) in ${files} engine files`,
	);
	process.exit(errors > 0 ? 1 : 0);
}
