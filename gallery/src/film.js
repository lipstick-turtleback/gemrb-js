// SPDX-License-Identifier: GPL-2.0-or-later
// Records the game's picture and sound.

import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { runStep } from "./steps.js";

/** Lets the recorder hear the game: whatever goes to the speakers also goes to `__grbSound`. */
export function listen() {
	const connect = AudioNode.prototype.connect;
	AudioNode.prototype.connect = function (to, ...rest) {
		if (to instanceof AudioDestinationNode) {
			window.__grbSound ??= to.context.createMediaStreamDestination();
			connect.call(this, window.__grbSound);
		}
		return connect.call(this, to, ...rest);
	};
}

/** Record the scene's picture and sound while its film steps run, and save them as an MP4. */
export async function film(page, scene, out) {
	await page.evaluate(() => {
		// The filter draws on a canvas of its own above the game's.
		const canvas =
			document.querySelector("canvas.screen-filter") ?? document.getElementById("view");
		const stream = canvas.captureStream(60);
		if (!window.__grbSound) throw new Error("the game has opened no sound output");
		stream.addTrack(window.__grbSound.stream.getAudioTracks()[0]);
		// Chrome can leave the compression to the graphics chip; plain Chromium has only its own.
		const mimeType = ["video/mp4;codecs=avc1.640033,opus", "video/webm;codecs=vp8,opus"].find(
			(type) => MediaRecorder.isTypeSupported(type),
		);
		const recorder = new MediaRecorder(stream, {
			mimeType,
			videoBitsPerSecond: 40_000_000,
			audioBitsPerSecond: 256_000,
		});
		const parts = [];
		recorder.ondataavailable = (event) => parts.push(event.data);
		window.__grbFilm = {
			recorder,
			parts,
			stopped: new Promise((done) => (recorder.onstop = done)),
		};
		recorder.start(1000);
	});
	const end = Date.now() + scene.film.seconds * 1000;
	for (const step of scene.film.steps) await runStep(page, step);
	await page.waitForTimeout(Math.max(0, end - Date.now()));
	const saved = page.waitForEvent("download");
	await page.evaluate(async () => {
		const { recorder, parts, stopped } = window.__grbFilm;
		recorder.stop();
		await stopped;
		const link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob(parts));
		link.download = "film.webm";
		link.click();
	});
	const raw = join(out, `${scene.id}.webm`);
	await (await saved).saveAs(raw);
	const count =
		"-v error -select_streams v -count_packets -show_entries stream=nb_read_packets -of csv=p=0";
	const frames = parseInt(execFileSync("ffprobe", [...count.split(" "), raw]).toString(), 10);
	console.log(
		`gallery: ${scene.id} drew ${Math.round(frames / scene.film.seconds)} frames a second`,
	);
	const video =
		"-vf scale=1920:1080:flags=lanczos,fps=60 -c:v libx264 -crf 17 -preset slow -pix_fmt yuv420p";
	const sound = "-c:a aac -b:a 224k -movflags +faststart";
	execFileSync("ffmpeg", [
		...["-v", "error", "-y", "-i", raw],
		...video.split(" "),
		...sound.split(" "),
		join(out, `${scene.id}.mp4`),
	]);
	rmSync(raw);
}
