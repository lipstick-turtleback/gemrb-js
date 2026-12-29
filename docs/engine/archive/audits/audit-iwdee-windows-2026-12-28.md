# Icewind Dale Enhanced Edition windows and options, 2026-12-28

Before changes, the installed game at 1366 × 768 with AR1000 opened 84 of the
86 extended harness cases. The chapter and epilogue examples use unavailable
resources. The sample shops lack their BG2 sessions. The gallery separately
renders imported records, including duplicates. Neither run plays every state.

- IWDPLACE-1. The profile copies BG2 coordinates. The portrait covers the next
  arrow, the small preview and both instructions leave the custom page, and the
  spell description extends beyond the window. The book puts slots outside the
  central sheet. The journal has blank tabs.
- IWDOPT-1. Gameplay 19 covers 42 exactly. Difficulty intrudes on the row below.
  Sounds 21 and 57 overlap. The version touches the frame, GemRB options uses
  mismatched art and its introduction extends 43 pixels beyond the dialog.
  Auto-pause and Enhancements move captions away from their controls. Hidden
  options lacks checkbox pictures. Audio help starts far inside its frame.
- ENHCANCEL-1. The checkbox handler writes immediately. Cancel skips saving but
  leaves those changes active. Check rollback and saving separately.
- The measuring pass also flags level-up bar 111 against 109 in different
  coordinate spaces and 47 differences between button and image size.
  These need inspection, not blanket resizing. No clipped label or button text
  was reported. Import diagnostics include missing or invalid art, including
  COADBAR and GUIOSTUR. The review concerns layout and settings.

## Verification

The gallery covered 476 records in 34 packs and 4,566 controls. After applying
the profile, 84 live cases opened, with zero labels cut or too tall, zero
controls outside the window and zero missed active centres. The compass has
four overlapping corners around its circular centre. The level-up report
compares a nested bar with a window-relative bar. The 40 remaining art size
differences did not block a centre. Keep the 21-pixel proficiency shift pinned
by the Shadowdancer test. The click sweep sent 462 clicks across thirteen
panels, including both spellbooks and the GemRB menus. It includes static
labels and disabled controls.

The extended harness still lacks suitable chapter, epilogue and shop inputs.
No conclusions about those scripts follow from their imported layouts.

### Settings and picture coverage

The picture runner has no IWD set and uses the game option internally for
a file mount. Hidden settings can repeat switches supplied by a game's own
rows. Unrecognized INI entries have no known consumer but offer editing.
The portrait snap setting cannot move the bar on narrow displays. Check
these cases together with the first-run values and saved preferences.

The first ten captures have black party portraits. CREImporter.cpp:879–884
selects the S suffix on reload, while the three Easthaven portraits in
chitin.key have only M and L bitmaps. Keep the saved names intact and fit a
larger portrait only if the expected small one is missing.

The picture fixture disables all automatic pauses for combat. It also
applied to the settings pages, showing an empty mask despite the web
app's four triggers. BG2:EE's shipped UI.menu:4029 supplies a subtitles
fallback of 1. Its difficulty slider delegates to Infinity_ChangeOption
at line 2356. The menu supplies no first-run auto-pause mask, and no
player Baldur.lua was present in the install or default Documents folder.

### Measurements after loading the saved party

The first-run pictures show a 30 px title font in a 20 px box on the
Hidden options page. The BG1:EE campaign chooser clips a 241 px version
line to 200 px. The IWD2 play test also found that applying host defaults
to every caller of gameConfig interferes with automated combat. Only
player-facing launches and explicit first-run checks should opt in.
