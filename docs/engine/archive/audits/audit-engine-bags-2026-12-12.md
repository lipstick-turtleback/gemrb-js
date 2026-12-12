# Audit — engine service bags read for members nobody supplies (2026-12-12, r2333)

Follow-up to the [GameControl facade audit](audit-gamecontrol-facade-2026-12-12.md). The
engine reaches `core->` through service bags. A member missing from a bag does not
fail: `?.()` or `??` returns a default and the law it carries goes quiet (lesson 46).

Method: a probe (`grb-tmp/probe-bags.mjs`, not committed) boots the BG2 demo, places a
level-7 fighter and a fire mephit in AR0602, and wraps the actors', the map's and the
game's `services` objects in a recording `Proxy`. It then runs 600 ticks of
`Attack(NearestEnemyOf(Myself))` and logs every string key read from a bag that does
not hold it, together with the reading line.

## Triage of the 25 misses

| site                                      | read                                                                                                                | verdict                                                                                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Actor.js:10364` `updateActorState`       | `services.getDictionary?.("HP Over Head", 0) ?? 0`                                                                  | **BAG-1** — dead. The actor bag has neither `getDictionary` nor `getDictionaryValue`, so the Extra Options toggle "HP Over Head" (`GUIOPTExtra.js:394`) never showed hit points over PCs' heads (`Actor.cpp:7907–7910`). |
| `Actor.js:6240` `damage`                  | `getResDataINI?.()`                                                                                                 | clean — boot adds it to the actor bag when a resdata INI loads (`boot.js:4430`, PST only), and upstream's `GetResDataINI` is null elsewhere.                                                                             |
| `Actor.js:3180–3230` `get*Level`          | `getFighterLevel?.(this) ?? this.getClassLevel(n)`                                                                  | clean — an optional override seam with the ported body as fallback.                                                                                                                                                      |
| `Actor.js:2405,2455`                      | `isDualWielding?.()`, `isReverseToHit?.() ?? hasFeature(REVERSE_TOHIT)`                                             | clean — overrides that fall back to the ported law.                                                                                                                                                                      |
| `Actor.js:4591,4598`                      | `combatCounter`, `gameTime` `?? game?.…`                                                                            | clean — read from the game next.                                                                                                                                                                                         |
| `Spell.js:339–464,722`, `Item.js:372,393` | `damageOpcode`, `round_sec`, `overrideTarget`, `hasEffectWithParam`, `createEffect`, `effectRef`, `buildGlowEffect` | clean — destructuring defaults that hold the ported bodies.                                                                                                                                                              |
| `Game.js:1768`                            | `services.rand ?? RAND`                                                                                             | clean — the test seam over the core RNG.                                                                                                                                                                                 |

## Fix

BAG-1: read `core->GetDictionary()` through Interface's canonical dictionary, as
`Actor.js` already does for "GUI Feedback Level" (CHU-98) and "Gore". A unit test pins
that the dictionary value drives `displayHeadHPRatio` on the half-round tick.
