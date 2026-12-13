# Saving throws and effect resistance audit

## Before revision

The existing chapter states the category order but omits the competing best-save rule in IESDP, the arithmetic at equality, the difference between skipping a check and discarding an effect, and the consequences of reusing dice. Trace GemRB EffectQueue.cpp:653–744,951–1115,1140–1160, Actor.cpp:3233–3312 and EFFImporter.cpp:82–109. Compare IESDP _data/file_formats/eff_v1/header.yml:182–222, NearInfinity BaseOpcode.java:350–366,1322–1327 and WeiDU src/tph/include/g_macros.tpa:202–210. Keep file layout agreement separate from runtime claims.

## Reproduce the sample

For each installation in [profiles](../../mechanics/runtime/game-profiles.md), enumerate the base KEY type 0x3ee. Ignore loose files. Read only exact eight-byte SPL V1 signatures. Two records fail this restriction. BG:EE CDDETECT starts with ITM V1 and IWD:EE #BONECIR has 0x03 in byte 3. Exclude both from every total.

Read little-endian ability table offset u32 at 0x64, count u16 at 0x68 and effect table offset u32 at 0x6a. Collect a set of effect indices per spell. Start with the range at first index u16 0x6e and count u16 0x70. Add each 40-byte ability's count and first index at +30 and +32 respectively. Read each distinct index once at table + 48 × index. Do not count unreferenced tail bytes. See SPLImporter.cpp:124–166,199–220. The independent Python scan used this byte layout. The [BG2:EE fixture](../../../tests/combat/saving-throws.bg2ee.test.js) uses the engine's parser.

[Results and conformance cases](../../mechanics/combat/saving-throws.md). The corpus cannot establish runtime behavior for a multi-category effect. Test it separately with controlled dice.
