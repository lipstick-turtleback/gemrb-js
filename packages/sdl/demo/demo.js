// A program as one writes it for SDL: open a window, take events, draw, play a sound.
// SPDX-License-Identifier: Zlib

import { createCanvasSDL, createSDLAudio, createSDLInput } from "@gemrb-js/sdl/web";

const [W, H, SIZE] = [640, 360, 40];
const canvas = document.querySelector("canvas");
const SDL = await createCanvasSDL(canvas);
const speakers = createSDLAudio({ SDL });
createSDLInput(SDL, canvas);
canvas.addEventListener("pointerdown", () => speakers.resume());
addEventListener("keydown", () => speakers.resume());

SDL.SDL_Init(SDL.SDL_INIT_VIDEO | SDL.SDL_INIT_AUDIO);
const window = SDL.SDL_CreateWindow("SDL in a page", 0, 0, W, H, 0);
const renderer = SDL.SDL_CreateRenderer(window, -1, 0);
canvas.focus();

/** A click of 30 ms that fades: 16 bits, two channels. */
SDL.Mix_OpenAudio(44100, SDL.MIX_DEFAULT_FORMAT, 2, 1024);
const wave = Int16Array.from({ length: 2 * 1323 }, (_, i) => {
	const t = (i >> 1) / 44100;
	return 12000 * Math.sin(2 * Math.PI * 440 * t) * (1 - t / 0.03);
});
const click = SDL.Mix_QuickLoad_RAW(new Uint8Array(wave.buffer), wave.byteLength);

const square = { x: 80, y: 60, dx: 3, dy: 2 };
const event = {};
const pushes = new Map([
	[SDL.SDLK_LEFT, () => square.dx--],
	[SDL.SDLK_RIGHT, () => square.dx++],
	[SDL.SDLK_UP, () => square.dy--],
	[SDL.SDLK_DOWN, () => square.dy++],
]);

function takeEvents() {
	// bound: the queue of SDL holds a limited number, and nothing here adds to it
	while (SDL.SDL_PollEvent(event)) {
		if (event.type === SDL.SDL_KEYDOWN) pushes.get(event.key.keysym.sym)?.();
		if (event.type === SDL.SDL_MOUSEBUTTONDOWN)
			Object.assign(square, { x: event.button.x - SIZE / 2, y: event.button.y - SIZE / 2 });
	}
}

function move() {
	for (const [at, by, end] of [
		["x", "dx", W - SIZE],
		["y", "dy", H - SIZE],
	]) {
		square[at] += square[by];
		if (square[at] >= 0 && square[at] <= end) continue;
		square[at] = Math.min(end, Math.max(0, square[at]));
		square[by] = -square[by];
		SDL.Mix_PlayChannel(-1, click, 0);
	}
}

function draw() {
	SDL.SDL_SetRenderDrawColor(renderer, 40, 60, 90, 255);
	SDL.SDL_RenderClear(renderer);
	SDL.SDL_SetRenderDrawColor(renderer, 230, 170, 60, 255);
	SDL.SDL_RenderFillRect(renderer, { x: square.x, y: square.y, w: SIZE, h: SIZE });
	SDL.SDL_SetRenderDrawColor(renderer, 255, 255, 255, 255);
	SDL.SDL_RenderDrawRect(renderer, { x: square.x, y: square.y, w: SIZE, h: SIZE });
	SDL.SDL_RenderPresent(renderer);
}

const error = SDL.SDL_GetError();
document.querySelector("output").textContent = error ? `SDL says: ${error}` : "";
const frame = () => {
	takeEvents();
	move();
	draw();
	requestAnimationFrame(frame);
};
frame();
