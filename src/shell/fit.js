// How large characters are, where the shell draws pixels (E8).

/** A cell, in pixels (C1). */
export const CELL = { width: 8, height: 16 };

/** How high the characters of a site can be, in pixels of the browser (E21). */
export const SIZES = { least: CELL.height, most: 64 };

/** The columns that a chosen size leaves, at least, on a small screen (E21). */
const COLUMNS = 60;

/**
 * How high characters are on a site whose author chose a size (E21).
 * @param {number} chosen In pixels of the browser, as all that follows.
 * @param {number} side The shorter side of the screen of the device, so that turning a phone changes nothing.
 */
export const sizeFor = (chosen, side) => Math.max(SIZES.least, Math.min(chosen, SIZES.most, (side / COLUMNS / CELL.width) * CELL.height));

/**
 * How many times the font is enlarged: a whole number, the same for all pages.
 * @param {number} height How high a line should be, in pixels of the device.
 */
export const scaleFor = height => Math.max(1, Math.round(height / CELL.height));
