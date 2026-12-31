// Draws the screen of the shell in a canvas, to the pixel (E2).

import { CELL } from "../shell/fit.js";

/** @import { Screen } from "../shell/screen.js" */

const SIZE = CELL.width * CELL.height;

/** From 0xRRGGBB to what a canvas has in memory. @param {number} colour */
const toPixel = colour => (0xff000000 | ((colour & 255) << 16) | (colour & 0xff00) | (colour >> 16)) >>> 0;

/**
 * The lines of a screen that are not as in the one before: the first, and the one after the last.
 * @param {Screen | null} before
 * @param {Screen} screen
 */
export function changed(before, screen) {
    const { columns, rows, chars, inks, papers } = screen;
    if (before?.columns !== columns || before.rows !== rows) return { from: 0, to: rows };
    let from = rows;
    let to = 0;
    for (let i = 0; i < chars.length; i++) {
        if (chars[i] === before.chars[i] && inks[i] === before.inks[i] && papers[i] === before.papers[i]) continue;
        const y = Math.floor(i / columns);
        from = Math.min(from, y);
        to = y + 1;
    }
    return { from, to };
}

/**
 * Draws some lines of a screen.
 * @param {Uint32Array} pixels Those of the whole screen.
 * @param {Uint8Array} font
 * @param {Screen} screen
 * @param {number} from
 * @param {number} to
 */
export function drawLines(pixels, font, { columns, chars, inks, papers }, from, to) {
    const width = columns * CELL.width;
    for (let i = from * columns; i < to * columns; i++) {
        const ink = toPixel(inks[i]);
        const paper = toPixel(papers[i]);
        const x = (i % columns) * CELL.width;
        let at = Math.floor(i / columns) * columns * SIZE + x;
        for (let row = 0; row < CELL.height; row++, at += width) {
            const bits = font[chars[i] * CELL.height + row];
            for (let j = 0; j < CELL.width; j++) pixels[at + j] = bits & (128 >> j) ? ink : paper;
        }
    }
}

export class Canvas {
    /** @param {HTMLCanvasElement} canvas @param {Uint8Array} font */
    constructor(canvas, font) {
        /** @private */
        this.canvas = canvas;
        /** @private */
        this.context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d", { alpha: false }));
        /** @private */
        this.font = font;
        /** @private */
        this.image = new ImageData(1, 1);
        /** @private @type {Screen | null} */
        this.before = null;
    }

    /** @param {Screen} screen */
    show(screen) {
        const width = screen.columns * CELL.width;
        const height = screen.rows * CELL.height;
        if (this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas.width = width;
            this.canvas.height = height;
            this.image = new ImageData(width, height);
            this.before = null;
        }
        const { from, to } = changed(this.before, screen);
        this.before = screen;
        if (from >= to) return;
        drawLines(new Uint32Array(this.image.data.buffer), this.font, screen, from, to);
        this.context.putImageData(this.image, 0, 0, 0, from * CELL.height, width, (to - from) * CELL.height);
    }
}
