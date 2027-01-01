// SPDX-License-Identifier: GPL-2.0-or-later
// The creatures that only IWD:EE has (IWDCREATURE-1): rows for GemRB's avatars.2da, whose bg2ee table ends where they begin.
// The number and the art are those of the game's own animation INI files (IESDP, ini_anim). The kind of the art and the size are
// those of unhardcoded/how/avatars.2da, which has the same bodies under the numbers of the first release; the files tell
// neither. Where the art has a second attack (A2), the kind is 9. Numbers without any art in the game have no row.

export const CREATURES_IWDEE = Object.freeze([
	// the white dragon and the fiends by color
	"0x1003     MWYV       MWYV       MWYV       MWYV       11         3          WH         *",
	"0x1101     MWDR       MWDR       MWDR       MWDR       11         5          1          *",
	"0x1102     MTAN       MTAN       MTAN       MTAN       11         3          BL         *",
	"0x1103     MTAN       MTAN       MTAN       MTAN       11         3          GR         *",
	"0x1104     MTAN       MTAN       MTAN       MTAN       11         3          RD         *",
	// fallen devas and planetars
	"0x7F49     MDMF       MDMF       MDMF       MDMF       4          2          1          *",
	"0x7F4C     MPLN       MPLN       MPLN       MPLN       4          2          1          *",
	"0x7F4D     MPLF       MPLF       MPLF       MPLF       4          2          1          *",
	// the white wyvern
	"0xA200     MWYV       MWYV       MWYV       MWYV       8          3          WS         *",
	// everything of the old Icewind Dale, which stood below the rhinoceros beetle (0xE230) and was drawn as one
	"0xE240     MANI       MANI       MANI       MANI       9          2          1          *",
	"0xE241     MAN2       MAN2       MAN2       MAN2       9          2          1          *",
	"0xE242     MAN3       MAN3       MAN3       MAN3       9          2          1          *",
	"0xE243     MARU       MARU       MARU       MARU       9          2          1          *",
	"0xE244     MBA1       MBA1       MBA1       MBA1       9          2          1          *",
	"0xE245     MBA2       MBA2       MBA2       MBA2       9          2          1          *",
	"0xE246     MBA3       MBA3       MBA3       MBA3       9          2          1          *",
	"0xE247     MBA4       MBA4       MBA4       MBA4       9          2          1          *",
	"0xE248     MBA5       MBA5       MBA5       MBA5       9          2          1          *",
	"0xE249     MBA6       MBA6       MBA6       MBA6       9          2          1          *",
	"0xE24A     MBAI       MBAI       MBAI       MBAI       9          2          1          *",
	"0xE24B     MELE       MELE       MELE       MELE       9          3          1          *",
	"0xE24C     MELF       MELF       MELF       MELF       9          3          1          *",
	"0xE24D     MELW       MELW       MELW       MELW       9          3          1          *",
	"0xE24E     MGFI       MGFI       MGFI       MGFI       9          4          1          *",
	"0xE24F     MGFR       MGFR       MGFR       MGFR       9          4          1          *",
	"0xE250     MGIR       MGIR       MGIR       MGIR       9          3          1          *",
	"0xE251     MGVE       MGVE       MGVE       MGVE       9          3          1          *",
	"0xE252     MHAR       MHAR       MHAR       MHAR       9          3          1          *",
	"0xE253     MREM       MREM       MREM       MREM       16         4          1          *",
	"0xE254     MSCR       MSCR       MSCR       MSCR       9          2          1          *",
	"0xE255     MSEE       MSEE       MSEE       MSEE       9          2          1          *",
	"0xE256     MBE1       MBE1       MBE1       MBE1       9          3          1          *",
	"0xE257     MBE2       MBE2       MBE2       MBE2       9          2          1          *",
	"0xE259     MSVI       MSVI       MSVI       MSVI       9          2          1          *",
	"0xE25A     MSV2       MSV2       MSV2       MSV2       9          2          1          *",
	"0xE25B     MUM2       MUM2       MUM2       MUM2       9          2          1          *",
	"0xE25C     MTA2       MTA2       MTA2       MTA2       9          2          1          *",
	"0xE25D     MYET       MYET       MYET       MYET       9          2          1          *",
	"0xE25E     MWI4       MWI4       MWI4       MWI4       9          2          1          *",
	"0xE25F     MDRD       MDRD       MDRD       MDRD       9          2          1          *",
	"0xE260     MCRD       MCRD       MCRD       MCRD       16         2          1          *",
	"0xE261     MSAH       MSAH       MSAH       MSAH       9          2          1          *",
	"0xE262     MSAT       MSAT       MSAT       MSAT       9          2          1          *",
	"0xE263     MSV3       MSV3       MSV3       MSV3       9          2          1          *",
	"0xE264     MSV4       MSV4       MSV4       MSV4       9          2          1          *",
	"0xE270     MGO5       MGO5       MGO5       MGO5       9          2          1          *",
	// the shadows have art of their own here
	"0xEA10     MSH1       MSH1       MSH1       MSH1       9          2          1          *",
	"0xEA20     MSH2       MSH2       MSH2       MSH2       9          2          1          *",
]);

/** Poses without art of their own: number, pose, the pose drawn instead. The first three are from unhardcoded/how/stances.2da. */
export const STANCES_IWDEE = Object.freeze([
	[0xe24a, 3, 1],
	[0xe24a, 5, 16],
	[0xe24a, 9, 16],
]);
