// A list of things to choose from, over the whole screen: pages, the menu, questions.

import { Bar } from "./bar.js";
import { edit } from "./edit.js";

/** @import { Screen } from "./screen.js" */
/** @import { Key } from "./shell.js" */

/** Colours of the shell: the ink, plus 16 times the paper. */
export const TEXT = 7;
export const DIM = 8;
export const TITLE = 15;
export const CHOSEN = 0x70;

/**
 * @typedef {object} Item
 * @property {string} label
 * @property {string} [detail] On its right.
 * @property {boolean} [heading] It cannot be chosen.
 * @property {() => void} [run]
 */

/** How many columns lists and questions have, at most (E18). */
const WIDTH = 60;

/** The columns of lists and questions: in the middle, with at least one free on each side. @param {Screen} screen */
function column({ columns }) {
    const width = Math.min(WIDTH, columns - 2);
    return { left: Math.floor((columns - width) / 2), width };
}

/** Their first line: in the middle, or under a free line when they are too high. @param {Screen} screen @param {number} height */
const firstLine = ({ room }, height) => Math.max(1, Math.floor((room - height) / 2));

/** @param {string} text @param {number} width */
export const cut = (text, width) => ([...text].length > width ? `${[...text].slice(0, Math.max(0, width - 1)).join("")}»` : text);

/** Cuts a text in lines, between words. @param {string} text @param {number} width */
export function wrap(text, width) {
    const lines = [""];
    for (const word of text.split(" ")) {
        const last = lines[lines.length - 1];
        if (last !== "" && last.length + 1 + word.length > width) lines.push(word);
        else lines[lines.length - 1] = last === "" ? word : `${last} ${word}`;
    }
    return lines.flatMap(line => line.match(new RegExp(`.{1,${Math.max(1, width)}}`, "gu")) ?? [""]);
}

export class Choice {
    /**
     * @param {string} title
     * @param {Item[]} items
     * @param {() => void} back What Escape does.
     * @param {string} [text] Under the title.
     */
    constructor(title, items, back, text = "") {
        this.title = title;
        this.items = items;
        this.back = back;
        this.text = text;
        this.hint = "↑↓ choose  Enter ok  Esc back";
        this.chosen = Math.max(
            0,
            items.findIndex(item => !item.heading),
        );
        this.scroll = 0;
        /** The line of the first item on screen. */
        this.top = 0;
        /** The first column of the list, and how many it has. */
        this.left = 0;
        this.width = 0;
        /** @private How many items there is room for. */
        this.room = 1;
        /** The mouse can hold it. */
        this.bar = new Bar();
        /** @protected How many lines each item has. */
        this.step = 1;
    }

    /** @param {Item[]} items The same ones, or others: what is chosen stays chosen. */
    replace(items) {
        const label = this.items[this.chosen]?.label;
        this.items = items;
        const same = items.findIndex(item => !item.heading && item.label === label);
        this.chosen = same >= 0 ? same : Math.min(this.chosen, items.length - 1);
        if (this.items[this.chosen]?.heading) this.move(1);
    }

    /** How many lines are shown under the list. @protected */
    get below() {
        return 0;
    }

    /** @param {Screen} screen */
    draw(screen) {
        const { left, width } = column(screen);
        this.left = left;
        this.width = width;
        this.step = screen.step;
        const title = wrap(this.title, width);
        const text = this.text === "" ? [] : ["", ...wrap(this.text, width)];
        const list = (this.items.length - 1) * this.step + 1;
        let y = firstLine(screen, title.length + text.length + 1 + list + this.below);
        for (const line of title) screen.write(left, y++, line, TITLE);
        for (const line of text) screen.write(left, y++, line, TEXT);
        this.top = y + 1;
        this.room = Math.max(1, Math.floor((screen.room - this.top) / this.step));
        // The heading above what is chosen comes with it.
        const above = this.items[this.chosen - 1]?.heading ? this.chosen - 1 : this.chosen;
        this.scroll = Math.max(0, Math.min(above, Math.max(this.scroll, this.chosen - this.room + 1), this.items.length - this.room));
        for (let i = 0; i < this.room; i++) {
            const item = this.items[this.scroll + i];
            const y = this.top + i * this.step;
            if (!item) break;
            const detail = item.detail && width >= item.detail.length + 12 ? item.detail : "";
            const label = cut(item.label, width - detail.length - 1);
            if (item.heading) screen.write(left, y, label, DIM);
            else {
                const chosen = this.scroll + i === this.chosen;
                if (chosen) screen.write(left, y, " ".repeat(width), CHOSEN);
                screen.write(left + 1, y, label, chosen ? CHOSEN : TEXT);
                screen.write(left + width - detail.length, y, detail, chosen ? CHOSEN : DIM);
            }
        }
        this.bar.draw(screen, this.top, this.room * this.step, { total: this.items.length, room: this.room, at: this.scroll });
    }

    /** @param {number} by @private */
    move(by) {
        let to = this.chosen + by;
        while (this.items[to]?.heading) to += Math.sign(by);
        if (this.items[to]) this.chosen = to;
    }

    /** @param {Key} key */
    key({ key, shift }) {
        if (key === "ArrowUp" || (key === "Tab" && shift)) this.move(-1);
        else if (key === "ArrowDown" || key === "Tab") this.move(1);
        else if (key === "Home" || key === "PageUp" || key === "End" || key === "PageDown") {
            const down = key === "End" || key === "PageDown";
            const far = key === "Home" || key === "End" ? this.items.length : this.room;
            for (let i = 0; i < far; i++) this.move(down ? 1 : -1);
        } else if (key === "Enter") this.items[this.chosen]?.run?.();
        else if (key === "Escape") this.back();
    }

    /** @param {string} _text */
    type(_text) {}

    /** @param {number} x @param {number} y */
    touch(x, y) {
        // The column on each side counts: a finger is not precise.
        if (x < this.left - 1 || x > this.left + this.width) return;
        const line = Math.floor((y - this.top) / this.step);
        const at = line + this.scroll;
        if (line < 0 || line >= this.room || !this.items[at] || this.items[at].heading) return;
        this.chosen = at;
        this.items[at].run?.();
    }

    /** Moves the list under the finger, by whole items. @param {number} lines @returns {number} The lines that it moved by. */
    wheel(lines) {
        const by = Math.trunc(lines / this.step);
        const most = Math.max(0, this.items.length - this.room);
        this.scroll = Math.max(0, Math.min(most, this.scroll + by));
        while (this.chosen < this.scroll || this.items[this.chosen]?.heading) this.chosen++;
        while (this.chosen >= this.scroll + this.room || this.items[this.chosen]?.heading) this.chosen--;
        return by * this.step;
    }

    /** The mouse moves while it holds the bar. @param {number} y */
    dragBar(y) {
        const first = this.bar.move(y);
        if (first !== null) this.wheel((first - this.scroll) * this.step);
    }
}

/** A question whose answer is typed: a name or a password. */
export class Ask {
    /**
     * @param {string} title
     * @param {string} text
     * @param {(answer: string) => string | null | undefined} done It gives what is wrong with the answer, or nothing.
     * @param {() => void} back
     * @param {{ secret?: boolean, note?: string }} [options]
     */
    constructor(title, text, done, back, { secret = false, note = "" } = {}) {
        this.title = title;
        this.state = { text, caret: text.length, anchor: 0 };
        this.done = done;
        this.back = back;
        this.secret = secret;
        this.note = note;
        this.wrong = "";
        this.hint = "Enter ok  Esc back";
    }

    /** @param {Screen} screen */
    draw(screen) {
        const { left, width } = column(screen);
        const title = wrap(this.title, width);
        const note = this.note ? ["", ...wrap(this.note, width)] : [];
        // What is wrong comes under the rest, that does not move.
        let y = firstLine(screen, title.length + note.length + 2);
        for (const line of title) screen.write(left, y++, line, TITLE);
        for (const line of note) screen.write(left, y++, line, TEXT);
        y++;
        const { text, caret, anchor } = this.state;
        const shown = this.secret ? "*".repeat(text.length) : text;
        const start = Math.max(0, caret - width + 1);
        screen.write(left, y, shown.slice(start, start + width).padEnd(width), 0x17);
        const first = Math.min(caret, anchor);
        const length = Math.abs(caret - anchor) || 1;
        screen.invert(left + Math.max(0, first - start), y, Math.min(length, width));
        for (const line of wrap(this.wrong, width)) screen.write(left, ++y + 1, line, 12);
    }

    /** @param {Key} key */
    key(key) {
        if (key.key === "Enter") this.wrong = this.done(this.state.text) ?? "";
        else if (key.key === "Escape") this.back();
        else this.state = edit(this.state, key.key, key) ?? this.state;
    }

    /** @param {string} text */
    type(text) {
        const { text: before, caret, anchor } = this.state;
        const first = Math.min(caret, anchor);
        const typed = text.replace(/[\n\t]/g, " ");
        this.state = {
            text: before.slice(0, first) + typed + before.slice(Math.max(caret, anchor)),
            caret: first + typed.length,
            anchor: first + typed.length,
        };
    }

    touch() {}
    wheel() {
        return 0;
    }
}
