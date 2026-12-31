// The bar that says which part of a page, or of a list, is on screen (E22).

/** @import { Screen } from "./screen.js" */

/** Colours of the shell, on black. */
const TRACK = 8;
const THUMB = 7;

/**
 * What a bar stands for: `total` lines or items, `room` of them on screen, after `at` others.
 * @typedef {{ total: number, room: number, at: number }} Part
 */

/**
 * The part of the bar that is full. It touches an end only when what is shown does.
 * @param {number} height Of the bar, 3 lines at least.
 * @param {Part} part
 */
export function thumb(height, { total, room, at }) {
    const most = total - room;
    const size = Math.max(1, Math.min(height - 2, Math.round((height * room) / total)));
    const free = height - size;
    if (at <= 0) return { top: 0, size };
    if (at >= most) return { top: free, size };
    return { top: Math.max(1, Math.min(free - 1, Math.round((at * free) / most))), size };
}

export class Bar {
    /** @private Where it was drawn last. @type {{ x: number, top: number, height: number, part: Part } | null} */
    place = null;
    /** @private The line of the full part that the mouse holds. @type {number | null} */
    grip = null;
    /** @private The last line of the mouse: as long as it stays there, nothing moves. */
    last = NaN;

    /**
     * Draws it in the last column, when there is more than the screen shows.
     * @param {Screen} screen @param {number} top @param {number} height @param {Part} part
     */
    draw(screen, top, height, part) {
        this.place = null;
        if (part.total <= part.room || height < 3) return;
        const x = screen.columns - 1;
        this.place = { x, top, height, part };
        const full = thumb(height, part);
        for (let y = 0; y < height; y++) {
            const on = y >= full.top && y < full.top + full.size;
            screen.write(x, top + y, on ? "█" : "░", on ? THUMB : TRACK);
        }
    }

    /** It is not on screen, or cannot be taken. */
    hide() {
        this.place = null;
    }

    /** The mouse takes it, beside the full part to bring it there. @param {number} x @param {number} y @returns {boolean} */
    down(x, y) {
        const { place } = this;
        if (!place || x !== place.x || y < place.top || y >= place.top + place.height) return false;
        const { top, size } = thumb(place.height, place.part);
        const line = y - place.top - top;
        const inside = line >= 0 && line < size;
        this.grip = inside ? line : Math.floor(size / 2);
        this.last = inside ? y : NaN;
        return true;
    }

    /** @param {number} y @returns {number | null} What comes first on screen, when the mouse holds the bar and has moved. */
    move(y) {
        const { place, grip } = this;
        if (!place || grip === null || y === this.last) return null;
        this.last = y;
        const { total, room } = place.part;
        const free = place.height - thumb(place.height, place.part).size;
        const line = Math.max(0, Math.min(free, y - place.top - grip));
        return Math.round((line * (total - room)) / free);
    }

    get held() {
        return this.grip !== null;
    }

    up() {
        this.grip = null;
    }
}
