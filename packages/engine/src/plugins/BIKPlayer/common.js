// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/common.h
// Purpose: common declarations for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/common.h (wave 13, row S1-08).
//
// `Tree` (common.h:36–39) is the 4-bit Huffman tree description GetBitContext::
// read_tree fills and BIKPlayer::get_value/GETHUFF consume. `vlc_num` selects a
// row of bink_tree_lens/bink_tree_bits; `syms` maps a leaf value to a symbol.
//
// Deviations: the av_* attribute macros (common.h:16–23: av_const, av_cold,
// av_flatten, attribute_deprecated, av_unused, av_uninit, av_always_inline) are
// compiler hints with no runtime effect and no JS counterpart, so they are not
// ported. The allocator prototypes common.h:29–31 are implemented in mem.js and
// re-exported here so importers can keep naming the header they came from.

export { av_free, av_freep, av_malloc } from "./mem.js";

/** Tree (common.h:36–39) — data needed to decode a 4-bit Huffman-coded value. */
export class Tree {
	constructor() {
		this.vlc_num = 0; // common.h:37 — tree number (in bink_trees[])
		this.syms = new Uint8Array(16); // common.h:38 — uint8_t syms[16], leaf value -> symbol
	}
}
