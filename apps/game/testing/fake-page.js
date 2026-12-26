// SPDX-License-Identifier: GPL-2.0-or-later
// Just enough of a browser for tests of the page's modules: every id of index.html is an element.
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
export const pageIds = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);

function classList() {
	const names = new Set();
	return {
		add: (name) => names.add(name),
		remove: (name) => names.delete(name),
		contains: (name) => names.has(name),
		toggle(name, on = !names.has(name)) {
			if (on) names.add(name);
			else names.delete(name);
			return on;
		},
	};
}

class FakeElement extends EventTarget {
	constructor(props = {}) {
		super();
		Object.assign(this, {
			dataset: {},
			attributes: {},
			children: [],
			classList: classList(),
			hidden: false,
			textContent: "",
			value: "",
			parentElement: new EventTarget(),
			...props,
		});
	}
	append(...nodes) {
		for (const node of nodes) {
			if (node instanceof FakeElement) {
				node.remove(); // it is in one place at a time
				node.parent = this;
			}
			this.children.push(node);
		}
	}
	prepend(node) {
		node.remove();
		this.children.unshift(node);
		node.parent = this;
	}
	replaceChildren(...nodes) {
		this.children = [];
		this.append(...nodes);
	}
	remove() {
		if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
		this.parent = null;
	}
	setAttribute(name, value) {
		this.attributes[name] = value;
	}
	querySelector(selector) {
		this.parts ??= {};
		this.parts[selector] ??= new FakeElement();
		return this.parts[selector];
	}
	querySelectorAll() {
		return [];
	}
	contains() {
		return false;
	}
	focus() {
		document.activeElement = this;
	}
	/** As a player's click does. */
	click() {
		this.onclick?.(new Event("click"));
		this.dispatchEvent(new Event("click"));
	}
}

/** @returns {Storage} */
export function memoryStorage(entries = {}) {
	const kept = new Map(Object.entries(entries));
	return {
		getItem: (key) => kept.get(key) ?? null,
		setItem: (key, value) => kept.set(key, String(value)),
		removeItem: (key) => kept.delete(key),
	};
}

/**
 * Puts the page into the globals until the test ends.
 * @param {import("node:test").TestContext} t
 * @param {{ phase?: string, address?: string, stored?: Record<string, string>, left?: Record<string, string> }} [options]
 *   `stored` is in localStorage, `left` in sessionStorage
 * @returns {{ byId: (id: string) => any, went: [string, string][] }} `went` lists the ways to other pages
 */
export function fakePage(
	t,
	{ phase = "welcome", address = "http://host/", stored = {}, left = {} } = {},
) {
	const elements = new Map(pageIds.map((id) => [id, new FakeElement({ id })]));
	const byId = (id) => elements.get(id) ?? null;
	const went = [];
	const go = (how) => (href) => went.push([how, String(href)]);
	const { href, search } = new URL(address);
	const globals = {
		document: Object.assign(new EventTarget(), {
			body: new FakeElement({ dataset: { phase } }),
			getElementById: byId,
			createElement: (tag) => new FakeElement({ tag }),
			querySelectorAll: () => [],
		}),
		window: Object.assign(new EventTarget(), { showDirectoryPicker() {} }),
		location: { href, search, assign: go("assign"), replace: go("replace"), reload: go("reload") },
		localStorage: memoryStorage(stored),
		sessionStorage: memoryStorage(left),
	};
	for (const [name, value] of Object.entries(globals)) {
		const before = Object.getOwnPropertyDescriptor(globalThis, name);
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
		t.after(() => {
			if (before) Object.defineProperty(globalThis, name, before);
			else Reflect.deleteProperty(globalThis, name);
		});
	}
	return { byId, went };
}
