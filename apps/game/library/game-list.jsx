// SPDX-License-Identifier: GPL-2.0-or-later
// The games of this player on the welcome screen, and the others in the Game menu. Host chrome only (rule 5).
import { render } from "preact";
import { useState } from "preact/hooks";
import { Icon } from "../pictures/dialog-parts.jsx";
import { count } from "../pictures/prepare-dialog.js";
import { pictureOf, titleOf } from "./library.js";

const gigabytes = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;
const DAY = 86_400_000;

/** "today", "yesterday", "5 days ago", and after a month the date. */
export function when(time, now = Date.now()) {
	const midnight = new Date(now).setHours(0, 0, 0, 0);
	const days = Math.ceil((midnight - time) / DAY);
	if (days <= 0) return "today";
	if (days === 1) return "yesterday";
	if (days <= 30) return `${days} days ago`;
	return `on ${new Date(time).toLocaleDateString("en-US", { dateStyle: "medium" })}`;
}
const many = (n, one, more) => `${count(n)} ${n === 1 ? one : more}`;

/** The line under the name. */
export function about(game, now) {
	const parts = [];
	if (game.id && game.played > 1) parts.push(`Played ${when(game.played, now)}`);
	if (game.saves) parts.push(many(game.saves, "save", "saves"));
	if (game.way === "copy") parts.push("in this browser");
	return parts.join(" · ") || game.label;
}

/** What can be done with one game besides playing it, under its row. */
function More({ game, act }) {
	const [asking, ask] = useState("");
	const title = titleOf(game);
	const questions = {
		forget: [
			`Take ${title} off this list? Its saves and pictures stay, for when you add it again.`,
			"Take it off",
		],
		deleteCopy: [
			`Delete the browser copy of ${title}? It frees ${gigabytes(game.copyBytes ?? 0)}. Its saves stay.`,
			"Delete the copy",
		],
	};
	if (asking) {
		const [question, yes] = questions[asking];
		return (
			<div class="game-more" role="alert">
				<p>{question}</p>
				<button type="button" class="button" onClick={() => ask("")}>
					Cancel
				</button>
				<button type="button" class="button danger" onClick={() => act[asking](game)}>
					{yes}
				</button>
			</div>
		);
	}
	const other = game.way === "copy" ? "folder" : "copy";
	return (
		<div class="game-more">
			{game.saves > 0 && (
				<button type="button" class="button" onClick={() => act.saves(game)}>
					Saves <small>{count(game.saves)}</small>
				</button>
			)}
			{game.pictures > 0 && (
				<button type="button" class="button" onClick={() => act.pictures(game)}>
					Finer pictures <small>{count(game.pictures)}</small>
				</button>
			)}
			<button type="button" class="button" onClick={() => act.prepare(game)}>
				Prepare finer pictures
			</button>
			{game[other] && (
				<button type="button" class="button" onClick={() => act.play({ ...game, way: other })}>
					{other === "copy" ? "Play the browser copy" : "Play from the folder"}
				</button>
			)}
			{game.copy && (
				<button type="button" class="button" onClick={() => ask("deleteCopy")}>
					Delete the browser copy…
				</button>
			)}
			{(game.folder || game.address) && (
				<button type="button" class="button" onClick={() => ask("forget")}>
					Take off the list…
				</button>
			)}
		</div>
	);
}

function Game({ game, act, first }) {
	const [open, setOpen] = useState(false);
	const title = titleOf(game);
	const picture = pictureOf(game);
	return (
		<li class="game" data-first={first}>
			<button type="button" class="game-play" onClick={() => act.play(game)}>
				<span class="game-picture">
					{picture ? <img src={picture} alt="" /> : <Icon name="folder" />}
				</span>
				<span class="game-name">
					<b>{title}</b>
					<small>{about(game)}</small>
				</span>
				<span class="game-go">
					<Icon name="play" />
					{first && "Continue"}
				</span>
			</button>
			<button
				type="button"
				class="icon-button"
				aria-expanded={open}
				aria-label={`More for ${title}`}
				title="Saves, pictures and more"
				onClick={() => setOpen(!open)}
			>
				<Icon name="down" />
			</button>
			{open && <More game={game} act={act} />}
		</li>
	);
}

/**
 * @param {HTMLElement} place
 * @param {(import("./library.js").KnownGame & {saves?: number, pictures?: number})[]} games the last one first
 * @param {Record<"play"|"prepare"|"saves"|"pictures"|"forget"|"deleteCopy", (game: object) => void>} act
 */
export function drawGames(place, games, act) {
	render(
		<ul class="games">
			{games.map((game, i) => (
				<Game key={game.id || `${game.way} ${game.label}`} game={game} act={act} first={i === 0} />
			))}
		</ul>,
		place,
	);
}

/** The other games, to change to from a running one. */
export function drawOtherGames(place, games, play) {
	render(
		games.map((game) => (
			<button type="button" key={game.id} onClick={() => play(game)}>
				<Icon name="play" />
				<span>
					{titleOf(game)}
					<small>Closes this game. Save first.</small>
				</span>
			</button>
		)),
		place,
	);
}
