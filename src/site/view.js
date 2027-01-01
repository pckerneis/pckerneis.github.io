// Where the screen of the shell goes in the window.

import { CELL, scaleFor } from "../shell/fit.js";

/** @import { Grid } from "../shell/shell.js" */

/** The least size of a button for a finger, in pixels of a window. */
const FINGER = 46;

/**
 * How many cells the window has, and how large they are.
 * @param {boolean} pad Whether buttons are needed.
 * @param {object} window
 * @param {number} window.width In pixels of the device, as all that follows.
 * @param {number} window.height
 * @param {number} window.seen The height that the keyboard of a phone leaves.
 * @param {number} window.ratio How many pixels of the device there are in one of the window. The zoom of the browser changes it.
 * @param {number} [window.size] How high characters are, in pixels of the window.
 * @param {object} [window.least] The columns to show at least (E21).
 * @param {number} window.least.columns
 * @param {number} window.least.side What they have to fit in, in pixels of the window.
 * @returns {Grid & { scale: number }}
 */
export function layOut(pad, { width, height, seen, ratio, size = CELL.height, least }) {
    const scale = scaleFor(size * ratio, least && Math.floor(least.side * ratio) / (least.columns * CELL.width));
    const finger = FINGER * ratio;
    const columns = Math.max(1, Math.floor(width / (CELL.width * scale) + 1e-6));
    const rows = Math.max(4, Math.floor(Math.min(height, seen) / (CELL.height * scale)));
    if (!pad) return { columns, rows, scale };
    // On a screen that is wide, buttons are on both sides.
    const beside = width > height && width > 6 * finger;
    const button = { columns: Math.ceil(finger / (CELL.width * scale)), rows: Math.max(3, Math.floor(finger / (CELL.height * scale))) };
    // Five buttons side by side, whatever the size of the cells.
    button.columns = Math.max(3, Math.min(button.columns, Math.floor(columns / (beside ? 6 : 5))));
    return { columns, rows, scale, pad: { beside, ...button } };
}
