# Audit — the last 30 commits (rounds 36–57), 2026-12-17

Report first, fix after (AGENTS.md rule 20). Scope: `9abcc49e`…`53bca40e` on `truthfulness-sweep`,
the full source diff (88 files, +4 750 / −408 lines; ≈3 000 lines of non-test source) read end to
end, with the riskiest claims checked against `_refs_/gemrb-master`.

## Method

- `git log -30` with per-commit file mix (source / tests / docs), `Totals:` line and trailers.
- `git diff 9abcc49e~1..HEAD -- packages apps scripts ':!*.test.js'` read in full.
- Oracle spot-checks where a commit made a claim the whole round rests on:
  `Effect::Persistent` (`core/Effect.cpp:150–180`), `EffectQueue::ApplyEffect`'s result switch
  (`core/EffectQueue.cpp:1255–1280`), `Item::GetEffectBlock` (`core/Item.cpp:42–104`),
  `Actor::SetMap` (`core/Scriptable/Actor.cpp:5080–5134`), `GemRB_LoadRighthandStore` /
  `GemRB_CloseRighthandStore` (`plugins/GUIScript/GUIScript.cpp:6677–6710`),
  `CloseSaveWindow` / `ConfirmedSaveGame` (`GUIScripts/GUISAVE.py:175–197,308–318`).
- Gates on the tip: `npm test` 11178 passed / 0 failed / 256 skipped (peak tree RSS 1.78 GiB);
  `npm run check` exit 0.

## Verified clean (no row)

- **SL39-F1's premise holds.** The duplicated effects are `TimingMode 1` (`FX_DURATION_INSTANT_PERMANENT`)
  equipping features whose handlers answer `FX_APPLIED`, so `Persistent()` keeps them and
  `Actor::SetMap` re-applies the block on load — the growth is upstream's, and round 40's
  claim is a recorded deviation, not a misdiagnosis. `Effect.savedSignature` / `claimSavedEffects`
  only suppress re-application and consume their markers once.
- **Save-and-Quit order (SVLW56-3).** `returnToStart` only sets the quit flag and the next script;
  `SaveGameIterator.createSaveGame` builds the save synchronously, so the save completes before the
  main loop acts on the flag.
- **Rule-26 money work (rounds 48, 53).** `Game.addGold`, `GameGetPartyGold`'s `int` narrowing,
  `GameSetPartyGold`'s bit-pattern store and the ieDword `+=` sites match their cites.
- `setActionButtonRow` copies the row, so the round-50 shared `DefaultButtons` static cannot alias
  two actors' bars.

## Findings

| Id     | Sev | Port location                                                                                                            | Oracle                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                              | Disposition    |
| ------ | --- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| RV58-1 | P3  | `plugins/GUIScript/GUIScript.js` `loadRighthandStore`                                                                    | `GUIScript.cpp:6684–6688` | `rhStore = store ?? rhStore` keeps the old store after `saveStore` has written it to the cache whenever the new resref fails to load; the oracle assigns `rhstore = newrhstore` unconditionally (null included). Round 38 (STORE17-F10) consolidated the GUISTORE copy — which was faithful — onto this binding, so the round regressed the script path. The failed load is also silent (rule 12). Impact is low: `openBag` checks `getStore` first. | fix this round |
| RV58-2 | P3  | `boot.js` facade `saveConfig` (OPT53-2 site), `boot.js` engine `saveConfig`, `apps/game/gui-window.js` host `saveConfig` | `GUIScript.cpp:4294–4298` | OPT53-2 put `UpdateActorConfig()` only in the facade's _fallback_ (`windowServices?.saveConfig ?? (…)`). The live host always supplies the sink (`main.js` `saveGameplayConfig`), and the HUD bag's own `saveConfig` overrides the facade's and falls back to `eng.saveConfig`, which had no refresh either — so in the game the refresh never ran. Impact is low because `setGameplayOption` refreshes on every write.                              | fix this round |
| RV58-3 | P5  | `boot.js` `getMouseScrollSpeed`                                                                                          | `Interface.cpp:996–1013`  | The edge-scroll step is now derived once, on first call. If something reads it before the host has measured the display refresh rate, the start value sticks. Upstream also derives once (in `Main`), so this is only a risk if a caller reads it early; not measured.                                                                                                                                                                               | open           |

## Hygiene (no ledger row; recorded here)

- Two stranded JSDoc blocks: a new function was inserted between an existing comment and its
  function in `GUIScripts/GUICommon.js` (`GetActorClassTitle`) and `core/Interface.js`
  (`SetNextScript`).
- `attackRoundSizeOf`'s warning calls the fallback "6 ms"; the round size is not in milliseconds.
- `b224eb18` (round 56 audit) has no `Totals:` line; the other audit-only commits do.
- The `Totals:` format switches between counting skipped tests in the total (`11136/11392/256`) and
  not (`11143/11143/256`), so the numbers cannot be compared across commits.
