// A page that is being played, with the line of the shell under it (E8 to E12).

import { CHARS } from "../engine/characters.js";
import { Engine, RATE, still } from "../engine/engine.js";
import { Mistake } from "../engine/mistake.js";
import { readPage, writePage } from "../engine/page.js";
import { Bar } from "./bar.js";
import { edit } from "./edit.js";

/** @import { Button, Request } from "../engine/engine.js" */
/** @import { Page } from "../engine/page.js" */
/** @import { Screen } from "./screen.js" */
/** @import { Device, Key, Source } from "./shell.js" */

/** After this time without a picture, in milliseconds, `t` waits (N3). */
const LONGEST_GAP = 1000;
/** How long a page that starts waits for the sound of the device, in milliseconds (C12). */
const LONGEST_OPENING = 10_000;
/** After this time, in milliseconds, the last line says what the page waits for. */
const SAY_OPENING = 500;
const OPENING = "opening the sound";
/** How often what a page keeps is saved (N57), and its file is looked at (T12), in milliseconds. */
const SAVE_EVERY = 300;
const LOOK_EVERY = 300;
/** How far ahead of the picture sound is computed, in ticks: a touch is heard within 0.2 seconds (T15). */
export const AHEAD = 800;
/** How long the bar stays over a page that leaves it no column, in milliseconds (E22). */
const BAR = 1000;
/** Beyond this difference, sound starts again from the picture. */
const LOST = 2400;

/** The keys of the buttons, by their place on a keyboard (E10). @type {Record<string, Button>} */
const BUTTONS = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    KeyX: "a",
    Space: "a",
    KeyZ: "b",
};

/** What nfox cannot show has to be named otherwise. @param {string} char */
const nameOf = char => `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`;

/** The text of a page as nfox writes it (F26 to F28). With a mistake, it stays as it is, to be corrected. @param {string} text */
export function tidy(text) {
    try {
        return writePage(readPage(text));
    } catch (error) {
        if (!(error instanceof Mistake)) throw error;
        return text;
    }
}

/** Where the name of the page that was handed to another one is kept (O3). @param {string} memory */
export const handedTo = memory => `file:${memory}`;

export class Play {
    /**
     * @param {Device} device
     * @param {Source} source
     * @param {string} query What the link says.
     */
    constructor(device, source, query) {
        this.device = device;
        this.source = source;
        this.query = query;
        this.soundOn = true;
        /** What the last line says, if there is something. */
        this.message = "";
        /** @type {Request[]} */
        this.requests = [];
        /** @type {Engine | null} */
        this.engine = null;
        /** @type {Page | null} */
        this.page = null;
        this.text = "";
        /** The name of the page that was last given to this one, or saved by it. @type {string | null} */
        this.given = null;
        this.seed = device.seed();
        /** @private In milliseconds. Under 0, `t` waits for the sound that was just given. */
        this.elapsed = 0;
        /** @private Whether `t` runs: it first waits for the sound of the device (C12). */
        this.begun = false;
        /** @private Since when it waits. @type {number | null} */
        this.waitsFrom = null;
        /** @private @type {number | null} When the last picture was made. */
        this.last = null;
        /** @private */
        this.heard = 0;
        /** @private */
        this.saveAt = 0;
        /** @private */
        this.lookAt = 0;
        /** @private What is saved. @type {string | null} */
        this.saved = null;
        /** Where the first cell of the page is on the screen. */
        this.offset = { x: 0, y: 0 };
        /** @private */
        this.view = { columns: 0, rows: 0 };
        /** @private The place chosen with Tab. @type {number | null} */
        this.focus = null;
        /** @private @type {{ x: number, y: number, moved: boolean, dragged: boolean } | null} */
        this.finger = null;
        /** @private */
        this.bar = new Bar();
        /** @private The first line on screen when the bar was drawn last, and until when it is over the page. */
        this.barAt = { y: NaN, until: 0 };
        /** @private The mistake that was told last. @type {Mistake | null} */
        this.told = null;
        /** @private */
        this.stamp = source.stamp?.();
        this.start();
    }

    get t() {
        return Math.floor((Math.max(0, this.elapsed) * RATE) / 1000);
    }

    /** Runs the text of the page. While it is edited, a mistake leaves the last good version (T12, J16). */
    start() {
        this.save(true);
        try {
            const text = this.source.read();
            const page = readPage(text);
            this.saved = this.device.store.memory(this.source.memory);
            const file = this.handed();
            const engine = new Engine(this.device.module, page, {
                date: this.device.date(),
                offset: this.device.offset,
                seed: this.seed,
                query: this.query,
                memory: this.saved,
                file,
                t: this.t,
            });
            const better = engine.opened || !this.engine;
            if (better) {
                this.engine = engine;
                this.page = page;
                this.text = text;
                this.given = file?.name ?? null;
                this.focus = null;
                this.heard = this.t;
            }
            this.told = engine.mistake;
            const missing = engine.missing();
            if (engine.mistake) this.tell(engine.mistake);
            else if (page.unknown.length > 0) this.message = `shown as ?: ${page.unknown.slice(0, 8).map(nameOf).join(" ")}`;
            else if (missing.length > 0) this.message = `not in the drawing: ${missing.map(key => JSON.stringify(key)).join(" ")}`;
            else this.message = "";
        } catch (error) {
            if (!(error instanceof Mistake)) throw error;
            this.told = error;
            this.tell(error);
        }
    }

    /** The person did something: what was told is read. A mistake stays. */
    seen() {
        if (!this.told) this.message = "";
    }

    /** Starts again from `t` = 0, with another seed (J5). */
    again() {
        this.save(true);
        this.rewind();
        this.last = null;
        this.seed = this.device.seed();
        this.engine = null;
        this.start();
    }

    /** Back to `t` = 0, which waits for the sound again. @private */
    rewind() {
        this.elapsed = 0;
        this.begun = false;
        this.waitsFrom = null;
    }

    /** Lets `t` run, as soon as the sound of the page would be heard from its first byte (C12). @param {number} now @private */
    begin(now) {
        const wait = this.isHeard ? (this.device.open?.() ?? 0) : 0;
        this.waitsFrom ??= now;
        if (wait === Infinity && now - this.waitsFrom < LONGEST_OPENING) {
            if (now - this.waitsFrom >= SAY_OPENING) this.message ||= OPENING;
            return;
        }
        if (this.message === OPENING) this.message = "";
        this.begun = true;
        this.elapsed = wait === Infinity ? 0 : -wait;
        this.last = this.device.now();
    }

    /** @param {Mistake} mistake @private */
    tell({ message, line }) {
        this.message = line ? `line ${line}: ${message}` : message;
    }

    /**
     * Saves what the page keeps, when it changed (N57).
     * @param {boolean} [now]
     */
    save(now = false) {
        const time = this.device.now();
        if (!this.engine || (!now && time < this.saveAt)) return;
        this.saveAt = time + SAVE_EVERY;
        const memory = this.engine.memory();
        if (!memory) return;
        if ("problem" in memory) {
            this.message = memory.problem;
            return;
        }
        if (memory.text === (this.saved ?? "{}")) return;
        this.saved = memory.text;
        if (!this.device.store.remember(this.source.memory, memory.text))
            this.message = "this device has no more room for what the page keeps";
    }

    /** The page of the device that this one had last, as it is now (N43). @private */
    handed() {
        const { store } = this.device;
        const name = store.memory(handedTo(this.source.memory));
        const text = name === null ? null : store.read(name);
        return name === null || text === null ? null : { name, text: tidy(text) };
    }

    /**
     * Gives another page to this one, and remembers it for the next time when it is a page of the device (E13).
     * @param {string} name @param {string} text @param {{ own: boolean, chosen: boolean }} how
     */
    hand(name, text, { own, chosen }) {
        const { store } = this.device;
        const key = handedTo(this.source.memory);
        this.given = name;
        // Without room for this name, the one before must not come back.
        if (!own || !store.remember(key, name)) store.remember(key, null);
        this.engine?.give(name, tidy(text), chosen);
    }

    /** Forgets what the page keeps, and starts it again (K3). */
    forget() {
        this.device.store.remember(handedTo(this.source.memory), null);
        this.device.store.remember(this.source.memory, null);
        this.engine = null;
        this.again();
    }

    /** The person leaves the page, or a question covers it: `t` waits. */
    pause() {
        this.save(true);
        this.last = null;
        if (this.elapsed <= 0) this.rewind();
        // What was computed ahead is over when the page goes on.
        this.heard = 0;
        this.finger = null;
        this.bar.up();
        this.engine?.up();
        this.release();
    }

    /** Lets go of all the buttons. */
    release() {
        for (const button of Object.values(BUTTONS)) this.engine?.press(button, false);
    }

    /** @param {Screen} screen What the page has of the screen, without the line of the shell. */
    draw(screen) {
        const now = this.device.now();
        if (this.begun && this.last !== null) this.elapsed += Math.min(now - this.last, LONGEST_GAP);
        this.last = now;
        if (now >= this.lookAt) {
            this.lookAt = now + LOOK_EVERY;
            const stamp = this.source.stamp?.();
            if (stamp !== this.stamp) {
                this.stamp = stamp;
                if (stamp !== null) this.start();
            }
        }
        const { engine } = this;
        this.view = { columns: screen.columns, rows: screen.rows };
        if (!engine) return;
        const { t } = this;
        if (Math.abs(engine.date - this.device.date()) > 1000) engine.setDate(this.device.date());
        const picture = engine.opened || !this.page ? engine.picture(t) : still(this.page);
        if (!this.begun) this.begin(now);
        if (this.begun) this.sound(t);
        this.save();
        this.requests.push(...engine.requests.splice(0));
        if (engine.mistake && engine.mistake !== this.told) {
            this.told = engine.mistake;
            this.tell(engine.mistake);
        }

        this.keepInside(picture.columns, picture.rows);
        const field = engine.field();
        if (field) this.keepSight(engine);
        screen.picture(picture, t, { ...this.offset, rows: this.view.rows });
        const target = this.focus === null ? null : engine.targets()[this.focus];
        if (target && target.y + this.offset.y < this.view.rows)
            screen.invert(target.x + this.offset.x, target.y + this.offset.y, target.length);
        this.drawBar(screen, picture, now);
    }

    /** Beside the page, or over its last column when it has just moved (E22). @param {Screen} screen @param {{ columns: number, rows: number }} page @param {number} now @private */
    drawBar(screen, { columns, rows }, now) {
        const { x, y } = this.offset;
        if (y !== this.barAt.y) this.barAt = { y, until: now + BAR };
        const beside = x + columns < screen.columns;
        if (beside || now < this.barAt.until) this.bar.draw(screen, 0, screen.rows, { total: rows, room: screen.rows, at: -y });
        // Over the page, what is touched is the page.
        if (!beside) this.bar.hide();
    }

    /** Whether the page has sound to play. @private */
    get isHeard() {
        return this.soundOn && this.engine?.hasSound === true && !this.engine.mistake;
    }

    /** @param {number} t @private */
    sound(t) {
        const { engine } = this;
        if (!engine || !this.isHeard) return;
        if (Math.abs(this.heard - t) > LOST || this.heard < t) this.heard = t;
        const length = t + AHEAD - this.heard;
        if (length <= 0) return;
        this.device.play(engine.sound(this.heard, length));
        this.heard += length;
    }

    /** Centres the page, or keeps the screen inside it. @param {number} columns @param {number} rows @private */
    keepInside(columns, rows) {
        /** @param {number} offset @param {number} size @param {number} room */
        const place = (offset, size, room) => (size <= room ? Math.floor((room - size) / 2) : Math.min(0, Math.max(room - size, offset)));
        this.offset = { x: place(this.offset.x, columns, this.view.columns), y: place(this.offset.y, rows, this.view.rows) };
    }

    /** Keeps in sight the line that was touched, when the keyboard came (N54). @param {Engine} engine @private */
    keepSight({ columns, rows }) {
        const y = this.touched + this.offset.y;
        if (y >= this.view.rows) this.offset.y -= y - this.view.rows + 1;
        else if (y < 0) this.offset.y -= y;
        this.keepInside(columns, rows);
    }
    /** @private The line of the last touch. */
    touched = 0;

    /** The buttons and keys that the page uses, for the last line (E9). */
    get keys() {
        const { engine } = this;
        if (!engine?.opened) return "";
        const used = engine.buttons();
        const cross = used.filter(button => button !== "a" && button !== "b").length > 0 ? "←↑↓→ " : "";
        return `${cross}${used.includes("a") ? "x " : ""}${used.includes("b") ? "z " : ""}`.trim();
    }

    /** @param {Key} key @returns {boolean} Whether the page took it. */
    key(key) {
        const { engine } = this;
        if (!engine) return false;
        const field = engine.field();
        if (field && key.down) {
            if (key.key === "Escape" || key.key === "Tab") engine.leave();
            else if (key.key === "Enter") engine.enter();
            else {
                const state = edit(field, key.key, key);
                if (state) engine.fill(state);
            }
            return true;
        }
        const button = BUTTONS[key.place ?? ""] ?? BUTTONS[key.key];
        if (button && !key.ctrl) {
            engine.press(button, key.down);
            // Without a button in the page, arrows scroll it.
            if (key.down && engine.buttons().length === 0) this.scroll(ARROWS[key.key]?.x ?? 0, ARROWS[key.key]?.y ?? 0);
            return true;
        }
        if (!key.down) return false;
        if (key.key === "Tab") {
            const { length } = engine.targets();
            if (length === 0) return true;
            this.focus = this.focus === null ? (key.shift ? length - 1 : 0) : (this.focus + (key.shift ? length - 1 : 1)) % length;
            const target = engine.targets()[this.focus];
            this.touched = target.y;
            this.keepSight(engine);
            return true;
        }
        if (key.key === "Enter" && this.focus !== null) {
            const target = engine.targets()[this.focus];
            if (target) this.touch(target.x, target.y);
            return true;
        }
        if (key.key === "PageDown" || key.key === "PageUp") {
            this.scroll(0, key.key === "PageDown" ? this.view.rows - 1 : 1 - this.view.rows);
            return true;
        }
        return false;
    }

    /** @param {string} text */
    type(text) {
        this.engine?.type(text);
    }

    /** @param {number} x @param {number} y In the page. @private */
    touch(x, y) {
        this.touched = y;
        this.engine?.touch(x, y);
    }

    /** @param {number} x @param {number} y On the screen. */
    down(x, y) {
        // A finger moves the page itself.
        if (!this.device.touch && this.bar.down(x, y)) return this.dragBar(y);
        this.focus = null;
        const dragged = this.engine?.down(x - this.offset.x, y - this.offset.y) ?? false;
        this.finger = { x, y, moved: false, dragged };
    }

    /** @param {number} y @private */
    dragBar(y) {
        const line = this.bar.move(y);
        if (line !== null) this.scroll(0, line + this.offset.y);
    }

    /** @param {number} x @param {number} y */
    move(x, y) {
        const { finger } = this;
        this.dragBar(y);
        if (!finger || (x === finger.x && y === finger.y)) return;
        if (finger.dragged) this.engine?.move(x - this.offset.x, y - this.offset.y);
        else {
            finger.moved = true;
            this.scroll(finger.x - x, finger.y - y);
        }
        finger.x = x;
        finger.y = y;
    }

    up() {
        const { finger } = this;
        this.finger = null;
        this.bar.up();
        if (!finger) return;
        if (finger.dragged) this.engine?.up();
        else if (!finger.moved) this.touch(finger.x - this.offset.x, finger.y - this.offset.y);
    }

    /** @param {number} columns @param {number} rows */
    scroll(columns, rows) {
        this.offset.x -= columns;
        this.offset.y -= rows;
        if (this.engine) this.keepInside(this.engine.columns, this.engine.rows);
    }

    /** What is selected in the field, to be copied. */
    get selected() {
        const field = this.engine?.field();
        return field ? field.text.slice(Math.min(field.caret, field.anchor), Math.max(field.caret, field.anchor)) : "";
    }

    /** The text on screen, line by line, for the tests. */
    get lines() {
        const { chars, columns, rows } = this.engine?.last ?? { chars: new Uint8Array(), columns: 0, rows: 0 };
        return Array.from({ length: rows }, (_, y) =>
            Array.from(chars.subarray(y * columns, (y + 1) * columns), code => CHARS[code])
                .join("")
                .trimEnd(),
        );
    }
}

/** @type {Record<string, { x: number, y: number }>} */
const ARROWS = { ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 } };
