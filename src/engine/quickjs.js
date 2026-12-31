// The door to QuickJS: one engine, in its own memory, for one page. vendor/quickjs/README.md says where it comes from.
// The names of what the engine asks for and gives are single letters: they were shortened when it was built.

/**
 * What is asked of QuickJS, by its name in `c/interface.c` of quickjs-emscripten.
 * @typedef {Record<string, (...args: number[]) => number>} Calls
 */

const NAMES = {
    start: "u",
    malloc: "v",
    free: "M",
    setMemoryLimit: "y",
    setMaxStackSize: "D",
    getUndefined: "E",
    newRuntime: "K",
    newContext: "N",
    freeValue: "P",
    freeCString: "S",
    newArrayBuffer: "X",
    newFloat64: "Y",
    getFloat64: "Z",
    newString: "_",
    getString: "$",
    executePendingJob: "ga",
    getProp: "ha",
    call: "ma",
    resolveException: "na",
    evaluate: "pa",
    enableInterruptHandler: "Fa",
};

const PAGE = 65536;
const MAX_PAGES = 32768;

/** A value that the engine threw. It lives in the engine: `release` gives it back. */
export class Thrown {
    /** @param {number} value */
    constructor(value) {
        this.value = value;
    }
}

/** The engine broke, or was stopped: it cannot be used any more. */
export class Broken extends Error {}

/**
 * @typedef {object} World What the engine sees of the outside.
 * @property {() => number} date The date, in milliseconds.
 * @property {(date: number) => number} offset How many minutes local time is ahead of UTC, at that date.
 * @property {() => boolean} mustStop Asked often while code runs.
 */

export class QuickJS {
    /**
     * @param {WebAssembly.Module} module
     * @param {World} world
     * @param {{ memory: number, stack: number }} limits In bytes.
     */
    constructor(module, world, limits) {
        const memory = new WebAssembly.Memory({ initial: 256, maximum: MAX_PAGES });
        /** @private */
        this.memory = memory;
        /** @private How large the memory can get. */
        this.maxPages = MAX_PAGES;
        const view = () => new DataView(memory.buffer);
        const refuse = () => {
            throw new Broken("QuickJS asked for something that nfox does not give");
        };
        const instance = new WebAssembly.Instance(module, {
            a: {
                a: memory,
                b: refuse, // a failed assertion
                c: (
                    /** @type {number} */ _file,
                    /** @type {number} */ parts,
                    /** @type {number} */ count,
                    /** @type {number} */ written,
                ) => {
                    // Nothing is printed: pages have no output but their picture and their sound.
                    let length = 0;
                    for (let i = 0; i < count; i++) length += view().getUint32(parts + 8 * i + 4, true);
                    view().setUint32(written, length, true);
                    return 0;
                },
                d: () => 0,
                e: () => 0,
                f: (/** @type {number} */ count, /** @type {number} */ size) => {
                    view().setUint32(count, 0, true);
                    view().setUint32(size, 0, true);
                    return 0;
                },
                g: refuse,
                h: refuse,
                i: () => (world.mustStop() ? 1 : 0),
                j: () => 0,
                k: (/** @type {number} */ size) => {
                    // QuickJS counts only part of what it uses, so the limit is kept here.
                    const pages = memory.buffer.byteLength / PAGE;
                    const missing = Math.max(Math.ceil(size / PAGE) - pages, Math.min(16, this.maxPages - pages));
                    if (pages + missing > this.maxPages) return 0;
                    memory.grow(missing);
                    return 1;
                },
                l: () => {},
                // The local time of a date. QuickJS only reads how far it is from UTC.
                m: (/** @type {bigint} */ seconds, /** @type {number} */ result) => {
                    new Uint8Array(memory.buffer, result, 44).fill(0);
                    view().setInt32(result + 36, 60 * Math.round(world.offset(1000 * Number(seconds)) || 0), true);
                },
                n: (/** @type {number} */ zone, /** @type {number} */ summer, /** @type {number} */ name, /** @type {number} */ other) => {
                    view().setInt32(zone, 0, true);
                    view().setInt32(summer, 0, true);
                    view().setUint8(name, 0);
                    view().setUint8(other, 0);
                },
                o: () => 70,
                p: () => world.date(),
                q: refuse,
                r: refuse,
                s: refuse,
                t: () => {},
            },
        });
        const all = /** @type {Calls} */ (instance.exports);
        /** @private */
        this.api = /** @type {Record<keyof typeof NAMES, (...args: any[]) => number>} */ (
            Object.fromEntries(Object.entries(NAMES).map(([name, letter]) => [name, all[letter]]))
        );
        this.api.start();
        /** @private */
        this.runtime = this.api.newRuntime();
        this.api.setMemoryLimit(this.runtime, limits.memory);
        this.api.setMaxStackSize(this.runtime, limits.stack);
        /** @private */
        this.context = this.api.newContext(this.runtime, 0);
        if (!this.context) throw new Broken("QuickJS did not start");
        this.api.enableInterruptHandler(this.runtime);
        /** @private */
        this.nothing = this.api.getUndefined();
        /** @private Room for what a call passes by address. */
        this.scratch = this.api.malloc(64);
        // What comes before is that of the engine itself.
        this.maxPages = Math.ceil((this.scratch + limits.memory) / PAGE);
    }

    /**
     * Calls the engine. What goes wrong inside it, such as a stack of the device that is too small, breaks it for good.
     * @template T
     * @param {() => T} run
     * @returns {T}
     * @private
     */
    guard(run) {
        try {
            return run();
        } catch (error) {
            throw error instanceof Thrown || error instanceof Broken ? error : new Broken(String(error));
        }
    }

    /**
     * @param {string} text
     * @returns {{ at: number, length: number }} To be freed.
     * @private
     */
    write(text) {
        const bytes = new TextEncoder().encode(text);
        const at = this.api.malloc(bytes.length + 1);
        if (!at) throw new Broken("no more memory");
        const target = new Uint8Array(this.memory.buffer, at, bytes.length + 1);
        target.set(bytes);
        target[bytes.length] = 0;
        return { at, length: bytes.length };
    }

    /**
     * @param {number} value What a call gave.
     * @private
     */
    check(value) {
        const error = this.api.resolveException(this.context, value);
        if (!error) return value;
        this.release(value);
        throw new Thrown(error);
    }

    /**
     * Runs a script. The value it gives is to be released.
     * @param {string} code
     * @param {string} name The name of the script, in the errors.
     */
    evaluate(code, name) {
        return this.guard(() => {
            const source = this.write(code);
            const file = this.write(name);
            const value = this.api.evaluate(this.context, source.at, source.length, file.at, 0, 0);
            this.api.free(source.at);
            this.api.free(file.at);
            return this.check(value);
        });
    }

    /**
     * Calls a function of the engine. The value it gives is to be released.
     * @param {number} func
     * @param {number[]} args Values of the engine.
     */
    call(func, args) {
        return this.guard(() => {
            const view = new DataView(this.memory.buffer);
            args.forEach((arg, i) => {
                view.setUint32(this.scratch + 4 * i, arg, true);
            });
            return this.check(this.api.call(this.context, func, this.nothing, args.length, this.scratch));
        });
    }

    /** Runs all that waits for a promise. */
    runJobs() {
        this.guard(() => {
            const value = this.api.executePendingJob(this.runtime, -1, this.scratch);
            const context = new DataView(this.memory.buffer).getUint32(this.scratch, true);
            // It gives how many jobs ran or, when one was stopped, the error itself.
            if (this.api.getFloat64(this.context, value) >= 0) this.release(value);
            else throw new Thrown(context ? value : this.nothing);
        });
    }

    /** @param {number} object @param {string} name */
    property(object, name) {
        const key = this.text(name);
        const value = this.api.getProp(this.context, object, key);
        this.release(key);
        return value;
    }

    /** @param {number} value */
    number(value) {
        return this.api.newFloat64(this.context, value);
    }

    /** @param {string} value Without the character 0. */
    text(value) {
        const { at } = this.write(value);
        const result = this.api.newString(this.context, at);
        this.api.free(at);
        return result;
    }

    /** @param {number} value */
    readNumber(value) {
        return this.api.getFloat64(this.context, value);
    }

    /** @param {number} value */
    readText(value) {
        const at = this.api.getString(this.context, value);
        if (!at) return "";
        const bytes = new Uint8Array(this.memory.buffer);
        const text = new TextDecoder().decode(bytes.subarray(at, bytes.indexOf(0, at)));
        this.api.freeCString(this.context, at);
        return text;
    }

    /** @param {number} value */
    release(value) {
        this.api.freeValue(this.context, value);
    }

    /**
     * Makes an `ArrayBuffer` of the engine that nfox can read and write directly.
     * @param {number} length
     */
    share(length) {
        const at = this.api.malloc(length);
        if (!at) throw new Broken("no more memory");
        new Uint8Array(this.memory.buffer, at, length).fill(0);
        return {
            value: this.api.newArrayBuffer(this.context, at, length),
            /** To be asked again after each call: the memory moves when it grows. */
            bytes: () => new Uint8Array(this.memory.buffer, at, length),
        };
    }
}
