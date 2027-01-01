// How large characters are, where the shell draws pixels (E8).

/** A cell, in pixels (C1). */
export const CELL = { width: 8, height: 16 };

/** How high the characters of a site can be, in pixels of the browser (E21). */
export const SIZES = { least: CELL.height, most: 64 };

/** How many columns the author of a site can ask every screen to show (E21). */
export const COLUMNS = { least: 20, most: 200 };

/** The columns that a chosen size leaves on a narrow screen, as far as the usual size, when the author asks for none. */
const USUAL = 60;

/** How much smaller than the room characters can be, so that the font is enlarged by a whole number. */
const LOSS = 0.2;

/**
 * How high characters are on a site whose author chose a size and no columns (E21), in pixels of the browser.
 * @param {number} chosen
 * @param {number} side The width of the screen of the device, or its shorter side when it can be turned.
 */
export const sizeFor = (chosen, side) => Math.max(SIZES.least, Math.min(chosen, SIZES.most, (side / USUAL / CELL.width) * CELL.height));

/**
 * How many times the font is enlarged, the same for all pages: a whole number, but where it would leave much room.
 * @param {number} height How high a line should be, in pixels of the device.
 * @param {number} [most] The most that leaves the columns that the author of a site asks for (E21).
 */
export function scaleFor(height, most = Infinity) {
    const scale = Math.max(1, Math.round(height / CELL.height));
    if (scale <= most) return scale;
    const whole = Math.floor(most);
    return Math.max(1, whole >= (1 - LOSS) * most ? whole : most);
}
