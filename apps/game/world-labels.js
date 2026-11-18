// Screen-space chrome for the canvas viewport.
// SPDX-License-Identifier: GPL-2.0-or-later

export const SPEECH_DURATION = 6000;
export const DAMAGE_DURATION = 1400;

export function createWorldLabels(layer) {
	const nodes = new Map();
	layer.replaceChildren();

	function addLabel() {
		const element = document.createElement("div");
		element.className = "world-label";
		const child = (className) => {
			const part = document.createElement("div");
			part.className = className;
			part.hidden = true;
			element.append(part);
			return part;
		};
		const speech = child("world-speech");
		const damage = child("world-damage");
		const name = child("world-name");
		const hp = child("world-hp");
		const bar = child("world-hp-bar");
		const fill = document.createElement("div");
		fill.className = "world-hp-fill";
		bar.append(fill);
		layer.append(element);
		return { element, speech, damage, name, hp, bar, fill };
	}

	function setText(node, text) {
		if (node.textContent !== text) node.textContent = text;
		node.hidden = !text;
	}

	function setTimedText(node, event, previous, duration, fade) {
		if (event === previous) return;
		setText(node, event?.text ?? "");
		for (const animation of node.getAnimations()) animation.cancel();
		if (event) {
			const animation = node.animate(
				[
					{ opacity: 1, transform: "translateY(0)" },
					{ opacity: 1, transform: "translateY(-4px)", offset: 1 - fade / duration },
					{ opacity: 0, transform: "translateY(-12px)" },
				],
				{ duration, fill: "forwards" },
			);
			animation.currentTime = Math.max(0, performance.now() - event.start);
		}
	}

	return {
		render(labels) {
			const visible = new Set();
			for (const { actor, x, y, name, hp, fill, color, line, hit } of labels) {
				visible.add(actor);
				let node = nodes.get(actor);
				if (!node) {
					node = addLabel();
					nodes.set(actor, node);
				}
				node.element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
				node.element.style.setProperty("--actor-color", color);
				setText(node.name, name ?? "");
				setText(node.hp, hp);
				node.bar.hidden = fill === null;
				node.fill.style.transform = `scaleX(${fill ?? 0})`;
				setTimedText(node.speech, line, node.line, SPEECH_DURATION, 950);
				setTimedText(node.damage, hit, node.hit, DAMAGE_DURATION, 600);
				node.line = line;
				node.hit = hit;
			}
			for (const [actor, { element }] of nodes) {
				if (visible.has(actor)) continue;
				element.remove();
				nodes.delete(actor);
			}
		},
	};
}
