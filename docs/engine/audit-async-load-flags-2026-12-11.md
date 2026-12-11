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
