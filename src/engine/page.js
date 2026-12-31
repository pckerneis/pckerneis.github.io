// The file of a page: how its text is read and written (spec/format.md).

import { cells, isKnown } from "./characters.js";
import { Mistake } from "./mistake.js";

/** The version of the rules of a page that this nfox knows (F6). */
export const VERSION = 1;
/** The largest and the smallest page (F15, F16). */
export const MAX_COLUMNS = 200;
export const MAX_LINES = 1000;
export const MIN_COLUMNS = 40;
/** Grey on black (F21). */
export const PLAIN = 7;

/**
 * @typedef {{ kind: "ink" | "paper", lines: string[] }} ColourMap
 *
 * @typedef {object} Page
 * @property {string[]} header The lines of the header, as they are in the file, or none when it says nothing.
 * @property {Record<string, string>} about What they say: the value of each field, by its name in small letters (F32).
 * @property {string} before The code that comes before the drawing.
 * @property {string[]} drawing The lines of the drawing, as they are in the file, but for `*∕`.
 * @property {string[]} lines The same, with one unit per cell.
 * @property {string} code That which comes after it, without the maps.
 * @property {ColourMap[]} maps The maps, as they were written.
 * @property {string} script What the engine runs: the whole text, so that lines are those of the file (F3).
 * @property {number} columns
 * @property {number} rows
 * @property {Uint8Array} colours One byte per cell: the ink, plus 16 times the paper.
 * @property {string[]} unknown The characters of the drawing that show as `?` (F14).
 */

const FIRST = /^[ \t]*\/\*[ \t]*nfox[ \t]*(\d*)[ \t]*(\*\/.*)?$/;
const FIELD = /^([a-z][\w-]*)[ \t]*:(.*)$/i;
const BLOCK = /^\/\* (drawing|ink|paper)$/;

/** @param {string} text */
const clean = text => text.replace(/^\ufeff/, "").replaceAll("\r", "");

/** @param {string} text */
const countLines = text => text.split("\n").length;

/** @param {string} body What is between the opening of a comment and its end. An end alone on its line is not a line. */
const linesOf = body => {
    const lines = body.split("\n");
    if (lines.at(-1) === "") lines.pop();
    return lines;
};

/**
 * Reads the text of a page.
 * @param {string} source
 * @returns {Page}
 * @throws {Mistake}
 */
export function readPage(source) {
    const text = clean(source);
    const lines = text.split("\n");
    const top = lines.findIndex(line => line.trim() !== "");
    const first = FIRST.exec(lines[top] ?? "");
    if (!first) return measure({ header: [], about: {}, before: "", drawing: linesOf(text), code: "", maps: [], script: "" }, 1);
    if (first[1] !== "" && Number(first[1]) !== VERSION)
        throw new Mistake(`this page is of version ${first[1]}, and this nfox knows version ${VERSION}`, top + 1);

    const start = lines.slice(0, top + 1).join("\n").length + 1;
    const end = text.indexOf("*/", first[2] ? start - 1 - first[2].length : start);
    if (end < 0) throw new Mistake("no */ closes the header", top + 1);
    const { header, about } = first[2] ? { header: [], about: {} } : readHeader(linesOf(text.slice(start, end)), top + 2);
    const { before, drawing, code, maps, line, places } = splitBlocks(text.slice(end + 2), countLines(text.slice(0, end)));
    return measure({ header, about, before, drawing, code, maps, script: text }, line, places);
}

/**
 * Reads what the page says of itself (F32, F33).
 * @param {string[]} lines
 * @param {number} firstLine The line of the file where they start.
 */
function readHeader(lines, firstLine) {
    /** @type {Map<string, string>} */
    const fields = new Map();
    let name = "";
    let blank = "";
    lines.forEach((line, i) => {
        if (line.trim() === "") {
            blank += "\n";
            return;
        }
        const field = FIELD.exec(line);
        if (field) {
            name = field[1].toLowerCase();
            fields.set(name, field[2].trim());
        } else if (name && /^\s/.test(line)) fields.set(name, `${fields.get(name)}\n${blank}${line.trim()}`.trim());
        else
            throw new Mistake('the header has lines such as "author: fox", and the drawing has its own comment, /* drawing', firstLine + i);
        blank = "";
    });
    const header = lines.map(line => line.trimEnd());
    return { header: fields.size > 0 ? header : [], about: Object.fromEntries(fields) };
}

/**
 * Takes the drawing and the maps out of what follows the header (F9, F19, F25).
 * @param {string} rest
 * @param {number} firstLine The line of the file where `rest` starts.
 */
function splitBlocks(rest, firstLine) {
    /** @type {ColourMap[]} */
    const maps = [];
    /** @type {number[]} */
    const places = [];
    /** @type {string[] | null} */
    let drawing = null;
    let line = 1;
    let before = "";
    let code = "";
    let at = rest.startsWith("\n") ? 1 : 0;
    let lineStart = at;
    // What directly follows the end of a comment on its line is not the start of a line.
    let whole = at === 1;
    while (lineStart < rest.length) {
        const lineEnd = rest.indexOf("\n", lineStart);
        const block = whole && lineEnd >= 0 ? BLOCK.exec(rest.slice(lineStart, lineEnd)) : null;
        whole = true;
        if (!block) {
            if (lineEnd < 0) break;
            lineStart = lineEnd + 1;
            continue;
        }
        const kind = block[1];
        const number = firstLine + countLines(rest.slice(0, lineStart)) - 1;
        const end = rest.indexOf("*/", lineEnd);
        if (end < 0) throw new Mistake(kind === "drawing" ? "no */ closes the drawing" : `no */ closes the map of ${kind}`, number);
        const lines = linesOf(rest.slice(lineEnd + 1, end));
        code += rest.slice(at, lineStart);
        if (kind === "drawing") {
            if (drawing) throw new Mistake("a page has only one drawing", number);
            checkEnd(rest.slice(end + 2), firstLine + countLines(rest.slice(0, end)) - 1);
            drawing = lines.map(text => text.replaceAll("*∕", "*/"));
            line = number + 1;
            before = code;
            code = "";
        } else {
            maps.push({ kind: kind === "ink" ? "ink" : "paper", lines });
            places.push(number + 1);
        }
        at = end + 2;
        if (rest[at] === "\n") at++;
        else whole = false;
        lineStart = at;
    }
    return { before, drawing: drawing ?? [], code: code + rest.slice(at), maps, line, places };
}

/**
 * Finds a drawing that was closed too early (F12).
 * @param {string} rest What follows its end.
 * @param {number} line That of its end.
 */
function checkEnd(rest, line) {
    const closing = /^[ \t]*\*\/[ \t]*$/m.exec(rest);
    const comment = rest.indexOf("/*");
    if (closing && (comment < 0 || closing.index < comment))
        throw new Mistake("a */ in the drawing closes it: write it *∕, with the character U+2215", line);
}

/**
 * Sizes a page and reads its maps.
 * @param {Pick<Page, "header" | "about" | "before" | "drawing" | "code" | "maps" | "script">} parts
 * @param {number} firstLine The line of the file where the drawing starts.
 * @param {number[]} [places] Those where the maps start.
 * @returns {Page}
 */
function measure(parts, firstLine, places = []) {
    const { drawing, maps } = parts;
    const rows = Math.max(1, drawing.length);
    if (rows > MAX_LINES) throw new Mistake(`the drawing has ${rows} lines, and ${MAX_LINES} at most are possible`, firstLine + MAX_LINES);
    let columns = MIN_COLUMNS;
    /** @param {number} width @param {number} line */
    const widen = (width, line) => {
        if (width > MAX_COLUMNS) throw new Mistake(`this line has ${width} columns, and ${MAX_COLUMNS} at most are possible`, line);
        columns = Math.max(columns, width);
    };
    const cut = drawing.map(cells);
    cut.forEach((line, y) => {
        widen(line.length, firstLine + y);
    });
    const used = maps.map(({ kind, lines }) => ({ kind, lines: lines.slice(0, rows).map(cells) }));
    used.forEach(({ lines }, i) => {
        lines.forEach((line, y) => {
            widen(line.length, places[i] + y);
        });
    });

    const colours = new Uint8Array(columns * rows).fill(PLAIN);
    used.forEach(({ kind, lines }, i) => {
        lines.forEach((line, y) => {
            for (let x = 0; x < line.length; x++) {
                if (line[x] === " ") continue;
                if (!/[0-9a-f]/i.test(line[x])) throw new Mistake(`"${line[x]}" is not a colour, from 0 to f`, places[i] + y);
                const value = Number.parseInt(line[x], 16);
                const cell = y * columns + x;
                colours[cell] = kind === "ink" ? (colours[cell] & 0xf0) | value : (colours[cell] & 0x0f) | (value << 4);
            }
        });
    });
    const unknown = [...new Set(drawing.join(""))].filter(char => !isKnown(char));
    return { ...parts, lines: cut, columns, rows, colours, unknown };
}

/**
 * The maps of a drawing that was painted (F26): ink then paper, without what is grey on black, nor the empty ones.
 * @param {Uint8Array} colours
 * @param {number} columns
 * @returns {ColourMap[]}
 */
export function mapsOf(colours, columns) {
    /** @param {"ink" | "paper"} kind @returns {ColourMap} */
    const map = kind => {
        const lines = [];
        for (let start = 0; start < colours.length; start += columns) {
            const values = Array.from(colours.subarray(start, start + columns), colour => (kind === "ink" ? colour & 15 : colour >> 4));
            const blank = kind === "ink" ? PLAIN : 0;
            lines.push(
                values
                    .map(value => (value === blank ? " " : value.toString(16)))
                    .join("")
                    .trimEnd(),
            );
        }
        while (lines.at(-1) === "") lines.pop();
        return { kind, lines };
    };
    return [map("ink"), map("paper")].filter(({ lines }) => lines.length > 0);
}

/**
 * Writes a page (F26).
 * @param {Pick<Page, "header" | "before" | "drawing" | "code" | "maps">} page
 */
export function writePage({ header, before, drawing, code, maps }) {
    let text = header.length > 0 ? [`/* nfox ${VERSION}`, ...header, "*/", ""].join("\n") : `/* nfox ${VERSION} */\n`;
    /** @param {string} code A line that would open the drawing or a map gets a space, and stays code (F25). */
    const add = code => {
        text += code.replace(/^\/\* (?:drawing|ink|paper)$/gm, "$& ");
        if (!text.endsWith("\n")) text += "\n";
    };
    add(before);
    text += ["/* drawing", ...drawing.map(line => line.replaceAll("*/", "*∕")), "*/", ""].join("\n");
    add(code);
    for (const map of maps) text += [`/* ${map.kind}`, ...map.lines, "*/", ""].join("\n");
    return text;
}
