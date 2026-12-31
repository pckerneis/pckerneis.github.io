// The names that the code of an nfox page can use. https://github.com/pckerneis/nfox/blob/main/spec/api.md
// nfox writes this file: what is changed here is lost.

/** What is shown: a text goes left, a number goes right, `false` empties, `null` leaves the drawing. */
type Shown = string | number | boolean | bigint | null | undefined | void;
/** What is shown, and its colour. */
type Pair = [shown: Shown, colour?: number | null] | [shown: Shown];
/** Red, green and blue, each from 0 to 63: `[63, 33, 0]`, or three numbers that `map` gives. */
type Colour = readonly number[];
/** Called for each picture: `t` counts 8000 a second, then the column and the line where the key starts. */
type ForCell<T> = (t: number, x: number, y: number) => T;

/**
 * Shows a value in place of a key, a piece of the drawing. `""` is every other cell, `null` forgets the key.
 * @example show("###", () => score)
 */
declare function show(key: string, value: Shown | Pair | readonly (Shown | number)[] | ForCell<Shown | Pair | readonly (Shown | number)[]>): void;

/**
 * Gives a colour to a key: the ink from 0 to 15, plus 16 times the paper.
 * @example ink("###", 14)
 */
declare function ink(key: string, colour: number | null | ForCell<number | null | undefined | void>): void;

/**
 * Says what happens when a key is touched. A text that starts with `/` opens a page, and one that
 * starts with `https://` leads out of nfox.
 * @example touch("[ +1 ]", () => { n++ })
 */
declare function touch(key: string, action: `/${string}` | `https://${string}` | null | ForCell<unknown>): void;

/**
 * Says what happens in each cell that a finger goes over, once it landed on a key.
 * @example drag("░", (t, x, y) => { trail.push([x, y]) })
 */
declare function drag(key: string, action: null | ((t: number, x: number, y: number, first: boolean) => unknown)): void;

/**
 * Calls a function each time `t` passes a multiple of `ticks`: 8000 is a second.
 * @example every(256, () => { if (button.right) x++ })
 */
declare function every(ticks: number, action: null | ((t: number) => unknown)): void;

/**
 * What the sixteen colours look like.
 * @example palette[6] = [63, 33, 0]
 */
declare const palette: { [colour: number]: Colour | null | undefined | ((t: number) => Colour | null | undefined) };

/**
 * Sound: gives one byte, 8000 times a second.
 * @example audio = t => t * 440 / 8000 % 1 * 64 + 96
 */
declare var audio: ((t: number) => number) | null | undefined;

/** The buttons that are held: arrows, X for `a`, and the key on its left for `b`. Read them in `every(256, …)`. */
declare const button: {
    readonly up: boolean;
    readonly down: boolean;
    readonly left: boolean;
    readonly right: boolean;
    readonly a: boolean;
    readonly b: boolean;
};

/** Writes step by step, on a screen behind the page. */
interface Cursor {
    /** Goes to a cell. */
    at(x: number, y: number): Cursor;
    /** The colour of what comes next. */
    ink(colour: number, paper?: number): Cursor;
    /** Whether what comes next blinks. */
    blink(on?: boolean): Cursor;
    type(text: string | number): Cursor;
    /** Wipes the screen, and goes to its start. */
    clear(): Cursor;
    /** Wipes the line, from the cursor to its end. */
    erase(): Cursor;
    /** Waits, in ticks: 8000 is a second. */
    wait(ticks: number): Cursor;
    /** Waits as long as `n` characters take. */
    pad(n: number): Cursor;
    /** Makes the page at least that large, while the code runs for the first time. */
    screen(columns: number, lines: number): Cursor;
    /** In bauds, 14400 at first: ten bits per character. */
    speed: number;
    /** `true` when nothing is left to do. */
    readonly idle: boolean;
}
declare const cursor: Cursor;

/** Another page, for a tool. The person chooses it. It is there again the next time. */
declare const file: {
    open(): void;
    save(text: string): void;
    onOpen: (() => unknown) | null;
    readonly name: string | null;
    readonly text: string | null;
};

/** What is typed goes in an object of the page. */
interface Field {
    text?: string;
    caret?: number;
    anchor?: number;
    /** `true` for a text of several lines. */
    lines?: boolean;
    /** Called by the key Enter, in a field of one line. */
    onEnter?(t: number): unknown;
}
declare const keyboard: {
    /** Works only in a function of `touch`, or in `onEnter`. */
    open(field: Field): void;
    close(): void;
    readonly field: Field | null;
};

/** What the page keeps on this device for the next time: anything that JSON can write. */
declare var memory: { [name: string]: any };

/** What the link says: `"/tower?key=7"` gives `query.key`, the text `"7"`. */
declare const query: { readonly [name: string]: string | undefined };

/** What `pages.find` can ask. */
interface Criteria {
    by?: string;
    name?: string;
    tag?: string;
    remixOf?: string;
    after?: Date | number;
    before?: Date | number;
    sort?: "new" | "changed" | "name";
    limit?: number;
    skip?: number;
}
interface FoundPage {
    address: string;
    by: string;
    name: string;
    tags: string[];
    published: number;
    changed: number;
    remixOf: string | null;
    locked: boolean;
}
/** Other pages. `null` is no answer. */
declare const pages: {
    find(criteria?: Criteria): Promise<FoundPage[] | null>;
    read(address: string): Promise<string | null>;
};

/** The lines of the drawing, as they are in the file: `drawing[y][x]`. */
declare const drawing: readonly string[];

/** The 256 characters. */
declare const chars: string;
