# Mirrored reference specs

Offline mirror of the **entire IESDP** (Infinity Engine Structures Description
Project) so every layout claim in `docs/engine/` can be checked and `grep`-ed
without network access.

**License note:** IESDP content is © 2001–2008 the IESDP team, "All Rights
Reserved" ([legal page](https://gibberlings3.github.io/iesdp/site_info/legal.html)).
These copies exist as **local interoperability references for this repository
only — do not redistribute** (and do not publish any derived constants without
re-checking them against your own data, which we do — see caveats). If this
project ever goes public, drop the mirror and link upstream instead.

## How it's organized

```
iesdp/                    mirrored tree, same layout as the upstream site
  file_formats/ie_formats/*.txt   one text file per spec page
  file_formats/ie_formats/*.htm   raw HTML + *.tables.txt — only the pages we
                                  port byte layouts from (CRE/EFF/ITM/SPL/ARE/
                                  BCS/DLG/SAV, opcodes)
  opcodes/*.txt                   the 368 effect-opcode pages, incl. bgee.index.txt
  files/…  scripting/…  appendices/…   2da/ids docs, scripting docs, appendices
```

Upstream pages are HTML; everything here is plain text (tags stripped, text
order preserved) so `grep -rin "0x02a0" docs/refs/iesdp` just works. The mirror
is fully regenerable — never hand-edit it:

```sh
node tools/iesdp-mirror.mjs            # downloads the gh-pages archive and rebuilds iesdp/
```

Provenance: `github.com/gibberlings3/iesdp` branch `gh-pages`, fetched
2026-11-06, archive sha256
`8cba2ae0574c88d8e84b5df8bf4042f820ac1eb9286039408e899076a5d157be`.

## Caveats (where upstream disagreed with reality)

- Pages are tabled against **BGEE**. For classic BG2 V1.0 files the _offsets_
  on the CRE page held up verbatim on 3154/3154 real demo CREs, but prose
  claims like effect-block size need care: the embedded effect block is the
  full **264 B** EFF V2 body (`0x0000..0x0107`, eff_v2 table), not the 192 B
  prefix quoted elsewhere.
- Where IESDP is vague, GemRB is the operational spec —
  `_blobs_/gemrb-master/gemrb/plugins/*` — and where both are vague, the
  binary blobs themselves are the arbiter. Each such resolution is recorded in
  `docs/engine/specs/*.md` with the offset/field that proved it.
- `docs/refs` holds third-party content; `docs/engine` holds our own specs.
