- **r2238: confirm prompts carry their module's own window flags.** GUISAVE and GUILOAD build
  near-identical delete prompts, and each sets WF_ALPHA_CHANNEL itself
  (GUISAVE.py:288, GUILOAD.py:204); a port that shares the shape must not share only half the
  flags (CHU-82).
