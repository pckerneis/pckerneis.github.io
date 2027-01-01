// The shell: it lists pages, plays them, asks the person, and keeps their pages (spec/shell.md). The site and the
// terminal give it a device, tell it what the person does, and draw the screen that it gives.

import { readAddress } from "../engine/address.js";
import { Ask, CHOSEN, Choice, cut } from "./choice.js";
import { kindOfLink, LONG_LINK, MAX_LINK, makeLink, readLink } from "./link.js";
import { freeName, wrongName } from "./names.js";
import { Pad } from "./pad.js";
import { handedTo, Play, tidy } from "./play.js";
import { Screen } from "./screen.js";

/** @import { Button } from "../engine/engine.js" */
/** @import { Item } from "./choice.js" */

/**
 * @typedef {object} Store The pages of the device, and what pages keep.
 * @property {() => { name: string, changed: number }[]} list
 * @property {(name: string) => string | null} read
 * @property {(name: string, text: string) => boolean} write Whether there was room.
 * @property {(name: string) => boolean} has
 * @property {(name: string, to: string) => void} rename With what it keeps (N59).
 * @property {(name: string) => void} remove With what it keeps.
 * @property {(name: string) => number | null} stamp It changes when the page does.
 * @property {(key: string) => string | null} memory
 * @property {(key: string, text: string | null) => boolean} remember Nothing forgets it.
 *
 * @typedef {object} Grid
 * @property {number} columns
 * @property {number} rows
 * @property {{ beside: boolean, columns: number, rows: number }} [pad] Where the buttons go, under the page or on both sides
 *     of it, and the size of one, in cells.
 *
 * @typedef {object} Device
 * @property {WebAssembly.Module} module QuickJS.
 * @property {Store} store
 * @property {{ name: string, text: string }[]} examples Their text changes in the preview of a site (T20).
 * @property {(pad: boolean) => Grid} grid How many cells the screen has. With `pad`, there is to be room for buttons.
 * @property {boolean} [touch] Whether the person uses fingers.
 * @property {() => number} now A clock that never goes back, in milliseconds.
 * @property {() => number} date
 * @property {(date: number) => number} offset
 * @property {() => number} seed
 * @property {(text: string) => Promise<boolean>} copy
 * @property {(address: string) => Promise<boolean>} visit Opens a web address in the browser, and says whether it could (E20).
 * @property {(bytes: Uint8Array) => void} play Sound, one block after the other.
 * @property {() => number} [open] Opens the sound for a page that starts (C12). It gives how long `t` has to wait once the
 * first block is played, in milliseconds, or `Infinity` while what is played would be lost.
 * @property {string} [home] The page that a site of one's own opens on (E19), among the examples.
 * @property {string[]} notes What this device cannot do (T10).
 * @property {(() => void) | null} quit
 *
 * @typedef {object} Source Where a page comes from.
 * @property {"own" | "example" | "link" | "file" | "none"} kind
 * @property {string} name
 * @property {string} memory The name under which it keeps things.
 * @property {() => string} read
 * @property {() => number | string | null} [stamp]
 *
 * @typedef {object} Key
 * @property {string} key As browsers name it: `ArrowUp`, `Enter`, `a`…
 * @property {string} [place] As browsers name it: `KeyX`…
 * @property {boolean} down
 * @property {boolean} [shift]
 * @property {boolean} [ctrl]
 */

/** How many pages Escape goes back to, at most. */
const MAX_HISTORY = 10;

const NOTHING = `/* nfox 1 */
/* drawing



               nothing here

*/`;

export class Shell {
    /** @param {Device} device */
    constructor(device) {
        this.device = device;
        /** @type {Play | null} */
        this.play = null;
        /** @private The pages that Escape goes back to, as they were left. @type {Play[]} */
        this.history = [];
        /** @private @type {(Choice | Ask)[]} */
        this.questions = [];
        /** What the last line says over the list or a question. */
        this.message = device.notes.join("  ");
        this.list = new Choice("nfox", [], () => device.quit?.());
        /** @private Where the page is on the screen. */
        this.area = { x: 0, columns: 0, rows: 0 };
        /** @private @type {Pad | null} */
        this.pad = null;
        /** @private The buttons under each finger. @type {Map<number, Button[]>} */
        this.fingers = new Map();
        /** @private @type {{ x: number, y: number, moved: boolean } | null} */
        this.pressed = null;
        /** @private The finger that is on the page, and not on a button. */
        this.pointer = 0;
        this.refresh();
    }

    /** Whether the list of pages is on screen, and nothing over it. */
    get isHome() {
        return this.question === this.list;
    }

    /** Whether nothing was opened yet: going back from there leaves nfox. */
    get isStart() {
        const { source } = this.play ?? {};
        const atHome = source?.kind === "example" && source.name === this.device.home;
        return this.isHome || (atHome && this.history.length === 0 && this.questions.length === 0);
    }

    /** Opens the page that a site starts on, if it has one (E19). */
    start() {
        const home = this.device.examples.find(({ name }) => name === this.device.home);
        if (home) this.open(this.example(home));
    }

    /** @private */
    refresh() {
        const own = this.device.store.list().sort((a, b) => b.changed - a.changed || (a.name < b.name ? -1 : 1));
        /** @type {Item[]} */
        const items = [];
        if (own.length > 0) items.push({ label: "on this device", heading: true });
        for (const { name, changed } of own)
            items.push({ label: name, detail: new Date(changed).toISOString().slice(0, 10), run: () => this.openOwn(name) });
        items.push({ label: this.device.home ? "on this site" : "examples", heading: true });
        for (const example of this.device.examples) items.push({ label: example.name, run: () => this.open(this.example(example)) });
        this.list.replace(items);
    }

    /** What is on screen, and gets the keys. @private */
    get question() {
        return this.questions.at(-1) ?? (this.play ? null : this.list);
    }

    // Opening pages

    /** @param {string} name @returns {Source} @private */
    own(name) {
        const { store } = this.device;
        return { kind: "own", name, memory: `page:${name}`, read: () => store.read(name) ?? "", stamp: () => store.stamp(name) };
    }

    /** @param {{ name: string, text: string }} example @returns {Source} @private */
    example(example) {
        const { name } = example;
        return { kind: "example", name, memory: `example:${name}`, read: () => example.text, stamp: () => example.text };
    }

    /** @param {string} name @param {string} [query] */
    openOwn(name, query = "") {
        this.open(this.own(name), query);
    }

    /**
     * @param {Source} source
     * @param {string} [query]
     */
    open(source, query = "") {
        if (this.play) {
            this.play.pause();
            this.history.push(this.play);
            // Each one keeps an engine.
            if (this.history.length > MAX_HISTORY) this.history.shift();
        }
        this.questions = [];
        this.message = "";
        this.play = new Play(this.device, source, query);
    }

    /** Opens an address (P15). @param {string} address @private */
    go(address) {
        const parts = readAddress(address);
        const example = this.device.examples.find(({ name }) => name === parts?.name);
        if (parts && !parts.user && this.device.store.has(parts.name)) this.openOwn(parts.name, parts.query);
        else if (parts && !parts.user && example) this.open(this.example(example), parts.query);
        else this.open({ kind: "none", name: cut(parts ? address.split("?")[0] : address, 40), memory: "", read: () => NOTHING });
    }

    /** Opens a share link (E15). @param {string} link */
    async openLink(link) {
        const kind = kindOfLink(link);
        /** @param {{ name: string, text: string }} page */
        const open = async ({ name, text }) => {
            const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
            const memory = `link:${Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("")}`;
            this.open({ kind: "link", name, memory, read: () => text });
        };
        if (kind === "locked") {
            const ask = new Ask(
                "This page has a password",
                "",
                password => {
                    ask.wrong = "";
                    this.message = "opening…";
                    readLink(link, password).then(page => {
                        this.message = "";
                        if (page) return open(page);
                        ask.wrong = "this password does not open it";
                    }, this.failed);
                    return "";
                },
                () => this.close(),
                { secret: true },
            );
            this.questions.push(ask);
            return;
        }
        const page = kind && (await readLink(link));
        if (page) await open(page);
        else this.message = "this link cannot be read";
    }

    /** @private */
    failed = () => {
        this.message = "nfox could not do that";
    };

    /** Escape: closes a question, or goes back to the page before, then to the list. */
    back() {
        if (this.questions.length > 0) return this.close();
        this.play?.pause();
        this.play = null;
        this.play = this.history.pop() ?? null;
        if (!this.play) this.refresh();
    }

    /** Closes a question. @private */
    close() {
        this.questions.pop();
        this.message = "";
    }

    /** @param {Choice | Ask} question @private */
    ask(question) {
        this.play?.pause();
        this.fingers.clear();
        this.message = "";
        this.questions.push(question);
    }

    // The menu (E12)

    menu() {
        const { play, device } = this;
        if (!play || this.questions.length > 0) return;
        const { source } = play;
        const back = () => this.close();
        /** @param {string} label @param {() => void} run @returns {Item} */
        const item = (label, run) => ({ label, run });
        /** @param {() => void} run */
        const then = run => () => {
            this.close();
            run();
        };
        const items = [item("go on", back)];
        if (play.engine?.hasSound)
            items.push(
                item(
                    play.soundOn ? "turn the sound off" : "turn the sound on",
                    then(() => {
                        play.soundOn = !play.soundOn;
                    }),
                ),
            );
        items.push(
            item(
                "start again",
                then(() => play.again()),
            ),
        );
        if (source.kind !== "none") {
            items.push(item("share a link", () => this.share(false)));
            items.push(item("share a link with a password", () => this.share(true)));
            items.push(item("remix: make my own copy", () => this.remix()));
            if (source.kind === "own") items.push(item("rename", () => this.rename()));
            if (source.kind === "own") items.push(item("delete", () => this.remove()));
            items.push(
                item(
                    "copy its text",
                    then(() => {
                        device.copy(source.read()).then(done => {
                            play.message = done ? "its text is copied" : "this device does not let nfox copy";
                        }, this.failed);
                    }),
                ),
            );
            items.push(
                item("make it forget what it keeps", () =>
                    this.confirm(
                        "Make this page forget what it keeps?",
                        "forget",
                        then(() => {
                            this.close();
                            play.forget();
                        }),
                    ),
                ),
            );
        }
        items.push(
            item(
                "leave this page",
                then(() => this.back()),
            ),
        );
        this.ask(new Choice(source.name, items, back));
    }

    /** @param {string} title @param {string} yes @param {() => void} run @param {string} [text] @private */
    confirm(title, yes, run, text) {
        const back = () => this.close();
        this.ask(
            new Choice(
                title,
                [
                    { label: "no, go back", run: back },
                    { label: `yes, ${yes}`, run },
                ],
                back,
                text,
            ),
        );
    }

    /**
     * Asks for a name that is right and free.
     * @param {string} title @param {string} name @param {(name: string) => void} done @private
     */
    askName(title, name, done) {
        /** @param {string} answer */
        const check = answer => {
            const wanted = answer.trim();
            const wrong = wrongName(wanted) ?? (wanted !== name && this.device.store.has(wanted) ? "another page has this name" : null);
            if (wrong) return wrong;
            done(wanted);
        };
        this.ask(new Ask(title, name, check, () => this.close()));
    }

    /** @private */
    remix() {
        const { play } = this;
        if (!play) return;
        const { store } = this.device;
        const start = wrongName(play.source.name) ? "page" : play.source.name;
        this.askName(
            "The name of your copy",
            freeName(start, name => store.has(name)),
            name => {
                // The source may have changed since: what is copied is what it holds now, written as nfox does (F28).
                if (!this.keep(name, play.source.read())) return;
                this.play?.pause();
                this.play = null;
                this.openOwn(name);
            },
        );
    }

    /** Writes a page of the device. @param {string} name @param {string} text @private */
    keep(name, text) {
        const done = this.device.store.write(name, tidy(text));
        if (!done) this.message = "this device has no more room";
        return done;
    }

    /** @private */
    rename() {
        const { play } = this;
        if (!play) return;
        const { name } = play.source;
        this.askName("The new name of this page", name, to => {
            play.save(true);
            if (to !== name) {
                const { store } = this.device;
                const handed = store.memory(handedTo(`page:${name}`));
                store.rename(name, to);
                store.remember(handedTo(`page:${name}`), null);
                store.remember(handedTo(`page:${to}`), handed);
                this.dropFromHistory(name);
            }
            this.play = null;
            this.openOwn(to, play.query);
        });
    }

    /** Forgets a page of the device that is no longer there. @param {string} name @private */
    dropFromHistory(name) {
        this.history = this.history.filter(({ source }) => source.kind !== "own" || source.name !== name);
    }

    /** @private */
    remove() {
        const { play } = this;
        if (!play) return;
        this.confirm(`Delete "${play.source.name}"?`, "delete it", () => {
            this.questions = [];
            this.play = null;
            this.device.store.remove(play.source.name);
            this.device.store.remember(handedTo(play.source.memory), null);
            this.dropFromHistory(play.source.name);
            this.back();
        });
    }

    /** @param {boolean} locked @private */
    share(locked) {
        const { play } = this;
        if (!play) return;
        const page = { name: play.source.name, text: play.source.read() };
        /** @param {string} [password] */
        const make = password => {
            this.message = "making the link…";
            makeLink(page, password).then(link => this.shared(link), this.failed);
        };
        if (!locked) return make();
        this.ask(
            new Ask(
                "The password of this link",
                "",
                password => {
                    if (password === "") return "a password cannot be empty";
                    make(password);
                },
                () => this.close(),
                { secret: false, note: "Nobody can find a lost password again: neither you nor nfox." },
            ),
        );
    }

    /** @param {string} link @private */
    shared(link) {
        this.message = "";
        const back = () => {
            this.questions = [];
        };
        if (link.length > MAX_LINK) {
            const text = `The link would have ${link.length} characters, and ${MAX_LINK} at most are possible. Its text can be sent instead: see "copy its text" in the menu.`;
            this.questions = [];
            return this.ask(new Choice("This page is too long for a link", [{ label: "ok", run: back }], back, text));
        }
        const text = link.length > LONG_LINK ? `It has ${link.length} characters: some apps cut links as long as this.` : "";
        const copy = () => {
            this.device.copy(link).then(done => {
                this.message = done ? "the link is copied" : "this device does not let nfox copy";
            }, this.failed);
        };
        this.questions = [];
        this.ask(
            new Choice(
                "The link is ready",
                [
                    { label: "copy it", run: copy },
                    { label: "go on", run: back },
                ],
                back,
                text,
            ),
        );
    }

    // What a page asks

    /** @private */
    answer() {
        const { play } = this;
        for (const request of play?.requests.splice(0) ?? []) {
            if (!play || this.play !== play) return;
            if (request.kind === "go") this.go(request.address);
            else if (request.kind === "web") this.leadOut(play, request.address);
            else if (request.kind === "notice") play.message = request.message;
            else if (request.kind === "open") this.choosePage(play);
            else this.savePage(play, request.text);
        }
    }

    /** A page leads out of nfox (E20). @param {Play} play @param {string} address @private */
    leadOut(play, address) {
        const back = () => this.close();
        const copy = {
            label: "copy its address",
            run: () => {
                this.device.copy(address).then(done => {
                    this.message = done ? "the address is copied" : "this device does not let nfox copy";
                }, this.failed);
            },
        };
        const visit = () => {
            this.device.visit(address).then(done => {
                if (done || this.play !== play || this.questions.length > 0) return;
                this.ask(new Choice("This device cannot open this address", [copy, { label: "go on", run: back }], back, address));
            }, this.failed);
        };
        if (play.source.kind === "example") return visit();
        const go = () => {
            this.close();
            visit();
        };
        const items = [{ label: "stay here", run: back }, { label: "go there", run: go }, copy];
        this.ask(new Choice(`"${play.source.name}" leads out of nfox, to this address`, items, back, address));
    }

    /** A page asks for another one (E13). @param {Play} play @private */
    choosePage(play) {
        /** @param {string} name @param {string} text @param {boolean} own */
        const give = (name, text, own) => {
            this.close();
            play.hand(name, text, { own, chosen: true });
        };
        const back = () => this.close();
        /** @type {Item[]} */
        const items = [{ label: "none", run: back }];
        const own = this.device.store.list().sort((a, b) => b.changed - a.changed);
        if (own.length > 0) items.push({ label: "on this device", heading: true });
        for (const { name } of own) items.push({ label: name, run: () => give(name, this.device.store.read(name) ?? "", true) });
        items.push({ label: "examples", heading: true });
        for (const { name, text } of this.device.examples) items.push({ label: name, run: () => give(name, text, false) });
        this.ask(
            new Choice(
                `"${play.source.name}" asks for a page. Which one?`,
                items,
                back,
                "It reads the page that you choose, the next times too, and no other.",
            ),
        );
    }

    /** A page asks to save another one (E13). @param {Play} play @param {string} text @private */
    savePage(play, text) {
        const { store } = this.device;
        /** @param {string} name */
        const save = name => {
            this.questions = [];
            if (!this.keep(name, text)) return;
            play.hand(name, store.read(name) ?? text, { own: true, chosen: false });
            play.message = `"${name}" is saved`;
        };
        const back = () => this.close();
        const { given } = play;
        /** @type {Item[]} */
        const items = [];
        if (given !== null && store.has(given)) items.push({ label: `replace "${given}"`, run: () => save(given) });
        items.push({
            label: "save it under a new name",
            run: () =>
                this.askName(
                    "The name of this page",
                    freeName(given ?? "page", name => store.has(name)),
                    save,
                ),
        });
        const others = store
            .list()
            .filter(({ name }) => name !== given)
            .sort((a, b) => b.changed - a.changed);
        if (others.length > 0)
            items.push({
                label: "replace another page",
                run: () =>
                    this.ask(
                        new Choice(
                            "Which page does it replace?",
                            [
                                { label: "none, go back", run: back },
                                ...others.map(({ name }) => ({
                                    label: name,
                                    run: () =>
                                        this.confirm(
                                            `Replace "${name}"?`,
                                            "replace it",
                                            () => save(name),
                                            "What this page holds now is lost.",
                                        ),
                                })),
                            ],
                            back,
                        ),
                    ),
            });
        items.push({ label: "do not save", run: back });
        const question = new Choice(`"${play.source.name}" asks to save this page`, items, back);
        this.ask(new Preview(question, text));
    }

    // The screen

    /** Makes the screen of this moment. */
    frame() {
        const { question } = this;
        const { touch = false } = this.device;
        const used = touch && !question && !this.isTyping ? (this.play?.engine?.buttons() ?? []) : [];
        const { columns, rows, pad } = this.device.grid(used.length > 0);
        const screen = new Screen(columns, rows, touch);
        this.area = { x: 0, columns, rows: screen.room };
        this.pad = null;
        if (question) question.draw(screen);
        else if (this.play) {
            if (pad) {
                const top = screen.room - 3 * pad.rows;
                this.pad = new Pad(pad, top, columns, used);
                this.area = pad.beside
                    ? { x: 3 * pad.columns, columns: columns - 6 * pad.columns, rows: screen.room }
                    : { ...this.area, rows: top };
            }
            const page = new Screen(this.area.columns, this.area.rows);
            this.play.draw(page);
            screen.copy(page, this.area.x);
            this.pad?.draw(screen, new Set([...this.fingers.values()].flat()));
        }
        this.answer();
        this.lastLine(screen, question);
        return screen;
    }

    /** @param {Screen} screen @param {Choice | Ask | null} question @private */
    lastLine(screen, question) {
        const y = screen.room + Math.floor(screen.bar / 2);
        for (let i = screen.room; i < screen.rows; i++) screen.fill(i, CHOSEN);
        const { touch } = this.device;
        const { play } = this;
        const message = question ? this.message : play?.message || this.message;
        const name = question || !play ? "" : cut(play.source.name, Math.max(8, Math.floor(screen.columns / 3)));
        let keys = `${play?.keys ? `${play.keys}  ` : ""}m menu  Esc back`;
        if (question === this.list) keys = touch ? "touch a page" : `↑↓ choose  Enter play${this.device.quit ? "  Esc quit" : ""}`;
        else if (question) keys = touch ? "touch here to go back" : question.hint;
        else if (touch) keys = "touch here for the menu";
        const left = message || keys;
        if (name) screen.write(1, y, name, CHOSEN);
        const start = name ? [...name].length + 3 : 1;
        screen.write(start, y, cut(left, screen.columns - start - 1), message ? 0x74 : CHOSEN);
    }

    // What the person does

    /** @param {Key} key */
    key(key) {
        const { question, play } = this;
        if (key.down) play?.seen();
        if (question) {
            if (!key.down) return;
            this.message = "";
            question.key(key);
        } else if (play && !play.key(key) && key.down) {
            if (key.key === "Escape") this.back();
            else if (key.key.toLowerCase() === "m" && !key.ctrl) this.menu();
        }
        this.answerNow();
    }

    /** @private */
    answerNow() {
        const { play } = this;
        if (play?.engine) play.requests.push(...play.engine.requests.splice(0));
        this.answer();
    }

    /** Whether what is typed goes in a text, and not to keys. */
    get isTyping() {
        const { question } = this;
        return question ? question instanceof Ask : (this.play?.engine?.field() ?? null) !== null;
    }

    /** A text that is typed or pasted. @param {string} text */
    type(text) {
        const { question, play } = this;
        if (question) question.type(text);
        else play?.type(text);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} [finger] Several can touch the buttons at once. One only touches the page.
     */
    down(x, y, finger = 0) {
        this.play?.seen();
        const { area } = this;
        const onPage = y < area.rows && x >= area.x && x < area.x + area.columns;
        const buttons = this.question || onPage ? null : this.pad?.at(x, y);
        if (buttons && y < area.rows + this.padRows) return this.hold(finger, buttons);
        if (this.pressed) return;
        this.pointer = finger;
        this.pressed = { x, y, moved: false };
        const { question } = this;
        if (!question && onPage) this.play?.down(x - area.x, y);
        // A finger moves the list itself.
        if (question instanceof Choice && !this.device.touch && question.bar.down(x, y)) {
            this.pressed.moved = true;
            question.dragBar(y);
        }
    }

    /** How many lines the pad has under the page. @private */
    get padRows() {
        return this.pad ? this.pad.top + 3 * this.pad.button.rows - this.area.rows : 0;
    }

    /** Holds the buttons under a finger, and no longer those that it left. @param {number} finger @param {Button[] | null} buttons @private */
    hold(finger, buttons) {
        const before = new Set([...this.fingers.values()].flat());
        if (buttons) this.fingers.set(finger, buttons);
        else this.fingers.delete(finger);
        const after = new Set([...this.fingers.values()].flat());
        for (const button of before) if (!after.has(button)) this.play?.engine?.press(button, false);
        for (const button of after) if (!before.has(button)) this.play?.engine?.press(button, true);
    }

    /** @param {number} x @param {number} y @param {number} [finger] */
    move(x, y, finger = 0) {
        if (this.fingers.has(finger)) return this.hold(finger, this.pad?.at(x, y) ?? []);
        const { pressed, question } = this;
        if (!pressed || finger !== this.pointer) return;
        if (!question) return this.play?.move(x - this.area.x, y);
        if (question instanceof Choice && question.bar.held) return question.dragBar(y);
        if (y === pressed.y) return;
        pressed.moved = true;
        pressed.y -= question.wheel(pressed.y - y);
    }

    /** @param {number} x @param {number} y @param {number} [finger] */
    up(x, y, finger = 0) {
        if (this.fingers.has(finger)) return this.hold(finger, null);
        const { pressed, question } = this;
        if (!pressed || finger !== this.pointer) return;
        this.pressed = null;
        if (question) {
            if (question instanceof Choice) question.bar.up();
            if (pressed.moved) return;
            if (y >= this.area.rows && this.questions.length > 0) this.back();
            else question.touch(x, y);
        } else if (pressed.y >= this.area.rows + this.padRows) this.menu();
        else this.play?.up();
        this.answerNow();
    }

    /** @param {number} columns @param {number} rows */
    wheel(columns, rows) {
        if (this.question) this.question.wheel(rows * (this.device.touch ? 2 : 1));
        else this.play?.scroll(columns, rows);
    }

    /** The keyboard of a phone was put away (N50). */
    hideKeyboard() {
        if (!this.question) this.play?.engine?.leave();
    }

    /** The person leaves nfox. */
    leave() {
        this.play?.pause();
        this.fingers.clear();
        this.pressed = null;
    }
}

/** A question about a page, that shows it (E13). */
class Preview extends Choice {
    /** @param {Choice} question @param {string} text */
    constructor(question, text) {
        super(question.title, question.items, question.back);
        this.lines = text.split("\n");
    }

    /** @override */
    get below() {
        return this.lines.length + this.step;
    }

    /** @param {Screen} screen */
    draw(screen) {
        super.draw(screen);
        const top = this.top + this.items.length * this.step + 1;
        const lines = this.lines.slice(0, Math.max(0, screen.room - top));
        // Under the list, or further left when it is too wide for that.
        const widest = Math.max(0, ...lines.map(line => [...line].length));
        const left = Math.max(2, Math.min(this.left + 1, screen.columns - widest - 1));
        for (const [i, line] of lines.entries()) screen.write(left, top + i, line.replaceAll("\t", " "), 8);
    }
}
