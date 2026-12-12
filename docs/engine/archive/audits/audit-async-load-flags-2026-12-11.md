# Async save-load flag audit — 2026-12-11

GemRB's `LoadGame` runs synchronously inside one `HandleFlags` pass. The port
suspends that pass for resource reads (BO-6). This audit checks what happens
while the pass is suspended, when it resumes, and when the host reopens a
folder during a load.

- **ALF-1.** `Interface.cpp:1030–1043` sweeps timers once before the flag
  drain. `HandleFlags` then detaches the control and resets the global timer
  at `:831–837`, loads at `:845–851`, and continues at `:853–893`. The port
  sweeps timers on every waiting frame and starts the flag pass over after
  the load settles, resetting the global timer and detaching control twice
  if `QF_ENTERGAME` is queued. Calling the exposed flag pump directly
  during the wait also bypasses Main's pending-load check. The direct pump
  did not pass the timer reset seam for the initial detach either.
- **ALF-2.** `~Interface` releases the old game at `Interface.cpp:676–699`
  and `LoadGame` publishes its replacement only to the same Interface
  (`:2607–2609`). The port reuses module stores across boots. Its destructor
  leaves the pending load active, so reopening a folder can stall the new
  boot. The old rejection can clear the new session's `QF_ENTERGAME`, and
  old save reads can publish their world map after the new boot has started.

Verified clean: a synchronous load and enter run within one pass, and
`QF_CHANGESCRIPT` follows `QF_ENTERGAME` (`Interface.cpp:845–893`).

## Open findings in the stream dispatch

- **ALF-3.** A slot can be listed with a valid preview and a missing GAM
  because `IsSaveGameSlot` checks the preview and world-map requirements
  (`SaveGameIterator.cpp:214–260`). GemRB aborts the load if the GAM stream
  is absent (`Interface.cpp:2573–2575,2614–2620`). The port's
  `pumpLoadGame` logs the failure and returns `null`. `HandleFlags` only
  handles failure through a rejected promise, so a queued `QF_ENTERGAME`
  can run despite the missing GAM.
- **ALF-4.** A null holder is the default campaign load in
  `Interface.cpp:2539–2545`. The current queued loader treats it as an
  error. BG2-series start scripts use a separate `prepareCampaign` seam,
  while the ported IWD2 and PST scripts still call `loadGame(null)`.

A guarded BG2:EE boot reproduced both findings through `queueLoadGame` and
`updatePregameLoop`. A synthetic slot with missing streams reached
`enterGame` with an empty party. A queued null holder left the default GAM
and WMP unloaded.

## Load dispatch follow-up

`GemRB.LoadGame` always queues the holder and version
(`GUIScript.cpp:324–331`). IWD2's party chooser queues a default load before
switching scripts (`iwd2/SPParty.py:73–98`), as does PST's New Life button
(`pst/Start.py:59–64`). IWD2's quick load and PST's load page also queue
before entry (`iwd2/Start.py:164–170`, `pst/GUILOAD.py:117–124`). All four
ported call sites use the direct loader seam, so their follow-up can overtake
the load. The default load also needs to honor the optional second WMP
(`Interface.cpp:2539–2545,2573–2587`). IWD2's explicit version 22 selects
the **output** save version when SaveAsOriginal is enabled, while the
importer still reads the original GAM layout (`GAMImporter.cpp:70–81`).

Fixed in r2294. The BG2:EE entry test refuses an incomplete slot, checks
stream cleanup, then retries via a null holder with a synthetic authored PC
and two configured map streams. The IWD2 and PST script tests check the
queue calls and follow-up order.

**ALF-5, browser status after a failed dev load.** `Interface.cpp:2614–2620`
terminates the failed load. The port logs the failure and stops entry, but
the browser's `?save=` boot keeps waiting for `runCharGenScreen` to resolve.
That promise settles on entry, quit, or a thrown frame error. The queued
load now rejects inside the engine's frame and only logs there, so the
status can remain “loading saved campaign…” until the player reopens a folder.

The same wait occurs even earlier when the requested slot does not exist.
`DevStart` logs the failed lookup and returns false before a flag is queued.
The host observes neither that refusal nor the later queued-load failure.
Both failure paths need to settle pre-game entry so the host can use its
existing boot error status and release the prepared windows.

Fixed in r2295. The guarded BG2:EE test drives the ordinary pre-game frame
callback for both failures and checks that rendering stops and hooks are
restored. A local browser boot with a nonexistent slot showed that slot
in the error status. Clicking Hero from there opened AR0602 with a new party.
