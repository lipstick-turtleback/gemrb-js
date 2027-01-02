// "Your finer pictures": everything the browser keeps, on shelves like the slots of the inventory (owner requests 2026-12-25 and
// 2026-12-26; packages/finer-pictures/docs/how-it-works.md § Seeing the kept pictures). Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@gemrb-js/engine";
import { asShown, isSuper } from "@gemrb-js/finer-pictures";
import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Head, Icon, Picture } from "./dialog-parts.jsx";
import { bundles, GROUPS, ofGame, search, totals } from "./picture-shelf.js";
import { count, megabytes } from "./prepare-dialog.js";

/** Tiles added at a time. */
const PAGE = 120;
/** One made while playing knows no name: its size tells it from the next. */
const nameOf = ({ label, cover }) => label || `${cover.w} × ${cover.h}`;
const kilobytes = (bytes) => `${Math.max(1, Math.round(bytes / 1000)).toLocaleString("en-US")} KB`;

/** Read when it comes into view. @returns the picture, null before that, or "gone" */
function useKept(shelf, entry, seen) {
	const [picture, setPicture] = useState(null);
	useEffect(() => {
		if (!seen) return;
		let here = true;
		shelf
			.read(entry)
			.then((read) => read && asShown({ ...read, icon: entry.kind === "icons", shadow: null }))
			.catch((error) => {
				mainLogger.warning("Pictures", "{} could not be read: {}", entry.key, error.message);
				return null;
			})
			.then((made) => here && setPicture(made ?? "gone"));
		return () => {
			here = false;
		};
	}, [shelf, entry, seen]);
	return picture;
}

/** A slot whose picture is read once it comes near the window. */
function Slot({ shelf, entry, label }) {
	const box = useRef(null);
	const [seen, setSeen] = useState(false);
	useEffect(() => {
		const watch = new IntersectionObserver(
			([{ isIntersecting }]) => {
				if (!isIntersecting) return;
				setSeen(true);
				watch.disconnect();
			},
			{ rootMargin: "200px" },
		);
		watch.observe(box.current);
		return () => watch.disconnect();
	}, []);
	const picture = useKept(shelf, entry, seen);
	return (
		<span class="slot" ref={box}>
			{picture === "gone" ? "Gone" : <Picture picture={picture} label={label} />}
		</span>
	);
}

function Tile({ shelf, bundle, chosen, look }) {
	const { entries, cover } = bundle;
	const name = nameOf(bundle);
	return (
		<button
			type="button"
			class="tile"
			aria-pressed={chosen}
			title={name}
			onClick={() => look(bundle)}
		>
			<Slot shelf={shelf} entry={cover} label="" />
			{entries.length > 1 && <span class="many">{entries.length}</span>}
			<span class="name">{name}</span>
		</button>
	);
}

/** One thing beside the shelf: large, with its facts and its other sizes. */
function Details({ shelf, bundle, close }) {
	const { entries, cover } = bundle;
	const name = nameOf(bundle);
	const [entry, choose] = useState(cover);
	const picture = useKept(shelf, entry, true);
	const facts = [
		entry.name ? ["File", entry.name] : ["Made", "While playing"],
		["Size", `${entry.w} × ${entry.h} pixels`],
		["Takes", kilobytes(entry.size)],
		["Quality", isSuper(entry) ? "Super" : "Fast"],
		["Last used", new Date(entry.used).toLocaleDateString("en-US", { dateStyle: "medium" })],
	].filter(Boolean);
	return (
		<aside class="details" aria-label={name}>
			<header>
				<h3>{name}</h3>
				<button
					type="button"
					class="icon-button"
					aria-label="Back to the shelf"
					title="Back to the shelf"
					onClick={close}
				>
					<Icon name="back" />
				</button>
			</header>
			<div class="parchment">
				{picture === "gone" ? (
					"This picture is gone."
				) : (
					<Picture picture={picture} label={name} zoom={2} />
				)}
			</div>
			{entries.length > 1 && (
				<div class="variants">
					{entries.map((one) => (
						<button
							type="button"
							class="tile"
							key={`${one.store} ${one.key}`}
							aria-pressed={one === entry}
							aria-label={`${one.w} × ${one.h} pixels`}
							title={`${one.w} × ${one.h}`}
							onClick={() => choose(one)}
						>
							<Slot shelf={shelf} entry={one} label="" />
						</button>
					))}
				</div>
			)}
			<dl>
				{facts.map(([what, value]) => (
					<div key={what}>
						<dt>{what}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
		</aside>
	);
}

function Foot({ shelf, entries, game, cleared }) {
	const [asking, ask] = useState(false);
	const clear = () =>
		shelf
			.clear(game?.id)
			.catch((error) => mainLogger.error("Pictures", "They stay: {}", error.message))
			.then(() => {
				ask(false);
				cleared();
			});
	if (!asking)
		return (
			<footer class="dialog-foot">
				<p>The game makes a picture when it first shows it, and keeps it here.</p>
				<button type="button" class="button" onClick={() => ask(true)}>
					{game ? `Delete those of ${game.title}…` : "Delete all…"}
				</button>
			</footer>
		);
	return (
		<footer class="dialog-foot" role="alert">
			<p>
				{game
					? `Delete the ${count(entries.length)} pictures of ${game.title}? Those that other games use too stay for them.`
					: `Delete all ${count(entries.length)} pictures, of all games? The games can make them again.`}
			</p>
			<button type="button" class="button" onClick={() => ask(false)}>
				Keep them
			</button>
			<button type="button" class="button danger" onClick={clear}>
				Delete
			</button>
		</footer>
	);
}

function Viewer({ shelf, games, game: first, close }) {
	const [id, setGame] = useState(first);
	const [kind, setKind] = useState("");
	const [query, setQuery] = useState("");
	const [pages, setPages] = useState(1);
	const [chosen, look] = useState(null);
	const [, redraw] = useState(0);
	const game = games.find((one) => one.id === id);
	const entries = useMemo(() => ofGame(shelf.entries, id), [shelf, shelf.entries.length, id]);
	const found = useMemo(
		() => bundles(search(entries, kind, query)),
		[entries, entries.length, kind, query],
	);
	const sums = useMemo(() => totals(entries), [entries, entries.length]);
	const bytes = entries.reduce((sum, { size }) => sum + size, 0);
	const sift = (change) => {
		change();
		setPages(1);
	};
	const groups = [{ id: "", title: "All" }, ...GROUPS.filter(({ id }) => sums.get(id).pictures)];
	return (
		<>
			<Head id="pictures-title" title="Your finer pictures" close={close}>
				{entries.length
					? `${count(entries.length)} ${entries.length === 1 ? "picture" : "pictures"}, ${megabytes(bytes)} in this browser${game ? `, of ${game.title}` : ""}`
					: "There are none yet. Prepare them on the title page, or play: each is made when it first shows."}
			</Head>
			{shelf.entries.length > 0 && (
				<>
					<div class="sieve">
						{games.length > 0 && (
							<select
								aria-label="Game"
								value={id}
								onChange={({ currentTarget }) => {
									look(null);
									sift(() => setGame(currentTarget.value));
									setKind("");
								}}
							>
								<option value="">All games</option>
								{games.map(({ id, title }) => (
									<option key={id} value={id}>
										{title}
									</option>
								))}
							</select>
						)}
						<input
							type="search"
							placeholder="Search by name or file"
							aria-label="Search by name or file"
							value={query}
							onInput={({ currentTarget }) => sift(() => setQuery(currentTarget.value))}
						/>
						<div class="tabs">
							{groups.map(({ id, title }) => (
								<button
									type="button"
									key={id}
									aria-pressed={kind === id}
									onClick={() => {
										look(null);
										sift(() => setKind(id));
									}}
								>
									{title} <small>{count(id ? sums.get(id).pictures : entries.length)}</small>
								</button>
							))}
						</div>
					</div>
					<div class="dialog-body shelf-and-details">
						<div class="shelf" key={`${id} ${kind} ${query}`}>
							{found.slice(0, pages * PAGE).map((bundle) => (
								<Tile
									key={bundle.id}
									shelf={shelf}
									bundle={bundle}
									chosen={chosen?.id === bundle.id}
									look={look}
								/>
							))}
							{!found.length && (
								<p>{entries.length ? "No picture has that name." : "None of this game yet."}</p>
							)}
							{found.length > pages * PAGE && (
								<button type="button" class="button more" onClick={() => setPages(pages + 1)}>
									Show more ({count(found.length - pages * PAGE)} left)
								</button>
							)}
						</div>
						{chosen && (
							<Details key={chosen.id} shelf={shelf} bundle={chosen} close={() => look(null)} />
						)}
					</div>
					<Foot
						shelf={shelf}
						entries={entries}
						game={game}
						cleared={() => {
							look(null);
							setGame("");
							sift(() => setKind(""));
							redraw((times) => times + 1); // the shelf is the same, with less on it
						}}
					/>
				</>
			)}
		</>
	);
}

/**
 * @param {HTMLDialogElement} dialog of index.html
 * @param {Awaited<ReturnType<typeof import("./picture-shelf.js").openShelf>>} shelf
 * @param {{games?: {id: string, title: string}[], game?: string, closed?: () => void}} [options] `game`: the one shown at first
 */
export function openPictureViewer(
	dialog,
	shelf,
	{ games = [], game = "", closed = () => {} } = {},
) {
	dialog.onclose = () => {
		render(null, dialog); // its pictures leave the memory
		closed();
	};
	dialog.onclick = ({ target }) => {
		if (target === dialog) dialog.close(); // beside it
	};
	// a game may run behind it, and listens to the keys of the whole page
	dialog.onkeydown = (event) => event.stopPropagation();
	render(<Viewer shelf={shelf} games={games} game={game} close={() => dialog.close()} />, dialog);
	dialog.showModal();
}
