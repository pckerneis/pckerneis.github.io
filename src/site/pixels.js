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

/**
 * Shows screens in a canvas, that the page then gives its size. When the font is enlarged by a whole number, the browser
 * does it, and pixels stay square. Otherwise some would be wider than others: the font is then enlarged by the next
 * whole number, and the browser makes it smaller, with soft edges.
 */
export class Canvas {
    /** @param {HTMLCanvasElement} canvas @param {Uint8Array} font */
    constructor(canvas, font) {
        /** @private */
        this.canvas = canvas;
        /** @private */
        this.context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d", { alpha: false }));
        /** @private */
        this.font = font;
        /** @private What is enlarged here, and not by the browser. */
        this.small = /** @type {CanvasRenderingContext2D} */ (document.createElement("canvas").getContext("2d", { alpha: false }));
        /** @private */
        this.image = new ImageData(1, 1);
        /** @private @type {Screen | null} */
        this.before = null;
        /** @private */
        this.times = 1;
        /** The size of the screen, in pixels of the font. */
        this.width = 1;
        this.height = 1;
    }

    /** @param {Screen} screen @param {number} scale How many times the page enlarges it. */
    show(screen, scale) {
        const { canvas, context, small } = this;
        const width = screen.columns * CELL.width;
        const height = screen.rows * CELL.height;
        const times = Number.isInteger(scale) ? 1 : Math.ceil(scale);
        if (this.width !== width || this.height !== height || this.times !== times) {
            Object.assign(this, { width, height, times });
            canvas.width = width * times;
            canvas.height = height * times;
            canvas.style.imageRendering = times === 1 ? "pixelated" : "auto";
            context.imageSmoothingEnabled = false;
            small.canvas.width = times === 1 ? 1 : width;
            small.canvas.height = times === 1 ? 1 : height;
            this.image = new ImageData(width, height);
            this.before = null;
        }
        const { from, to } = changed(this.before, screen);
        this.before = screen;
        if (from >= to) return;
        drawLines(new Uint32Array(this.image.data.buffer), this.font, screen, from, to);
        const top = from * CELL.height;
        const high = (to - from) * CELL.height;
        (times === 1 ? context : small).putImageData(this.image, 0, 0, 0, top, width, high);
        if (times > 1) context.drawImage(small.canvas, 0, top, width, high, 0, top * times, width * times, high * times);
    }
}
