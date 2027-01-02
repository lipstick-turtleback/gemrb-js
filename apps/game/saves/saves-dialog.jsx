// SPDX-License-Identifier: GPL-2.0-or-later
// The saves of one game, seen without opening it: play one, or delete it. The running game has its own windows for this.
import { mainLogger } from "@gemrb-js/engine";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { when } from "../library/game-list.jsx";
import { Head } from "../pictures/dialog-parts.jsx";

function Preview({ shelf, save }) {
	const [address, show] = useState("");
	useEffect(() => {
		let made = "";
		let here = true;
		shelf
			.preview(save)
			.then((file) => {
				if (!file?.size || !here) return; // a save made without a picture has an empty file
				made = URL.createObjectURL(new Blob([file], { type: "image/bmp" }));
				show(made);
			})
			.catch((error) =>
				mainLogger.warning("Saves", "No picture of {}: {}", save.path, error.message),
			);
		return () => {
			here = false;
			if (made) URL.revokeObjectURL(made);
		};
	}, [shelf, save]);
	return <span class="save-picture">{address && <img src={address} alt="" />}</span>;
}

function Save({ shelf, save, play, remove }) {
	const [asking, ask] = useState(false);
	const time = new Date(save.time).toLocaleTimeString("en-US", { timeStyle: "short" });
	return (
		<li class="save">
			<Preview shelf={shelf} save={save} />
			<span class="save-name">
				<b>{save.name}</b>
				<small>
					{asking
						? "Delete this save for good?"
						: save.time
							? `Saved ${when(save.time)}, ${time}`
							: "Saved earlier"}
				</small>
			</span>
			{asking ? (
				<>
					<button type="button" class="button" onClick={() => ask(false)}>
						Keep it
					</button>
					<button type="button" class="button danger" onClick={() => remove(save)}>
						Delete
					</button>
				</>
			) : (
				<>
					<button type="button" class="button" onClick={() => ask(true)}>
						Delete…
					</button>
					<button type="button" class="button primary" onClick={() => play(save)}>
						Play
					</button>
				</>
			)}
		</li>
	);
}

function Saves({ title, shelf, first, play, close }) {
	const [saves, setSaves] = useState(first);
	const [failure, fail] = useState("");
	const remove = async (save) => {
		try {
			await shelf.remove(save);
			setSaves(await shelf.list());
		} catch (error) {
			mainLogger.error("Saves", "{} stays: {}", save.path, error.message);
			fail(`“${save.name}” could not be deleted.`);
		}
	};
	return (
		<>
			<Head id="saves-title" title={`Saves of ${title}`} close={close}>
				{failure ||
					(saves.length ? "Kept in this browser, apart from those of other games." : "None.")}
			</Head>
			<ul class="dialog-body saves">
				{saves.map((save) => (
					<Save key={save.path} shelf={shelf} save={save} play={play} remove={remove} />
				))}
			</ul>
		</>
	);
}

/**
 * @param {HTMLDialogElement} dialog
 * @param {{title: string, shelf: ReturnType<typeof import("@gemrb-js/platform-web/save-shelf").openSaveShelf>,
 *   play: (save: object) => void, closed: () => void}} options
 */
export async function openSavesDialog(dialog, { title, shelf, play, closed }) {
	const first = await shelf.list();
	dialog.onclose = () => {
		render(null, dialog);
		closed();
	};
	dialog.onclick = ({ target }) => {
		if (target === dialog) dialog.close(); // beside it
	};
	const choose = (save) => {
		dialog.close();
		play(save);
	};
	render(
		<Saves title={title} shelf={shelf} first={first} play={choose} close={() => dialog.close()} />,
		dialog,
	);
	dialog.showModal();
}
