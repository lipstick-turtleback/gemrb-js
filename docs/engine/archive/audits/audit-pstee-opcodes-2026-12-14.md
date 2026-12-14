# PST:EE — the opcodes left unbound after PSTEE-6 (PSTEE-10), 2026-12-14

Follow-up to the [flags audit](audit-pstee-flags-2026-12-14.md). PSTEE-6 left nine PST:EE opcodes
without a binding. Four are used by the shipped ITM/SPL files. This round reads each against the
IESDP page, the shipped parameters and GemRB's PST handlers.

## Uses in the data

Every effect in PST:EE's ITM and SPL files (2 802 uses):

| Opcode | Uses | Files (sample)                                   | Parameters seen (p1, p2, timing, resource)                                                        |
| ------ | ---- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 354    | 80   | 8 spells: SPPR104, SPPR307, SPWI107, SPWI108, …  | p1 `0xFFFFFF` ×59, `0x4A295A` ×11, `0x516592` ×9, `0xAA14AA` ×1; p2 0; timing 1 or 4              |
| 375    | 22   | 15 spells: SPPR106, SPPR302, SPWI102, SPWI111, … | p1 0; p2 0x0D ×8 (`S092FLMD`), 0x0C (`SP16PROT`), 0x0B (`S056FTRL`), 0x07, 0x01, 0x0F, 0x02, 0x03 |
| 357    | 1    | SPWI504                                          | p1 1, p2 `0x400000`, timing 0                                                                     |
| 358    | 1    | SPIN101                                          | p1 0, p2 0, timing 0                                                                              |

348–351 (Cloak of Warding, Pain Mirror, Guardian Mantle, Armor) and 368 (BAM expiration) are not
used by any ITM or SPL. IESDP says 368 is applied internally by 375.

## Verdicts

- **354 → `FlashScreen`.** IESDP's page calls both parameters unused and says "flashes the screen
  white". The shipped data says otherwise: every use carries an RGB colour in parameter 1, most
  often white. That is classic PST opcode 194's parameter, and GemRB's `fx_flash_screen` reads it
  as the fade colour (`PSTOpcodes.cpp:377–387`). Where IESDP and the data disagree, the data wins.
- **357 → `SetStatus`.** "Action 0 clear, 1 set; State = STATE.IDS bits" is exactly
  `fx_set_status`: parameter 1 nonzero sets the bits in parameter 2, zero cures them, and the base
  state is touched for instant-permanent timing (`PSTOpcodes.cpp:118–135`). Last round's audit
  called it different from classic 186; that was wrong, because the parameters do match. What the
  bits mean under `PSTStateFlags` is PSTEE-11.
- **375 → `Overlay`.** The page says it "mirrors functionality of PST opcode 201", GemRB's
  `fx_overlay` (`PSTOpcodes.cpp:745`). Its parameter-2 cases 0–16 are the same spell list (cloak of
  warding, shield, black barbed shield, pain mirror, guardian mantle, …, balance in all things), and
  it draws the visual from `fx->Resource` (`PSTOpcodes.cpp:935–953`), the BAM/VVC PST:EE puts
  there. The EE engine uses 368 internally for the expiry; GemRB's handler manages the duration
  itself, so 368 needs no binding for 375 to work.
- **358 stays unbound.** GemRB does not implement Incite Berserk Attack even for classic PST: its
  opcode 82 is bound to BG1's `SetAIScript` with a TODO (`PSTOpcodes.cpp:24`). There is nothing to
  port, and inventing a handler would break rule 11. One use (SPIN101).
- **348–351 and 368 stay unbound.** No shipped ITM or SPL uses them. `fx_overlay` applies its own
  sub-effects for the same spells.

## Result

With 354, 357 and 375 bound, one effect use of 2 802 is left unbound (358 in SPIN101). Before
PSTEE-6 it was 864. PSTEE-10 is closed. 358 is recorded as PSTEE-12, where it waits on an upstream
implementation.
