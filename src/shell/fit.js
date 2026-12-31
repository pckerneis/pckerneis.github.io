// How large characters are, where the shell draws pixels (E8).

/** A cell, in pixels (C1). */
export const CELL = { width: 8, height: 16 };

/**
 * How many times the font is enlarged: a whole number, the same for all pages.
 * @param {number} height How high a line should be, in pixels of the device.
 */
export const scaleFor = height => Math.max(1, Math.round(height / CELL.height));
