- **r2240: undefined enum members are a gate, not a review item.** After pass 25's two finds,
  a scan of every imported enum-like object found four more (CHU-85…88) and the shipped gate two
  more (CHU-89, a second `LogLevel.INFO`). `scripts/check-enum-members.mjs` now runs in
  `npm run check`: frozen or all-primitive object exports only (service bags are never judged),
  comments and literals masked, assignment targets skipped. Lesson 52 in lessons-learned.md.
