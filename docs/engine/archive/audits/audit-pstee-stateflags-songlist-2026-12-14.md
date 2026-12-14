# PST:EE — PSTStateFlags and HasSongList against the data (PSTEE-11), 2026-12-14

Follow-up to the [flags audit](audit-pstee-flags-2026-12-14.md), which left two classic-PST
`gemrb.ini` keys that PST:EE's data seemed to contradict. Rows are in
[`found-issues.md`](../../found-issues.md).

## PSTStateFlags = 1 (pst) — keep

**What it does upstream.** It is not only a state-bit switch. About 70 sites read it, and most are
PST's rules. Examples: the protagonist's death and rebirth (`Actor.cpp:5673`, `:8186`), the
`STATE_NOSAVE` guard on the Nameless One (`Game.cpp:1552`), PST day/night areas (`Game.cpp:2204`),
PST critical hits (`Actor.cpp:7056`, `:9683`), PST effect durations (`EffectQueue.cpp:1175–1184`),
selection-sound frequency (`Actor.cpp:3749–3829`), stealing (`Inventory.cpp:691`) and the PST
spell-hostility rule (`Spell.cpp:205–223`). PST:EE is the same game, so these rules apply.

**The apparent conflict.** Under the flag, GemRB gives some state bits PST meanings
(`ie_stats.h:91–129`): `0x8000` crit protection, `0x10000` crit enhancement, `0x01000000` detect
evil, `0x10000000` anti-magic, `0x40000000` embalm. PST:EE's STATE.IDS names those same bits
`STATE_HASTED`, `STATE_SLOWED`, `STATE_CHANT`, `STATE_CHANTBAD` and `STATE_MIRRORIMAGE`.

**Why it does not decide the flag.** PST:EE's STATE.IDS is the EE engine's stock table. Against
BG2:EE's, it differs only in three trailing composite lines (`STATE_DISABLED_CASTING`,
`STATE_NOT_APPROACHABLE`, and `STATE_DEBUFF`'s mask). The names describe BG2, not PST:EE's engine.
Measured use: across PST:EE's 2 222 compiled scripts, `StateCheck` (trigger `0x4037`) tests one
value, `0xFC0` (STATE_REALLY_DEAD), 26 times. That bit means the same in both layouts. No shipped
script depends on a bit where the two layouts disagree.

**Verdict:** keep 1. If a mod's script tests a BG-named state on PST:EE, the conflict would
matter; that is recorded under PSTEE-13 rather than guessed at.

## HasSongList = 0 (pst) — set to 1

**What it does upstream** (`Interface.cpp:1115–1121`): with 1 the music list is column 1 of the
game's `SONGLIST.2DA`. With 0 it is column 0 of `music.2da`, a table GemRB wrote because "bg1 and
pst has no .2da for songlist".

**The data.** PST:EE ships `SONGLIST.2DA` (and `SONGLIST.IDS`). Compared row by row with GemRB's
`unhardcoded/pst/music.2da`, all 36 song indices name the same `.mus` file.

**Verdict:** set 1. Behaviour is unchanged for the shipped data. The profile now reads the game's own
table, as the EE engine does, so a mod that edits SONGLIST.2DA takes effect. GemRB's comment gives
the missing table as the only reason for the 0.

## Result

PSTEE-11 is closed: one key changed (HasSongList), one confirmed (PSTStateFlags). PSTEE-13
(open, P4) records the theoretical state-bit conflict for scripts that are not shipped.
