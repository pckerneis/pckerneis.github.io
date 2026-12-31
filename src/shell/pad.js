// The buttons drawn on a touch screen (E10).

/** @import { Button } from "../engine/engine.js" */
/** @import { Screen } from "./screen.js" */

/** Where each button is, in buttons from the top left corner of the pad. The cross is on the left, and A and B are on the
 * right: their places count from there. @type {[Button, string, number, number][]} */
const PLACES = [
    ["up", "↑", 1, 0],
    ["left", "←", 0, 1],
    ["right", "→", 2, 1],
    ["down", "↓", 1, 2],
    ["b", "B", -2, 1.5],
    ["a", "A", -1, 0.5],
];
const FRAME = 8;
const LETTER = 15;
const HELD = 0x70;

export class Pad {
    /**
     * @param {{ columns: number, rows: number }} button The size of a button, in cells.
     * @param {number} top The first line of the pad.
     * @param {number} columns How wide the screen is.
     * @param {Button[]} used The buttons that the page has read.
     */
    constructor(button, top, columns, used) {
        this.button = button;
        this.top = top;
        this.columns = columns;
        this.used = used;
    }

    /** The first cell of a button. @param {number} x @param {number} y @private */
    corner(x, y) {
        const { button, columns, top } = this;
        return { x: x < 0 ? columns + x * button.columns : x * button.columns, y: top + Math.floor(y * button.rows) };
    }

    /** @param {Screen} screen @param {Set<Button>} held */
    draw(screen, held) {
        const { columns, rows } = this.button;
        for (const [name, letter, x, y] of PLACES) {
            if (!this.used.includes(name)) continue;
            const at = this.corner(x, y);
            const [frame, ink] = held.has(name) ? [HELD, HELD] : [FRAME, LETTER];
            const line = "─".repeat(columns - 2);
            screen.write(at.x, at.y, `┌${line}┐`, frame);
            for (let i = 1; i < rows - 1; i++) screen.write(at.x, at.y + i, `│${" ".repeat(columns - 2)}│`, frame);
            screen.write(at.x, at.y + rows - 1, `└${line}┘`, frame);
            screen.write(at.x + Math.floor((columns - 1) / 2), at.y + Math.floor((rows - 1) / 2), letter, ink);
        }
    }

    /**
     * The buttons under a finger: two of the cross when it is between them. A finger seldom falls exactly on a button.
     * @param {number} x @param {number} y
     * @returns {Button[] | null} Nothing at all when the finger is not on the pad.
     */
    at(x, y) {
        const { columns, rows } = this.button;
        if (y < this.top) return null;
        /** @type {Button[]} */
        const found = [];
        if (x < 3 * columns + columns / 2 && this.used.some(name => name !== "a" && name !== "b")) {
            const across = (x + 0.5) / columns - 1.5;
            const down = (y + 0.5 - this.top) / rows - 1.5;
            const [wide, high] = [Math.abs(across), Math.abs(down)];
            if (Math.max(wide, high) < 0.3) return found;
            if (wide > high / 2) found.push(across < 0 ? "left" : "right");
            if (high > wide / 2) found.push(down < 0 ? "up" : "down");
            const known = found.filter(name => this.used.includes(name));
            return known;
        }
        let nearest = 1.2;
        for (const [name, , px, py] of PLACES) {
            if ((name !== "a" && name !== "b") || !this.used.includes(name)) continue;
            const at = this.corner(px, py);
            const far = Math.hypot((x + 0.5 - at.x) / columns - 0.5, (y + 0.5 - at.y) / rows - 0.5);
            if (far >= nearest) continue;
            nearest = far;
            found[0] = name;
        }
        return found.length > 0 ? found : null;
    }
}
