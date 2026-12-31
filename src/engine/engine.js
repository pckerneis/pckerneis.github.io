// Plays a page: runs its code in QuickJS, and gives its pictures, its sound, and what it asks for.
// It knows nothing of the browser nor of the terminal: both call it in the same way (T1, T4).

import { MAX_QUERY, MAX_WEB, readAddress, readQuery, readWeb } from "./address.js";
import { CHARS, codeOf, toCharacters } from "./characters.js";
import { VGA } from "./colours.js";
import { Mistake } from "./mistake.js";
import { prelude } from "./prelude.js";
import { Broken, QuickJS, Thrown } from "./quickjs.js";

/** @import { Page } from "./page.js" */

/** Ticks of `t` in a second (N3). */
export const RATE = 8000;
/** What a page has (J14), in bytes. */
const MEMORY = 32 * 1024 * 1024;
const STACK = 256 * 1024;
/** The time a page has (J15), in milliseconds. */
const CODE_TIME = 500;
const CODE_TIME_PER_CHARACTER = 1 / 1000;
const CALL_TIME = 200;
/** When steps are late, how long they take from one picture before they wait for the next one (N28). */
const STEPS_TIME = 50;
/** How much a page keeps (Q9), in characters. */
export const MAX_MEMORY = 16000;
/** The largest block of sound. */
const SOUND_BLOCK = 8192;
/** The longest text of a field (N52). */
const MAX_FIELD = 100000;

/** @typedef {"up" | "down" | "left" | "right" | "a" | "b"} Button */

/**
 * @typedef {object} Start What a page starts from (T5). The same start and the same gestures give the same page.
 * @property {number} date In milliseconds.
 * @property {(date: number) => number} offset How many minutes local time is ahead of UTC.
 * @property {number} seed A whole number of 32 bits, for `Math.random`.
 * @property {string} [query] What the link says, after its `?`.
 * @property {string | null} [memory] What the page kept, as JSON.
 * @property {{ name: string, text: string } | null} [file] The page that was handed to it before (N43).
 * @property {number} [t] Above 0 when the page is being edited, and goes on (N4).
 * @property {() => number} [clock] The clock of the device, in milliseconds, for the limits of J15.
 */

/**
 * @typedef {object} Picture
 * @property {number} columns
 * @property {number} rows
 * @property {Uint8Array} chars The code of the character of each cell.
 * @property {Uint8Array} colours The ink of each cell, plus 16 times its paper.
 * @property {Uint8Array} blinks 1 for the cells that blink (C9).
 * @property {Uint8Array} palette Red, green and blue of the sixteen colours, from 0 to 63.
 */

/**
 * @typedef {{ kind: "go", address: string }
 *     | { kind: "web", address: string }
 *     | { kind: "open" }
 *     | { kind: "save", text: string }
 *     | { kind: "notice", message: string }} Request What a page asks of the shell, or what the person has to be told.
 */

/** @typedef {{ text: string, caret: number, anchor: number, lines: boolean }} Field */

/**
 * The drawing of a page alone, in the colours of its maps, when its code does not run (J16).
 * @param {Page} page
 * @returns {Picture}
 */
export function still({ lines, columns, rows, colours }) {
    const chars = new Uint8Array(columns * rows).fill(32);
    lines.forEach((line, y) => {
        for (let x = 0; x < line.length; x++) chars[y * columns + x] = codeOf(line[x]);
    });
    return { columns, rows, chars, colours, blinks: new Uint8Array(columns * rows), palette: Uint8Array.from(VGA.flat()) };
}

export class Engine {
    /**
     * Opens a page and runs its code. When there is a mistake in it, `mistake` says so and the page does not play.
     * @param {WebAssembly.Module} module QuickJS.
     * @param {Page} page
     * @param {Start} start
     */
    constructor(module, page, start) {
        /** @type {Mistake | null} What stopped the page. It then keeps its last picture. */
        this.mistake = null;
        /** @type {Request[]} The shell takes them away once it has seen them. */
        this.requests = [];
        this.hasSound = false;
        this.columns = page.columns;
        this.rows = page.rows;
        /** The time of the last picture. */
        this.t = start.t ?? 0;
        this.last = still(page);
        /** @private */
        this.clock = start.clock ?? (() => performance.now());
        /** @private */
        this.deadline = Infinity;
        /** @private The date that goes with `t` = 0. */
        this.origin = start.date - (this.t * 1000) / RATE;
        /** @private @type {ReturnType<QuickJS["share"]> | null} */
        this.told = null;
        /** @private @type {{ x: number, y: number, key: string } | null} */
        this.finger = null;

        /** @private Whether the engine was stopped because it took too long. */
        this.late = false;
        /** @private Whether the page asked something of `file`. */
        this.asked = false;

        /** @private */
        this.js = new QuickJS(
            module,
            {
                date: () => this.origin + (this.tell()[0] * 1000) / RATE,
                offset: start.offset,
                mustStop: () => {
                    this.late = this.clock() > this.deadline;
                    return this.late;
                },
            },
            { memory: MEMORY, stack: STACK },
        );
        /** @private @type {Map<string, number>} The functions that `prelude` gave. */
        this.functions = new Map();

        this.attempt(() => {
            this.prepare(page, start);
            this.deadline = this.clock() + CODE_TIME + page.script.length * CODE_TIME_PER_CHARACTER;
            this.js.release(this.js.evaluate(page.script, "page"));
            this.js.runJobs();
            const [columns, rows, hasSound] = JSON.parse(this.text("ready"));
            this.columns = columns;
            this.rows = rows;
            this.hasSound = hasSound;
            this.output = this.js.share(4 * columns * rows + 48);
            this.sounds = this.js.share(SOUND_BLOCK);
            this.js.release(this.invoke("draw", this.output));
        });
        this.opened = this.mistake === null;
    }

    /**
     * @param {Page} page
     * @param {Start} start
     * @private
     */
    prepare({ lines, columns, rows, colours }, start) {
        const setup = {
            drawing: Array.from({ length: rows }, (_, y) => (lines[y] ?? "").padEnd(columns)),
            colours: Array.from(colours, colour => colour.toString(16).padStart(2, "0")).join(""),
            chars: CHARS,
            vga: VGA.flat(),
            seed: start.seed | 0,
            t: this.t,
            query: readQuery(start.query ?? ""),
            memory: start.memory ?? "{}",
            file: start.file ?? { name: null, text: null },
        };
        this.told = this.js.share(24);
        const json = this.js.text(JSON.stringify(setup));
        const make = this.js.evaluate(`(${prelude})`, "nfox");
        const functions = this.js.call(make, [json, this.told.value]);
        for (const value of [json, make]) this.js.release(value);
        /** @private */
        this.object = functions;
    }

    /**
     * Calls a function of `prelude`.
     * @param {string} name
     * @param {...(number | string | { value: number })} args Numbers and texts are given as they are.
     * @private
     */
    invoke(name, ...args) {
        let func = this.functions.get(name);
        if (func === undefined) {
            func = this.js.property(this.object ?? 0, name);
            this.functions.set(name, func);
        }
        const values = args.map(arg => (typeof arg === "number" ? this.js.number(arg) : typeof arg === "string" ? this.js.text(arg) : arg));
        try {
            return this.js.call(
                func,
                values.map(value => (typeof value === "number" ? value : value.value)),
            );
        } finally {
            for (const value of values) if (typeof value === "number") this.js.release(value);
        }
    }

    /** @param {string} name @param {...(number | string | { value: number })} args @private */
    text(name, ...args) {
        const value = this.invoke(name, ...args);
        const text = this.js.readText(value);
        this.js.release(value);
        return text;
    }

    /**
     * Does something with the page. A mistake stops it, for good (J16).
     * @template T
     * @param {() => T} run
     * @returns {T | undefined}
     * @private
     */
    attempt(run) {
        if (this.mistake) return undefined;
        this.deadline = this.clock() + CALL_TIME;
        try {
            return run();
        } catch (error) {
            this.mistake = this.explain(error);
            return undefined;
        } finally {
            this.deadline = Infinity;
        }
    }

    /** @param {unknown} error @private */
    explain(error) {
        if (error instanceof Mistake) return error;
        if (this.late) return new Mistake("the page takes too long");
        if (error instanceof Broken) return new Mistake("the page asks too much of nfox");
        if (!(error instanceof Thrown)) throw error;
        this.deadline = this.clock() + CALL_TIME;
        try {
            const { message, line } = JSON.parse(this.text("describe", error));
            return new Mistake(message, line || null);
        } catch {
            return new Mistake("the page asks too much of nfox");
        }
    }

    /**
     * What follows each call of a function of the page: what waited for a promise goes on (J10), and a mistake there
     * stops the page (J11).
     * @private
     */
    settle() {
        this.js.runJobs();
        const [, rejected, asked] = this.tell();
        if (rejected) throw new Thrown(this.invoke("rejection"));
        this.asked ||= asked !== 0;
    }

    /** What `prelude` tells between two calls. @private */
    tell() {
        if (!this.told) return [this.t, 0, 0];
        const { buffer, byteOffset } = this.told.bytes();
        const view = new DataView(buffer, byteOffset);
        return [0, 8, 16].map(at => view.getFloat64(at, true));
    }

    /**
     * Makes the picture of a moment. When the page is stopped, it is the last one.
     * @param {number} t It never goes back.
     * @returns {Picture}
     */
    picture(t) {
        const now = Math.max(this.t, Math.floor(t));
        this.attempt(() => {
            this.t = now;
            const { output } = this;
            if (!output) return;
            const enough = this.clock() + STEPS_TIME;
            for (;;) {
                const step = this.invoke("step", now);
                const more = this.js.readNumber(step) === 1;
                this.js.release(step);
                if (!more) break;
                this.settle();
                if (this.clock() > enough) break;
            }
            this.js.release(this.invoke("picture", now));
            this.settle();
            const bytes = output.bytes();
            const size = this.columns * this.rows;
            /** @param {number} i */
            const plane = i => bytes.slice(i * size, (i + 1) * size);
            this.last = {
                columns: this.columns,
                rows: this.rows,
                chars: plane(0),
                colours: plane(1),
                blinks: plane(2),
                palette: bytes.slice(4 * size, 4 * size + 48),
            };
            if (this.asked) {
                this.asked = false;
                this.requests.push(JSON.parse(this.text("demand")));
            }
        });
        return this.last;
    }

    /**
     * Computes sound, ahead of the picture (N31).
     * @param {number} from The time of the first byte.
     * @param {number} length
     * @returns {Uint8Array} Silence when the page has no sound, or is stopped.
     */
    sound(from, length) {
        const result = new Uint8Array(length).fill(128);
        if (!this.hasSound) return result;
        for (let done = 0; done < length && !this.mistake; done += SOUND_BLOCK) {
            this.attempt(() => {
                if (!this.sounds) return;
                const size = Math.min(SOUND_BLOCK, length - done);
                this.js.release(this.invoke("sound", this.sounds, from + done, size));
                this.settle();
                result.set(this.sounds.bytes().subarray(0, size), done);
            });
        }
        return result;
    }

    /** The date of the page, in milliseconds. */
    get date() {
        return this.origin + (this.t * 1000) / RATE;
    }

    /**
     * Follows the date of the device, after it slept or when its clock was set (J3).
     * @param {number} date The date now.
     */
    setDate(date) {
        this.origin = date - (this.t * 1000) / RATE;
    }

    /** @param {string} json The address that a touch gave, or nothing. @private */
    go(json) {
        if (json === "") return;
        const address = JSON.parse(json);
        if (!address.startsWith("/")) {
            const web = readWeb(address);
            if (web) this.requests.push({ kind: "web", address: web });
            else this.requests.push({ kind: "notice", message: `not a web address of ${MAX_WEB} characters at most: ${address}` });
            return;
        }
        const parts = readAddress(address);
        if (parts && parts.query.length > MAX_QUERY)
            this.requests.push({ kind: "notice", message: `this link says more than ${MAX_QUERY} characters: it does not open` });
        else this.requests.push({ kind: "go", address });
    }

    /**
     * A press that was let go on a cell, without going over the page.
     * @param {number} x
     * @param {number} y
     */
    touch(x, y) {
        this.attempt(() => {
            this.go(this.text("touch", this.t, x, y));
            this.settle();
        });
    }

    /**
     * A finger lands.
     * @param {number} x
     * @param {number} y
     * @returns {boolean} Whether `drag` takes it. If not, it can scroll the page, or be a touch (N26).
     */
    down(x, y) {
        this.attempt(() => {
            const takes = this.invoke("takes", x, y);
            const taken = this.js.readNumber(takes) === 1;
            this.js.release(takes);
            if (taken) this.finger = { x, y, key: this.text("drag", this.t, x, y, "", 1) };
            this.settle();
        });
        return this.finger !== null;
    }

    /**
     * The finger that `drag` took goes to a cell, in a straight line (N25).
     * @param {number} x
     * @param {number} y
     */
    move(x, y) {
        const { finger } = this;
        if (!finger) return;
        this.attempt(() => {
            const from = { ...finger };
            const steps = Math.max(Math.abs(x - from.x), Math.abs(y - from.y));
            for (let i = 1; i <= steps; i++) {
                finger.x = from.x + Math.round(((x - from.x) * i) / steps);
                finger.y = from.y + Math.round(((y - from.y) * i) / steps);
                if (finger.x < 0 || finger.y < 0 || finger.x >= this.columns || finger.y >= this.rows) continue;
                this.text("drag", this.t, finger.x, finger.y, finger.key, 0);
                this.settle();
            }
        });
    }

    /** The finger that `drag` took leaves. */
    up() {
        this.finger = null;
    }

    /**
     * @param {Button} button
     * @param {boolean} down
     */
    press(button, down) {
        this.attempt(() => this.js.release(this.invoke("press", button, down ? 1 : 0)));
    }

    /**
     * The buttons that the page has read (N34).
     * @returns {Button[]}
     */
    buttons() {
        return this.attempt(() => JSON.parse(this.text("used"))) ?? [];
    }

    /**
     * The keys that are not in the drawing (N11).
     * @returns {string[]}
     */
    missing() {
        return this.attempt(() => JSON.parse(this.text("missing"))) ?? [];
    }

    /**
     * What can be touched, in the order of the drawing (E11).
     * @returns {{ key: string, x: number, y: number, length: number }[]}
     */
    targets() {
        return this.attempt(() => JSON.parse(this.text("targets"))) ?? [];
    }

    /**
     * The field that is being filled, as the page left it.
     * @returns {Field | null}
     */
    field() {
        return this.attempt(() => JSON.parse(this.text("field") || "null")) ?? null;
    }

    /**
     * Changes the field that is being filled.
     * @param {{ text: string, caret: number, anchor: number }} state
     */
    fill({ text, caret, anchor }) {
        this.attempt(() => this.js.release(this.invoke("fill", JSON.stringify({ text, caret, anchor }))));
    }

    /**
     * Types or pastes a text in place of what is selected (N51).
     * @param {string} text
     */
    type(text) {
        const field = this.field();
        if (!field) return;
        const start = Math.min(field.caret, field.anchor);
        const end = Math.max(field.caret, field.anchor);
        const lines = text.replace(/\r\n?/g, "\n").replaceAll("\t", "    ");
        const typed = toCharacters(field.lines ? lines : lines.replaceAll("\n", " "), true);
        // What is beyond the end is left out of what is typed, and not of what was there (N52).
        const room = Math.max(0, MAX_FIELD - (field.text.length - (end - start)));
        const kept = typed.slice(0, room);
        const caret = start + kept.length;
        this.fill({ text: field.text.slice(0, start) + kept + field.text.slice(end), caret, anchor: caret });
    }

    /** The key Enter, in a field (N47). */
    enter() {
        const field = this.field();
        if (!field) return;
        if (field.lines) this.type("\n");
        else
            this.attempt(() => {
                this.go(this.text("enter", this.t));
                this.settle();
            });
    }

    /** Puts the keyboard away (N50). */
    leave() {
        this.attempt(() => this.js.release(this.invoke("leave")));
    }

    /**
     * Gives the page that the person chose to a tool (N42), or the one that it asked to save and that was saved (N43).
     * @param {string} name
     * @param {string} text Written by `writePage`.
     * @param {boolean} chosen
     */
    give(name, text, chosen) {
        this.attempt(() => {
            this.js.release(this.invoke("give", this.t, JSON.stringify({ name, text }), chosen ? 1 : 0));
            this.settle();
        });
    }

    /**
     * What the page wants to keep (N56), or why it cannot be saved (N58). What was saved before then stays.
     * @returns {{ text: string } | { problem: string } | null} Nothing when the page is stopped.
     */
    memory() {
        const kept = this.attempt(() => JSON.parse(this.text("memory"))) ?? null;
        if (kept?.text !== undefined && kept.text.length > MAX_MEMORY)
            return { problem: `memory has ${kept.text.length} characters, and ${MAX_MEMORY} at most are kept` };
        return kept;
    }
}
