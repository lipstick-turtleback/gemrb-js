# Character creation ability rolls, 2026-12-12

GUICG4.py:97–144 retries 3d6 plus modifiers until each score fits and retries
the full set until it totals 75, unless the sum of the table maxima is below 75. GUICG4.js inherited two synchronous freezes.

- A minimum of 19 with a maximum of 20 and no modifier rejects all 216 dice outcomes.
- Six ranges of 3–18 with a stuck die returning 1 produce a total of 18 forever.
  The nominal maximum stays 108. A mod can also inflate the nominal maximum
  beyond the attainable total.

The handler clears the pool and updates the dictionary and labels while still
searching. A safety exit must preserve the previous roll, exceptional strength,
pool, title and Done state together. On first load Done must stay disabled until
a complete roll exists. Check real mouse actions, limits text, Store and Recall
and the committed character stats on classic BG2 and BG2:EE.

## Verification

Both editions returned to the overview on an initial failed roll and retained
all scores and labels on a failed reroll. The font probe counted glyph blits
for the title, pool, six scores and the extra EE total. Ctrl+8 showed 108 and
18/00. The classic test initially printed literal limit tokens because direct
CharGen entry bypassed the demo flag set by Start.py:35–41. Enabling that flag
in the test restored numeric limits without changing string handling.
