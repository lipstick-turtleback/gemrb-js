// SPDX-License-Identifier: GPL-2.0-or-later
// DOM projection of Map::DrawOverheadText (Map.cpp:1183–1200).
export function createWorldLabels(layer) {
	const nodes = new Map();
	layer.replaceChildren();

	return {
		render(labels) {
			const visible = new Set();
			for (const { msg, x, y, text, color, background } of labels) {
				visible.add(msg);
				let node = nodes.get(msg);
				if (!node) {
					node = document.createElement("div");
					node.className = "world-label";
					layer.appendChild(node);
					nodes.set(msg, node);
				}
				node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateX(-50%)`;
				node.style.color = color;
				node.classList.toggle("world-label-background", background);
				if (node.textContent !== text) node.textContent = text;
			}
			for (const [msg, node] of nodes) {
				if (visible.has(msg)) continue;
				node.remove();
				nodes.delete(msg);
			}
		},
	};
}
