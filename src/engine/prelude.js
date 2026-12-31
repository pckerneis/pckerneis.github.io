// What a page finds when its code starts: the names of spec/api.md, inside QuickJS.
//
// This function is not called here. `engine.js` gives its text to QuickJS, before the code of the page: so it uses
// nothing from outside itself. What it returns is called by `engine.js`, and the page cannot reach it.

/**
 * @typedef {object} Setup
 * @property {string[]} drawing The lines, filled with spaces.
 * @property {string} colours Two hexadecimal digits per cell.
 * @property {string} chars
 * @property {number[]} vga The sixteen colours, red, green and blue from 0 to 63.
 * @property {number} seed
 * @property {number} t
 * @property {Record<string, string>} query
 * @property {string} memory What was kept, as JSON.
 * @property {{ name: string | null, text: string | null }} file The page that was handed to it before.
 */

/**
 * @param {string} json A `Setup`.
 * @param {ArrayBuffer} shared Three numbers, for what is told between two calls: the time, a mistake after an `await`,
 *     and a demand of `file`.
 */
export function prelude(json, shared) {
    const { parse, stringify } = JSON;
    const { floor, trunc, max, min, abs, hypot, imul } = Math;
    const { defineProperty, getOwnPropertyDescriptor, getOwnPropertyNames, setPrototypeOf, freeze, create } = Object;
    const { apply } = Reflect;
    const { isArray } = Array;
    const isFiniteNumber = Number.isFinite;
    const PagePromise = Promise;
    const { then } = Promise.prototype;
    const WHOLE = 2 ** 32;

    /** @type {Setup} */
    const setup = parse(json);
    const tell = new Float64Array(shared);
    const TIME = 0;
    const REJECTED = 1;
    const DEMAND = 2;

    const SPACE = 32;
    const UNKNOWN = 63;
    const PLAIN = 7;
    /** The code of each character of 16 bits. */
    const codes = new Uint8Array(65536).fill(UNKNOWN);
    for (let i = 255; i >= 0; i--) codes[setup.chars.charCodeAt(i)] = i;
    codes[SPACE] = SPACE;

    // Mistakes

    /** @type {WeakMap<object, number>} The mistakes that this file tells, and their line when they know it. */
    const ours = new WeakMap();

    /**
     * @param {string} message
     * @param {number} [line]
     * @returns {never}
     */
    const mistake = (message, line = 0) => {
        const error = new TypeError(message);
        ours.set(error, line);
        throw error;
    };
    const lineNumber = getOwnPropertyDescriptor(Function.prototype, "lineNumber")?.get;
    /** @param {unknown} func */
    const lineOf = func => (typeof func === "function" && lineNumber ? Number(apply(lineNumber, func, [])) || 0 : 0);

    /** @param {unknown} value */
    const kind = value => {
        if (value === null) return "null";
        if (isArray(value)) return "a list";
        const type = typeof value;
        if (type === "string") return "a text";
        if (type === "undefined") return "undefined";
        return type === "object" ? "an object" : `a ${type}`;
    };

    /**
     * An object of which a page can only set some names.
     * @template {object} T
     * @param {T} target
     * @param {string} name
     * @param {string} hint
     * @param {Record<string, (value: any) => void>} [setters]
     * @returns {T}
     */
    const guard = (target, name, hint, setters = {}) => {
        /** @param {string | symbol} key */
        const refuse = key => mistake(`${name}${typeof key === "string" ? `[${stringify(key)}]` : ""} cannot be changed${hint}`);
        setPrototypeOf(setters, null);
        return new Proxy(target, {
            set(_, key, value) {
                const setter = typeof key === "string" ? setters[key] : undefined;
                if (!setter) return refuse(key);
                setter(value);
                return true;
            },
            defineProperty: (_, key) => refuse(key),
            deleteProperty: (_, key) => refuse(key),
            setPrototypeOf: () => refuse(""),
            preventExtensions: () => refuse(""),
        });
    };

    // Time, and what runs

    /** The time of what is running: of a step, of a byte of sound, or of the last picture. */
    let now = setup.t;
    let opening = true;
    let composing = false;
    /** Whether `keyboard.open` works: in a function of `touch` or in `onEnter`, before any `await`. */
    let canType = false;
    let lastGesture = -Infinity;

    // What runs, for `Math.random`: a number for each kind of thing.
    const [CODE, STEP, SHOW, INK, PALETTE, TOUCH, DRAG, ENTER, FILE, SOUND] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    let running = CODE;
    let detail = 0;
    let drawn = 0;
    let start = 0;

    /** @param {number} a @param {number} b */
    const mix = (a, b) => {
        let h = imul(a ^ b, 0x9e3779b1);
        h = imul(h ^ (h >>> 15), 0x85ebca77);
        h = imul(h ^ (h >>> 13), 0xc2b2ae3d);
        return h ^ (h >>> 16);
    };

    /**
     * Says what is about to run, and when.
     * @param {number} what
     * @param {number} t
     * @param {number} [more]
     */
    const begin = (what, t, more = 0) => {
        now = t;
        tell[TIME] = t;
        running = what;
        detail = more;
        drawn = 0;
    };

    const random = () => {
        if (drawn === 0) start = mix(mix(mix(mix(setup.seed, now % WHOLE), floor(now / WHOLE)), running), detail);
        const high = mix(start, ++drawn);
        const low = mix(high ^ start, ++drawn);
        return ((high >>> 0) * 2 ** 21 + (low >>> 11)) / 2 ** 53;
    };
    defineProperty(Math, "random", { value: random, writable: true, configurable: true });

    /** @type {unknown} */
    let rejection;
    /** @param {unknown} result What a function of the page gave: if it is a promise, its mistake is told. */
    const watch = result => {
        if (result instanceof PagePromise)
            apply(then, result, [
                undefined,
                (/** @type {unknown} */ error) => {
                    if (tell[REJECTED]) return;
                    rejection = error;
                    tell[REJECTED] = 1;
                },
            ]);
    };

    // The drawing

    const drawing = freeze(setup.drawing);
    const drawnColumns = drawing[0].length;
    const drawnRows = drawing.length;
    let columns = drawnColumns;
    let rows = drawnRows;
    let baseChars = new Uint8Array(0);
    let baseColours = new Uint8Array(0);

    /** Puts the drawing in cells, once its size is known. */
    const settle = () => {
        baseChars = new Uint8Array(columns * rows).fill(SPACE);
        baseColours = new Uint8Array(columns * rows).fill(PLAIN);
        for (let y = 0; y < drawnRows; y++) {
            for (let x = 0; x < drawnColumns; x++) {
                baseChars[y * columns + x] = codes[drawing[y].charCodeAt(x)];
                const at = 2 * (y * drawnColumns + x);
                baseColours[y * columns + x] = Number(`0x${setup.colours.slice(at, at + 2)}`);
            }
        }
    };

    // Keys

    /** @param {string} text Anything out of the 16 bits is one cell, and shows as `?`. */
    const cells = text => {
        let result = "";
        for (let i = 0; i < text.length; i++) {
            const unit = text.charCodeAt(i);
            const next = text.charCodeAt(i + 1);
            if (unit >= 0xd800 && unit < 0xdc00 && next >= 0xdc00 && next < 0xe000) {
                result += "?";
                i++;
            } else result += text[i];
        }
        return result;
    };

    /**
     * @typedef {{ value: any, line: number }} Entry What was given to a key.
     * @typedef {{ key: string, x: number, y: number, length: number }} Place
     */

    /** What one function (`show`, `ink`, `touch` or `drag`) was given, and where its keys are. */
    class Keys {
        constructor() {
            /** @type {Map<string, Entry>} */
            this.entries = new Map();
            /** @type {Place[] | null} In the order of the drawing. */
            this.found = null;
            /** @type {number[] | null} The cells that no key covers. */
            this.rest = null;
        }

        /** @param {string} key @param {Entry | null} entry */
        give(key, entry) {
            if (this.entries.has(key) !== (entry !== null)) {
                this.found = null;
                this.rest = null;
            }
            if (entry) this.entries.set(key, entry);
            else this.entries.delete(key);
        }

        places() {
            if (this.found) return this.found;
            /** @type {Place[]} */
            const found = [];
            const keys = [...this.entries.keys()].filter(key => key !== "").sort((a, b) => b.length - a.length);
            for (let y = 0; y < drawnRows; y++) {
                const line = drawing[y];
                const here = keys.filter(key => line.includes(key));
                for (let x = 0; here.length > 0 && x < line.length; ) {
                    const key = here.find(one => line.startsWith(one, x));
                    if (key) found.push({ key, x, y, length: key.length });
                    x += key ? key.length : 1;
                }
            }
            this.found = found;
            return found;
        }

        free() {
            if (this.rest) return this.rest;
            const taken = new Uint8Array(columns * rows);
            for (const { x, y, length } of this.places()) taken.fill(1, y * columns + x, y * columns + x + length);
            /** @type {number[]} */
            const rest = [];
            for (let i = 0; i < taken.length; i++) if (!taken[i]) rest.push(i);
            this.rest = rest;
            return rest;
        }

        /** @param {number} x @param {number} y */
        at(x, y) {
            return this.places().find(place => place.y === y && x >= place.x && x < place.x + place.length);
        }
    }

    const shown = new Keys();
    const inked = new Keys();
    const touched = new Keys();
    const dragged = new Keys();
    /** @type {(() => void)[]} What is asked while a picture is made: it shows in the next one. */
    let later = [];

    /**
     * Makes `show`, `ink`, `touch` or `drag`.
     * @param {string} name
     * @param {Keys} keys
     * @param {(value: any) => void} check
     */
    const forKeys = (name, keys, check) =>
        guard(
            {
                /** @param {unknown} key @param {unknown} value */
                [name](key, value) {
                    if (typeof key !== "string") mistake(`${name} takes a key between quotes first, not ${kind(key)}`);
                    if (value === undefined) mistake(`${name}(${stringify(key)}, …) has no value`);
                    if (value !== null && typeof value !== "function") check(value);
                    const entry = value === null ? null : { value, line: lineOf(value) };
                    const give = () => keys.give(cells(String(key)), entry);
                    if (composing) later.push(give);
                    else give();
                },
            }[name],
            name,
            `: write ${name}("###", …)`,
        );

    /** @param {any} value @param {number} [line] */
    const checkColour = (value, line) => {
        if (typeof value !== "number") mistake(`a colour is a number from 0 to 255, not ${kind(value)}`, line);
        if (!(value >= 0 && value < 256)) mistake(`a colour is a number from 0 to 255, not ${value}`, line);
    };
    /** @param {any} value @param {number} [line] */
    const checkShown = (value, line) => {
        if (!isArray(value)) return;
        if (value.length < 1 || value.length > 2) mistake("a list given to show is a pair: [text, colour]", line);
        if (value[1] !== null && value[1] !== undefined) checkColour(value[1], line);
    };
    /** @param {string} name @param {any} value */
    const needsFunction = (name, value) => mistake(`${name} takes a function, not ${kind(value)}`);

    /** @param {string} text */
    const isAddress = text => text.startsWith("/") || text.startsWith("https://");

    const show = forKeys("show", shown, checkShown);
    const ink = forKeys("ink", inked, checkColour);
    const touch = forKeys("touch", touched, value => {
        if (typeof value !== "string") mistake(`touch takes a function or an address, not ${kind(value)}`);
        if (!isAddress(value)) mistake(`an address starts with / or https://: ${stringify(value)}`);
    });
    const drag = forKeys("drag", dragged, value => needsFunction("drag", value));

    // Steps of time, and buttons

    /** @type {Map<number, { next: number, value: Function }>} */
    const rhythms = new Map();

    const every = guard(
        {
            /** @param {unknown} n @param {unknown} value */
            every(n, value) {
                if (typeof n !== "number" || !isFiniteNumber(n)) return mistake(`every takes a number of ticks first, not ${kind(n)}`);
                if (value === undefined) mistake(`every(${n}, …) has no function`);
                const step = max(64, floor(n));
                const known = rhythms.get(step);
                if (value === null) rhythms.delete(step);
                else if (typeof value !== "function") needsFunction("every", value);
                else if (known) known.value = value;
                else rhythms.set(step, { next: floor(now / step) * step, value });
            },
        }.every,
        "every",
        ": write every(8000, …)",
    );

    const BUTTONS = ["up", "down", "left", "right", "a", "b"];
    const LATCH = 256;
    /** @type {Record<string, boolean>} What the page sees, what is held, and what was pressed since the page last saw. */
    const buttons = { up: false, down: false, left: false, right: false, a: false, b: false };
    const held = { ...buttons };
    const pressed = { ...buttons };
    /** @type {Record<string, boolean>} */
    const used = {};
    let nextLatch = floor(setup.t / LATCH) * LATCH;

    const button = guard(
        BUTTONS.reduce(
            (object, name) =>
                defineProperty(object, name, {
                    enumerable: true,
                    get() {
                        used[name] = true;
                        return buttons[name];
                    },
                }),
            create(null),
        ),
        "button",
        "",
    );

    /** @param {number} t */
    const latch = t => {
        for (const name of BUTTONS) {
            const down = field === null && (held[name] || pressed[name]);
            if (down && !buttons[name]) lastGesture = t;
            buttons[name] = down;
            pressed[name] = false;
        }
    };

    // Colours

    /** @type {Record<string, any>} */
    const colours = create(null);
    /** @param {any} value @param {number} [line] */
    const checkTriple = (value, line) => {
        const right = isArray(value) && value.length === 3 && value.every(part => typeof part === "number" && part >= 0 && part < 64);
        if (!right) mistake("a colour of palette is [red, green, blue], each from 0 to 63", line);
    };
    /** @param {string | symbol} key @param {any} value */
    const setColour = (key, value) => {
        if (typeof key !== "string" || !/^(?:\d|1[0-5])$/.test(key)) mistake(`palette goes from 0 to 15, not ${String(key)}`);
        if (value === null || value === undefined) delete colours[String(key)];
        else {
            if (typeof value !== "function") checkTriple(value);
            colours[String(key)] = value;
        }
        return true;
    };
    const palette = new Proxy(colours, {
        set: (_, key, value) => setColour(key, value),
        defineProperty: (_, key, { value }) => setColour(key, value),
        deleteProperty: (_, key) => setColour(key, null),
        setPrototypeOf: () => mistake("palette cannot be changed: write palette[6] = [63, 33, 0]"),
        preventExtensions: () => mistake("palette cannot be changed: write palette[6] = [63, 33, 0]"),
    });

    // The cursor, and the screen behind the page

    /** @typedef {{ text?: string, chars?: number, ticks?: number, run?: () => void }} Order One call, and what it costs. */
    /** @type {Order[]} */
    const queue = [];
    let queueStart = 0;
    /** How much of the text at the head of the queue is written. */
    let written = 0;
    /** When the last thing was finished. */
    let cursorTime = 0;
    let speed = 14400;
    let cursorX = 0;
    let cursorY = 0;
    let cursorColour = PLAIN;
    let cursorBlinks = 0;
    /** @type {{ chars: Uint8Array, colours: Uint8Array, blinks: Uint8Array } | null} */
    let screen = null;

    const getScreen = () => {
        const size = columns * rows;
        screen ??= { chars: new Uint8Array(size).fill(SPACE), colours: new Uint8Array(size).fill(PLAIN), blinks: new Uint8Array(size) };
        return screen;
    };
    /** @param {number} from @param {number} to */
    const wipe = (from, to) => {
        const { chars, colours: inks, blinks } = getScreen();
        chars.fill(SPACE, from, to);
        inks.fill(PLAIN, from, to);
        blinks.fill(0, from, to);
    };
    const nextLine = () => {
        cursorX = 0;
        if (++cursorY < rows) return;
        cursorY = rows - 1;
        for (const plane of Object.values(getScreen())) plane.copyWithin(0, columns);
        wipe(cursorY * columns, rows * columns);
    };
    /** @param {number} unit */
    const write = unit => {
        if (unit === 10) return nextLine();
        const { chars, colours: inks, blinks } = getScreen();
        const at = cursorY * columns + cursorX;
        chars[at] = unit < SPACE || unit === 127 ? SPACE : codes[unit];
        inks[at] = cursorColour;
        blinks[at] = cursorBlinks;
        if (++cursorX === columns) nextLine();
    };

    /** Runs what the cursor has had the time to do. */
    const advance = () => {
        const tick = 80000 / speed;
        while (queueStart < queue.length) {
            const { text, chars = 0, ticks = 0, run } = queue[queueStart];
            if (text !== undefined) {
                while (written < text.length) {
                    const unit = text.charCodeAt(written);
                    const end = cursorTime + tick * (unit === 10 ? 2 : 1);
                    if (end > now) return;
                    cursorTime = end;
                    write(unit);
                    written++;
                }
                written = 0;
            } else {
                const end = cursorTime + ticks + tick * chars;
                if (end > now) return;
                cursorTime = end;
                run?.();
            }
            queueStart++;
        }
        queue.length = 0;
        queueStart = 0;
    };
    /** @param {Order} order */
    const enqueue = order => {
        if (!opening) advance();
        if (queue.length === 0) cursorTime = now;
        queue.push(order);
        return cursor;
    };
    /** @param {string} name @param {any} value @param {number} low @param {number} high */
    const inRange = (name, value, low, high) => {
        if (typeof value !== "number" || !(value >= low && value < high + 1))
            mistake(`${name} takes a number from ${low} to ${high}, not ${typeof value === "number" ? value : kind(value)}`);
        return trunc(value);
    };
    /** @param {string} name @param {any} value */
    const count = (name, value) => {
        if (!isFiniteNumber(value) || value < 0)
            mistake(`${name} takes a number from 0, not ${typeof value === "number" ? value : kind(value)}`);
        return value;
    };
    const CALL = 6;

    const cursor = guard(
        {
            /** @param {unknown} x @param {unknown} y */
            at(x, y) {
                const toX = inRange("cursor.at", x, 0, 199);
                const toY = inRange("cursor.at", y, 0, 999);
                return enqueue({
                    chars: CALL,
                    run() {
                        cursorX = min(toX, columns - 1);
                        cursorY = min(toY, rows - 1);
                    },
                });
            },
            /** @param {unknown} colour @param {unknown} [paper] */
            ink(colour, paper) {
                let value = inRange("cursor.ink", colour, 0, 255);
                if (paper !== undefined) value = (value & 15) | (inRange("the paper of cursor.ink", paper, 0, 15) << 4);
                return enqueue({
                    chars: CALL,
                    run() {
                        cursorColour = value;
                    },
                });
            },
            /** @param {unknown} [on] */
            blink(on = true) {
                return enqueue({
                    chars: CALL,
                    run() {
                        cursorBlinks = on ? 1 : 0;
                    },
                });
            },
            /** @param {unknown} text */
            type(text) {
                if (text === undefined || text === null) mistake(`cursor.type takes a text, not ${text}`);
                return enqueue({ text: cells(String(text)) });
            },
            clear() {
                return enqueue({
                    chars: CALL,
                    run() {
                        wipe(0, columns * rows);
                        cursorX = 0;
                        cursorY = 0;
                    },
                });
            },
            erase() {
                return enqueue({ chars: CALL, run: () => wipe(cursorY * columns + cursorX, (cursorY + 1) * columns) });
            },
            /** @param {unknown} ticks */
            wait: ticks => enqueue({ ticks: count("cursor.wait", ticks) }),
            /** @param {unknown} n */
            pad: n => enqueue({ chars: count("cursor.pad", n) }),
            /** @param {unknown} width @param {unknown} height */
            screen(width, height) {
                if (!opening) mistake("cursor.screen works only while the code runs for the first time");
                columns = max(columns, inRange("the columns of cursor.screen", width, 1, 200));
                rows = max(rows, inRange("the lines of cursor.screen", height, 1, 1000));
                return cursor;
            },
            get speed() {
                return speed;
            },
            get idle() {
                if (!opening) advance();
                return queue.length === 0;
            },
        },
        "cursor",
        "",
        {
            speed(value) {
                if (typeof value !== "number" || !(value > 0)) mistake("cursor.speed is a number of bauds, above 0");
                if (!opening) advance();
                speed = value;
            },
        },
    );

    // Another page

    /** @type {{ kind: "open" } | { kind: "save", text: string } | null} */
    let demand = null;
    /** @type {Function | null} */
    let onOpen = null;
    /** @type {{ name: string | null, text: string | null }} */
    const given = setup.file;
    /** @param {NonNullable<typeof demand>} asked */
    const ask = asked => {
        if (now - lastGesture > 8000) return;
        demand = asked;
        tell[DEMAND] = 1;
    };
    const file = guard(
        {
            open() {
                ask({ kind: "open" });
            },
            /** @param {unknown} text */
            save(text) {
                if (typeof text !== "string") return mistake(`file.save takes the text of a page, not ${kind(text)}`);
                ask({ kind: "save", text });
            },
            get onOpen() {
                return onOpen;
            },
            get name() {
                return given.name;
            },
            get text() {
                return given.text;
            },
        },
        "file",
        "",
        {
            onOpen(value) {
                if (value !== null && value !== undefined && typeof value !== "function") needsFunction("file.onOpen", value);
                onOpen = value ?? null;
            },
        },
    );

    // Typing

    const LONGEST = 100000;
    /** @type {any} The object of the page that is being filled. */
    let field = null;
    /** What nfox last saw in it. */
    let seen = { text: "", caret: 0, anchor: 0 };

    /** Follows what the page changed in the field, and writes the places back (N48). */
    const follow = () => {
        const text = field.text === undefined || field.text === null ? "" : String(field.text);
        const { caret, anchor } = field;
        const newText = text !== seen.text;
        const newCaret = caret !== seen.caret;
        /** @param {unknown} value @param {number} other */
        const place = (value, other) =>
            typeof value === "number" && !Number.isNaN(value) ? max(0, min(trunc(value), text.length)) : other;
        const to = newText && !newCaret ? text.length : place(caret, text.length);
        const from = (newText || newCaret) && anchor === seen.anchor ? to : place(anchor, to);
        put({ text, caret: to, anchor: from });
        return { ...seen, lines: field.lines === true };
    };
    /** @param {typeof seen} state */
    const put = state => {
        seen = state;
        if (field.text !== state.text) field.text = state.text;
        if (field.caret !== state.caret) field.caret = state.caret;
        if (field.anchor !== state.anchor) field.anchor = state.anchor;
    };
    const keyboard = guard(
        {
            /** @param {unknown} object */
            open(object) {
                if (typeof object !== "object" || object === null) mistake(`keyboard.open takes an object, not ${kind(object)}`);
                if (!canType) mistake("keyboard.open works only in a function of touch, or in onEnter, and not after an await");
                field = object;
                const text = field.text === undefined || field.text === null ? "" : String(field.text);
                seen = { text, caret: text.length, anchor: NaN };
                if (field.caret === undefined) field.caret = text.length;
                if (field.anchor === undefined) field.anchor = field.caret;
                follow();
            },
            close() {
                field = null;
            },
            get field() {
                return field;
            },
        },
        "keyboard",
        "",
    );

    // What is kept, what the link says, and other pages

    /** @type {unknown} */
    let memory = parse(setup.memory);
    const query = guard(Object.assign(create(null), setup.query), "query", "");
    // Searches come with the spaces. Until then they get no answer, as without a network (R8).
    const pages = guard({ find: () => PagePromise.resolve(null), read: () => PagePromise.resolve(null) }, "pages", "");

    /** @type {unknown} */
    let audio;
    /** @type {Function | null} The sound that is heard: the one that was there when the code had run (N30). */
    let player = null;

    // The names

    /** @type {Record<string, unknown>} */
    const names = { show, ink, touch, drag, every, palette, button, cursor, file, keyboard, query, pages };
    names.drawing = guard(drawing, "drawing", ": it is the one of the file");
    names.chars = setup.chars;
    /** @type {Record<string, string>} */
    const uses = {
        show: 'show("###", …)',
        ink: 'ink("###", …)',
        touch: 'touch("###", …)',
        drag: 'drag("###", …)',
        every: "every(8000, …)",
        palette: "palette[6] = [63, 33, 0]",
    };

    // They are behind the global object, not on it: so a page can declare one of them for itself, even with `var`.
    const api = create(Object.prototype);
    for (const name of getOwnPropertyNames(names))
        defineProperty(api, name, {
            get: () => names[name],
            set: () => mistake(`${name} is given by nfox and cannot be replaced${uses[name] ? `: write ${uses[name]}` : ""}`),
        });
    defineProperty(api, "memory", {
        get: () => memory,
        set(value) {
            memory = value;
        },
    });
    defineProperty(api, "audio", {
        get: () => audio,
        set(value) {
            if (value !== null && value !== undefined && typeof value !== "function") needsFunction("audio", value);
            audio = value;
        },
    });

    const STANDARD = `
        undefined NaN Infinity globalThis
        Object Function Boolean Number BigInt String Symbol
        Array Map Set WeakMap WeakSet WeakRef FinalizationRegistry Iterator
        ArrayBuffer SharedArrayBuffer DataView Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array
        Uint32Array BigInt64Array BigUint64Array Float16Array Float32Array Float64Array
        Math JSON RegExp Reflect Proxy Promise Date
        parseInt parseFloat isNaN isFinite encodeURI encodeURIComponent decodeURI decodeURIComponent escape unescape eval
        Error EvalError RangeError ReferenceError SyntaxError TypeError URIError AggregateError InternalError`
        .trim()
        .split(/\s+/);
    for (const name of getOwnPropertyNames(globalThis))
        if (!STANDARD.includes(name)) delete (/** @type {Record<string, unknown>} */ (globalThis)[name]);
    setPrototypeOf(globalThis, api);

    // The picture

    let output = new Uint8Array(0);
    const PAIR = 1;
    const INKED = 2;

    /**
     * Shows a value over some cells.
     * @param {any} value
     * @param {number} line
     * @param {number} at
     * @param {number} length
     * @param {Uint8Array} chars
     * @param {Uint8Array} inks
     * @param {Uint8Array} marks
     */
    const showAt = (value, line, at, length, chars, inks, marks) => {
        if (value === null || value === undefined) return;
        let shownValue = value;
        if (typeof value === "object" && isArray(value)) {
            checkShown(value, line);
            const colour = value[1];
            if (colour !== null && colour !== undefined) {
                inks.fill(colour, at, at + length);
                marks.fill(PAIR, at, at + length);
            }
            shownValue = value[0];
            if (shownValue === null || shownValue === undefined) return;
        }
        const text = shownValue === false ? "" : String(shownValue);
        let i = 0;
        if (typeof shownValue === "number") {
            if (text.length > length) return;
            while (i < length - text.length) chars[at + i++] = SPACE;
        }
        for (let j = 0; i < length; i++, j++) {
            const unit = j < text.length ? text.charCodeAt(j) : SPACE;
            if (unit >= 0xd800 && unit < 0xdc00 && j + 1 < text.length) j++;
            chars[at + i] = codes[unit];
        }
    };

    /** @param {number} t */
    const compose = t => {
        const size = columns * rows;
        const chars = output.subarray(0, size);
        const inks = output.subarray(size, 2 * size);
        const blinks = output.subarray(2 * size, 3 * size);
        const marks = output.subarray(3 * size, 4 * size);
        chars.set(baseChars);
        inks.set(baseColours);
        blinks.fill(0);
        marks.fill(0);

        begin(SHOW, t);
        for (const { key, x, y, length } of shown.places()) {
            const { value, line } = /** @type {Entry} */ (shown.entries.get(key));
            showAt(typeof value === "function" ? value(t, x, y) : value, line, y * columns + x, length, chars, inks, marks);
        }
        const showRest = shown.entries.get("");
        if (showRest) {
            const { value, line } = showRest;
            const live = typeof value === "function";
            for (const at of shown.free())
                showAt(live ? value(t, at % columns, floor(at / columns)) : value, line, at, 1, chars, inks, marks);
        }

        begin(INK, t);
        for (const { key, x, y, length } of inked.places()) {
            const { value, line } = /** @type {Entry} */ (inked.entries.get(key));
            const colour = typeof value === "function" ? value(t, x, y) : value;
            if (colour === null || colour === undefined) continue;
            checkColour(colour, line);
            for (let at = y * columns + x, end = at + length; at < end; at++) {
                if (marks[at] === PAIR) continue;
                inks[at] = colour;
                marks[at] = INKED;
            }
        }
        const inkRest = inked.entries.get("");
        if (inkRest) {
            const { value, line } = inkRest;
            const live = typeof value === "function";
            for (const at of inked.free()) {
                if (marks[at] === PAIR) continue;
                const colour = live ? value(t, at % columns, floor(at / columns)) : value;
                if (colour === null || colour === undefined) continue;
                checkColour(colour, line);
                inks[at] = colour;
                marks[at] = INKED;
            }
        }

        if (screen) {
            // It shows where the page leaves a space on black (N39).
            for (let at = 0; at < size; at++) {
                if (chars[at] !== SPACE || inks[at] > 15 || marks[at] === PAIR) continue;
                if (screen.chars[at] === SPACE && screen.colours[at] === PLAIN) continue;
                chars[at] = screen.chars[at];
                blinks[at] = screen.blinks[at];
                if (marks[at] !== INKED) inks[at] = screen.colours[at];
            }
        }

        begin(PALETTE, t);
        for (let i = 0; i < 16; i++) {
            const value = colours[i];
            const live = typeof value === "function";
            const triple = live ? value(t) : value;
            const none = triple === null || triple === undefined;
            if (!none) checkTriple(triple, live ? lineOf(value) : 0);
            for (let part = 0; part < 3; part++) output[4 * size + 3 * i + part] = none ? setup.vga[3 * i + part] : triple[part];
        }
    };

    // Gestures

    /** @param {unknown} result What a touch gave: an address opens (N24). */
    const address = result => {
        watch(result);
        return typeof result === "string" && isAddress(result) ? stringify(result) : "";
    };
    /** @param {() => unknown} run Something that can open the keyboard. */
    const typing = run => {
        canType = true;
        try {
            return address(run());
        } finally {
            canType = false;
        }
    };
    /** @param {number} x @param {number} y */
    const nearest = (x, y) => {
        /** @type {Place | undefined} */
        let best;
        let least = Infinity;
        for (const place of touched.places()) {
            const across = max(place.x - x, x - (place.x + place.length - 1), 0);
            const down = abs(place.y - y);
            if (!(down === 0 && across <= 3) && !(down === 1 && across <= 1)) continue;
            const distance = hypot(across, 1.6 * down);
            if (distance < least) {
                least = distance;
                best = place;
            }
        }
        return best;
    };

    return {
        /** Says that the code of the page has run, and gives the size of the page. */
        ready() {
            settle();
            opening = false;
            player = typeof audio === "function" ? audio : null;
            return stringify([columns, rows, player !== null]);
        },
        /** @param {ArrayBuffer} buffer Where pictures go: characters, colours, blinks, marks, then the palette. */
        draw(buffer) {
            output = new Uint8Array(buffer);
        },
        /**
         * Runs the next step of time that is due, if there is one.
         * @param {number} until
         */
        step(until) {
            let due = Infinity;
            let step = 0;
            for (const [n, { next }] of rhythms) {
                if (next < due || (next === due && n < step)) {
                    due = next;
                    step = n;
                }
            }
            for (; nextLatch <= min(due, until); nextLatch += LATCH) latch(nextLatch);
            const rhythm = rhythms.get(step);
            if (!rhythm || due > until) return 0;
            rhythm.next = due + step;
            begin(STEP, due, step);
            watch(rhythm.value(due));
            return 1;
        },
        /** @param {number} t */
        picture(t) {
            composing = true;
            compose(t);
            composing = false;
            for (const give of later) give();
            later = [];
            if (field) follow();
            advance();
        },
        /** @param {ArrayBuffer} buffer @param {number} from @param {number} length */
        sound(buffer, from, length) {
            const bytes = new Uint8Array(buffer, 0, length);
            if (!player) return;
            for (let i = 0; i < length; i++) {
                begin(SOUND, from + i);
                bytes[i] = player(from + i) & 255;
            }
        },
        /** @param {number} t @param {number} x @param {number} y */
        touch(t, x, y) {
            begin(TOUCH, t);
            const exact = touched.at(x, y);
            const place = exact ?? nearest(x, y);
            const entry = touched.entries.get(place?.key ?? "");
            if (!entry) {
                field = null;
                return "";
            }
            lastGesture = t;
            if (typeof entry.value !== "function") return address(entry.value);
            return typing(() => entry.value(t, !exact && place ? place.x : x, !exact && place ? place.y : y));
        },
        /** @param {number} x @param {number} y */
        takes: (x, y) => (dragged.at(x, y) || dragged.entries.has("") ? 1 : 0),
        /** @param {number} t @param {number} x @param {number} y @param {string} key @param {number} first */
        drag(t, x, y, key, first) {
            const name = first ? (dragged.at(x, y)?.key ?? "") : parse(key);
            const entry = dragged.entries.get(name);
            begin(DRAG, t);
            lastGesture = t;
            if (entry) watch(entry.value(t, x, y, first === 1));
            return stringify(name);
        },
        /** @param {string} name @param {number} down */
        press(name, down) {
            held[name] = down === 1;
            if (down) pressed[name] = true;
        },
        /** The buttons that the page has read (N34). */
        used: () => stringify(BUTTONS.filter(name => used[name])),
        /** The keys that are not in the drawing (N11). */
        missing() {
            const all = new Set([shown, inked, touched, dragged].flatMap(({ entries }) => [...entries.keys()]));
            return stringify([...all].filter(key => !drawing.some(line => line.includes(key))));
        },
        /** The text of each place that can be touched, in the order of the drawing (E11). */
        targets: () => stringify(touched.places()),
        field: () => (field ? stringify(follow()) : ""),
        /** @param {string} state */
        fill(state) {
            if (!field) return;
            const { text, caret, anchor } = parse(state);
            put({ text: text.slice(0, LONGEST), caret: min(caret, LONGEST), anchor: min(anchor, LONGEST) });
        },
        /** @param {number} t */
        enter(t) {
            const onEnter = field?.onEnter;
            begin(ENTER, t);
            lastGesture = t;
            return typeof onEnter === "function" ? typing(() => apply(onEnter, field, [t])) : "";
        },
        leave() {
            field = null;
        },
        demand() {
            tell[DEMAND] = 0;
            return stringify(demand);
        },
        /** @param {number} t @param {string} page @param {number} chosen Whether the page was chosen, and not just saved. */
        give(t, page, chosen) {
            Object.assign(given, parse(page));
            begin(FILE, t);
            if (chosen && onOpen) watch(onOpen());
        },
        /** What the page wants to keep, as JSON, or what is wrong with it. */
        memory() {
            if (typeof memory !== "object" || memory === null || isArray(memory))
                return stringify({ problem: `memory is ${kind(memory)}, and has to be an object` });
            try {
                return stringify({ text: stringify(memory) });
            } catch (error) {
                return stringify({ problem: `memory cannot be written as JSON: ${error instanceof Error ? error.message : error}` });
            }
        },
        rejection: () => rejection,
        /** @param {unknown} error */
        describe(error) {
            if (typeof error !== "object" || error === null) return stringify({ message: String(error), line: 0 });
            const known = ours.get(error);
            const { name, message, stack } = /** @type {Error} */ (error);
            const line = known || Number(/\bpage:(\d+)/.exec(String(stack))?.[1] ?? 0);
            return stringify({ message: known === undefined ? `${name}: ${message}` : message, line });
        },
    };
}
