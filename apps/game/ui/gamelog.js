// Game log window: closeable, resizable (top-right grip), draggable (title bar), with
// All/Combat/Speech filters, sticky-bottom scrolling and an unread counter. Pure view of
// the lines the host feeds it (rule 5); size/position/open state persist in localStorage.
// SPDX-License-Identifier: GPL-2.0-or-later

const KEY = "grb.gamelog";
const MIN_W = 380; // fits the title + filter chips + close on one line
const MIN_H = 90;
const MAX_LINES = 300;

const load = () => {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "{}");
	} catch {
		return {};
	}
};
const save = (s) => {
	try {
		localStorage.setItem(KEY, JSON.stringify(s));
	} catch {
		/* storage unavailable */
	}
};

/** @param {HTMLElement} root the #combatlog element */
export function createGameLog(root) {
	const state = { open: true, w: 420, h: 170, x: null, y: null, filter: "all", ...load() };
	const lines = [];
	let unread = 0;
	let stick = true;

	root.replaceChildren();
	root.classList.add("gamelog");
	const head = Object.assign(document.createElement("header"), { className: "gl-head" });
	const title = Object.assign(document.createElement("span"), { textContent: "Game log" });
	const filters = document.createElement("div");
	filters.className = "gl-filters";
	for (const [id, label] of [
		["all", "All"],
		["combat", "Combat"],
		["speech", "Speech"],
	]) {
		const b = Object.assign(document.createElement("button"), {
			type: "button",
			textContent: label,
		});
		b.dataset.filter = id;
		b.addEventListener("click", () => {
			state.filter = id;
			persist();
			rebuild();
		});
		filters.append(b);
	}
	const clear = Object.assign(document.createElement("button"), {
		type: "button",
		className: "gl-btn",
		textContent: "Clear",
		title: "Clear the log",
	});
	clear.addEventListener("click", () => {
		lines.length = 0;
		rebuild();
	});
	const close = Object.assign(document.createElement("button"), {
		type: "button",
		className: "gl-btn x",
		textContent: "×",
		title: "Close (L)",
	});
	close.setAttribute("aria-label", "Close game log");
	close.addEventListener("click", () => setOpen(false));
	head.append(title, filters, clear, close);
	const body = Object.assign(document.createElement("div"), { className: "gl-body" });
	body.setAttribute("role", "log");
	body.setAttribute("aria-live", "polite");
	const more = Object.assign(document.createElement("button"), {
		type: "button",
		className: "gl-more",
		textContent: "↓ New messages",
	});
	more.hidden = true;
	more.addEventListener("click", () => {
		stick = true;
		body.scrollTop = body.scrollHeight;
		more.hidden = true;
	});
	const grip = Object.assign(document.createElement("div"), { className: "gl-grip" });
	grip.title = "Drag to resize";
	root.append(head, body, more, grip);

	const persist = () =>
		save({
			open: state.open,
			w: state.w,
			h: state.h,
			x: state.x,
			y: state.y,
			filter: state.filter,
		});
	const bounds = () =>
		root.offsetParent?.getBoundingClientRect() ?? { width: innerWidth, height: innerHeight };
	const apply = () => {
		const b = bounds();
		state.w = Math.max(MIN_W, Math.min(state.w, b.width - 20));
		state.h = Math.max(MIN_H, Math.min(state.h, b.height - 20));
		root.style.width = `${state.w}px`;
		root.style.height = `${state.h}px`;
		if (state.x != null && state.y != null) {
			root.style.left = `${Math.max(0, Math.min(state.x, b.width - 60))}px`;
			root.style.top = `${Math.max(0, Math.min(state.y, b.height - 30))}px`;
			root.style.bottom = "auto";
		}
		root.style.display = state.open ? "flex" : "none";
		for (const b2 of filters.children)
			b2.classList.toggle("on", b2.dataset.filter === state.filter);
	};

	const visible = (l) =>
		state.filter === "all" ||
		(state.filter === "combat" ? l.kind === "combat" : Boolean(l.name) && l.kind !== "combat");
	const row = (l) => {
		const div = document.createElement("div");
		div.className = `gl-line ${l.kind}`;
		if (l.name) {
			const b = document.createElement("b");
			b.textContent = `${l.name}: `;
			b.style.color = l.color;
			div.append(b);
		}
		div.append(Object.assign(document.createElement("span"), { textContent: l.text }));
		return div;
	};
	const rebuild = () => {
		body.replaceChildren(...lines.filter(visible).map(row));
		apply();
		body.scrollTop = body.scrollHeight;
		stick = true;
		more.hidden = true;
	};

	body.addEventListener("scroll", () => {
		stick = body.scrollHeight - body.scrollTop - body.clientHeight < 8;
		if (stick) more.hidden = true;
	});

	// resize: the window is anchored bottom-left, so the top-right grip grows it up/right
	grip.addEventListener("pointerdown", (e) => {
		const start = { x: e.clientX, y: e.clientY, w: state.w, h: state.h };
		const anchoredTop = state.y != null;
		grip.setPointerCapture(e.pointerId);
		const move = (ev) => {
			state.w = start.w + (ev.clientX - start.x);
			state.h = start.h + (anchoredTop ? ev.clientY - start.y : start.y - ev.clientY);
			apply();
		};
		const up = () => {
			grip.removeEventListener("pointermove", move);
			grip.removeEventListener("pointerup", up);
			persist();
		};
		grip.addEventListener("pointermove", move);
		grip.addEventListener("pointerup", up);
		e.preventDefault();
	});
	// move: drag the title bar (switches the anchor from bottom to top)
	head.addEventListener("pointerdown", (e) => {
		if (e.target.closest("button")) return;
		const r = root.getBoundingClientRect();
		const p = root.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
		const off = { x: e.clientX - (r.left - p.left), y: e.clientY - (r.top - p.top) };
		head.setPointerCapture(e.pointerId);
		const move = (ev) => {
			state.x = ev.clientX - off.x;
			state.y = ev.clientY - off.y;
			apply();
		};
		const up = () => {
			head.removeEventListener("pointermove", move);
			head.removeEventListener("pointerup", up);
			persist();
		};
		head.addEventListener("pointermove", move);
		head.addEventListener("pointerup", up);
	});

	const setOpen = (open) => {
		state.open = open;
		if (open) {
			unread = 0;
			root.dataset.unread = "0";
			body.scrollTop = body.scrollHeight;
		}
		apply();
		persist();
	};
	const onResize = () => apply();
	addEventListener("resize", onResize);
	root.dataset.unread = "0";
	rebuild();

	return {
		/** Remove host listeners (call on reboot so listeners don't accumulate). */
		dispose() {
			removeEventListener("resize", onResize);
		},
		/** Append one line {text, name, color, kind}. */
		add(line) {
			lines.push(line);
			if (lines.length > MAX_LINES) lines.shift();
			if (visible(line)) {
				body.append(row(line));
				while (body.childElementCount > MAX_LINES) body.firstElementChild.remove();
				if (stick) body.scrollTop = body.scrollHeight;
				else more.hidden = false;
			}
			if (!state.open) root.dataset.unread = String(++unread);
		},
		setOpen,
		toggle: () => setOpen(!state.open),
		isOpen: () => state.open,
	};
}
