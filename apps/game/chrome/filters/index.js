// The filters that the page offers: those of the package, and one that cannot be in it.
// SPDX-License-Identifier: GPL-2.0-or-later
import { filters } from "@gemrb-js/screen-filters";
import crtAperture from "./crt-aperture.js";

export const pageFilters = [...filters, crtAperture].sort((a, b) => a.cost - b.cost);
