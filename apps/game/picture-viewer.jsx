// "Your finer pictures": everything the browser keeps, with names and sizes (owner request 2026-12-25;
// packages/finer-pictures/docs/how-it-works.md § Kept between visits). Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@gemrb-js/engine";
import { asShown, isSuper } from "@gemrb-js/finer-pictures";
import { render } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { GROUPS, search, totals } from "./picture-shelf.js";
import { count, megabytes } from "./prepare-dialog.js";
import { Picture } from "./prepare-wizard.jsx";

/** Tiles added at a time. */
const PAGE = 120;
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

function Tile({ shelf, entry, look }) {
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
	const name = entry.title ?? entry.name ?? "Made while playing";
	return (
		<button type="button" class="tile" ref={box} onClick={() => look(entry)}>
			<span class="stage">
				{picture === "gone" ? "Gone" : <Picture picture={picture} label={name} />}
			</span>
			<span class="name">{name}</span>
			<small>
				{entry.w} × {entry.h}
			</small>
		</button>
	);
}

function Large({ shelf, entry, back }) {
	const picture = useKept(shelf, entry, true);
	const facts = [
		entry.name && ["File", entry.name],
		["Size", `${entry.w} × ${entry.h} pixels`],
		["Takes", kilobytes(entry.size)],
		["Quality", isSuper(entry) ? "Super" : "Fast"],
		["Last used", new Date(entry.used).toLocaleDateString("en-US", { dateStyle: "medium" })],
	].filter(Boolean);
	return (
		<>
			<h2 id="pictures-title">{entry.title ?? entry.name ?? "Made while playing"}</h2>
			<div class="large">
				{picture === "gone" ? (
					"This picture is gone."
				) : (
					<Picture picture={picture} label="Enlarged" />
				)}
			</div>
			<dl>
				{facts.map(([what, value]) => (
					<div key={what}>
						<dt>{what}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			<div class="choices">
				<button type="button" class="main" onClick={back}>
					Back to all pictures
				</button>
			</div>
		</>
	);
}

function Viewer({ shelf, close }) {
	const [kind, setKind] = useState("");
	const [query, setQuery] = useState("");
	const [pages, setPages] = useState(1);
	const [entry, look] = useState(null);
	const [asking, ask] = useState(false);
	const { entries } = shelf;
	const found = useMemo(() => search(entries, kind, query), [entries, entries.length, kind, query]);
	const sums = useMemo(() => totals(entries), [entries, entries.length]);
	const bytes = entries.reduce((sum, { size }) => sum + size, 0);
	const choose = (id) => {
		setKind(id);
		setPages(1);
	};
	const clear = () =>
		shelf
			.clear()
			.catch((error) => mainLogger.error("Pictures", "They stay: {}", error.message))
			.then(() => ask(false));
	if (entry) return <Large shelf={shelf} entry={entry} back={() => look(null)} />;
	const filters = [{ id: "", title: "All" }, ...GROUPS.filter(({ id }) => sums.get(id).pictures)];
	return (
		<>
			<h2 id="pictures-title">Your finer pictures</h2>
			<p>
				{entries.length
					? `${count(entries.length)} pictures, ${megabytes(bytes)} in this browser.`
					: "There are none yet. Prepare them on the title page, or play: each is made when it first shows."}
			</p>
			{entries.length > 0 && (
				<div class="sieve">
					<input
						type="search"
						placeholder="Search by name or file"
						aria-label="Search by name or file"
						value={query}
						onInput={(event) => {
							setQuery(event.currentTarget.value);
							setPages(1);
						}}
					/>
					{filters.map(({ id, title }) => (
						<button type="button" key={id} aria-pressed={kind === id} onClick={() => choose(id)}>
							{title}
							<small>{count(id ? sums.get(id).pictures : entries.length)}</small>
						</button>
					))}
				</div>
			)}
			<div class="shelf">
				{found.slice(0, pages * PAGE).map((one) => (
					<Tile key={`${one.store} ${one.key}`} shelf={shelf} entry={one} look={look} />
				))}
				{!found.length && entries.length > 0 && <p>No picture has that name.</p>}
				{found.length > pages * PAGE && (
					<button type="button" class="more" onClick={() => setPages(pages + 1)}>
						Show more ({count(found.length - pages * PAGE)} left)
					</button>
				)}
			</div>
			<div class="choices">
				{asking ? (
					<>
						<span>Delete all {count(entries.length)} pictures? The game can make them again.</span>
						<button type="button" onClick={() => ask(false)}>
							Keep them
						</button>
						<button type="button" class="danger" onClick={clear}>
							Delete
						</button>
					</>
				) : (
					<>
						{entries.length > 0 && (
							<button type="button" class="quiet-choice" onClick={() => ask(true)}>
								Delete all…
							</button>
						)}
						<button type="button" class="main" onClick={close}>
							Close
						</button>
					</>
				)}
			</div>
		</>
	);
}

/**
 * @param {HTMLDialogElement} dialog of index.html
 * @param {Awaited<ReturnType<typeof import("./picture-shelf.js").openShelf>>} shelf
 */
export function openPictureViewer(dialog, shelf) {
	dialog.onclose = () => render(null, dialog); // its pictures leave the memory
	render(<Viewer shelf={shelf} close={() => dialog.close()} />, dialog);
	dialog.showModal();
}
