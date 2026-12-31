// What the shell shows, cell by cell. The site and the terminal both draw it (E1, E2).

import { codeOf, SPACE } from "../engine/characters.js";
import { toByte, VGA } from "../engine/colours.js";

/** @import { Picture } from "../engine/engine.js" */

/** @param {ArrayLike<number>} parts Red, green and blue, from 0 to 63. @param {number} [at] */
const pack = (parts, at = 0) => (toByte(parts[at]) << 16) | (toByte(parts[at + 1]) << 8) | toByte(parts[at + 2]);

/** The colours of the shell: a page cannot change them. */
const SHELL = VGA.map(colour => pack(colour));

export class Screen {
    /** @param {number} columns @param {number} rows @param {boolean} [touch] Whether fingers touch it. */
    constructor(columns, rows, touch = false) {
        this.columns = columns;
        this.rows = rows;
        /** How many lines the shell has at the bottom: a finger is larger than a line (E8). */
        this.bar = touch ? 3 : 1;
        /** How many lines each thing to choose has. */
        this.step = touch ? 2 : 1;
        /** The code of the character of each cell. */
        this.chars = new Uint8Array(columns * rows).fill(SPACE);
        /** Colours of each cell, as 0xRRGGBB. */
        this.inks = new Uint32Array(columns * rows).fill(SHELL[7]);
        this.papers = new Uint32Array(columns * rows);
    }

    /**
     * Writes a text of the shell. What is out of the screen is cut.
     * @param {number} x
     * @param {number} y
     * @param {string} text
     * @param {number} [colour] The ink, plus 16 times the paper.
     */
    write(x, y, text, colour = 7) {
        if (y < 0 || y >= this.rows) return;
        let at = x;
        for (const char of text) {
            if (at >= 0 && at < this.columns) {
                const cell = y * this.columns + at;
                this.chars[cell] = codeOf(char);
                this.inks[cell] = SHELL[colour & 15];
                this.papers[cell] = SHELL[colour >> 4];
            }
            at++;
        }
    }

    /** How many lines are above that of the shell. */
    get room() {
        return this.rows - this.bar;
    }

    /** Copies another screen, that is inside this one. @param {Screen} screen @param {number} x */
    copy({ columns, rows, chars, inks, papers }, x) {
        for (let y = 0; y < rows; y++) {
            const to = y * this.columns + x;
            this.chars.set(chars.subarray(y * columns, (y + 1) * columns), to);
            this.inks.set(inks.subarray(y * columns, (y + 1) * columns), to);
            this.papers.set(papers.subarray(y * columns, (y + 1) * columns), to);
        }
    }

    /** Fills a line with one colour. @param {number} y @param {number} colour */
    fill(y, colour) {
        this.write(0, y, " ".repeat(this.columns), colour);
    }

    /**
     * Shows a picture of a page.
     * @param {Picture} picture
     * @param {number} t For what blinks (C9).
     * @param {{ x: number, y: number, rows: number }} place Where its first cell goes, and how many lines are for it.
     */
    picture({ columns, rows, chars, colours, blinks, palette }, t, place) {
        const packed = Array.from({ length: 16 }, (_, i) => pack(palette, 3 * i));
        const hidden = (t & 2048) !== 0;
        const left = Math.max(0, -place.x);
        const right = Math.min(columns, this.columns - place.x);
        for (let y = Math.max(0, -place.y); y < rows && y + place.y < place.rows; y++) {
            for (let x = left; x < right; x++) {
                const from = y * columns + x;
                const to = (y + place.y) * this.columns + x + place.x;
                this.chars[to] = hidden && blinks[from] ? SPACE : chars[from];
                this.inks[to] = packed[colours[from] & 15];
                this.papers[to] = packed[colours[from] >> 4];
            }
        }
    }

    /** Exchanges the colours of some cells. @param {number} x @param {number} y @param {number} length */
    invert(x, y, length) {
        if (y < 0 || y >= this.rows) return;
        for (let i = Math.max(0, x); i < Math.min(this.columns, x + length); i++) {
            const at = y * this.columns + i;
            const ink = this.inks[at];
            this.inks[at] = this.papers[at];
            // Two equal colours would hide it.
            this.papers[at] = ink === this.inks[at] ? 0xffffff ^ ink : ink;
        }
    }

    /** The text of a line, for the tests. @param {number} y @param {string} chars */
    line(y, chars) {
        return Array.from(this.chars.subarray(y * this.columns, (y + 1) * this.columns), code => chars[code])
            .join("")
            .trimEnd();
    }
}
