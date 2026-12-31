// The 256 characters of nfox, and what becomes of the others (C2, C3 and C5).

/** The 256 characters, in the order of their codes. */
export const CHARS =
    " ☺☻♥♦♣♠•◘○◙♂♀♪♫☼" +
    "►◄↕‼¶§▬↨↑↓→←∟↔▲▼" +
    " !\"#$%&'()*+,-./" +
    "0123456789:;<=>?" +
    "@ABCDEFGHIJKLMNO" +
    "PQRSTUVWXYZ[\\]^_" +
    "`abcdefghijklmno" +
    "pqrstuvwxyz{|}~⌂" +
    "ÇüéâäàåçêëèïîìÄÅ" +
    "ÉæÆôöòûùÿÖÜ¢£¥₧ƒ" +
    "áíóúñÑªº¿⌐¬½¼¡«»" +
    "░▒▓│┤╡╢╖╕╣║╗╝╜╛┐" +
    "└┴┬├─┼╞╟╚╔╩╦╠═╬╧" +
    "╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀" +
    "αßΓπΣσµτΦΘΩδ∞φε∩" +
    "≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";

/** The code of the space that nfox writes, and that of `?`. */
export const SPACE = 32;
export const UNKNOWN = 63;

/** @type {Map<string, number>} */
const codes = new Map([...CHARS].map((char, code) => [char, code]));
codes.set(" ", SPACE);

/** @param {string} char One character. */
export const isKnown = char => codes.has(char);

/**
 * The code of a character, or that of `?` when it is not one of the 256.
 * @param {string} char
 */
export const codeOf = char => codes.get(char) ?? UNKNOWN;

/**
 * A text with one unit per cell: what takes two units in JavaScript is never one of the 256, and becomes `?`.
 * @param {string} line
 */
export const cells = line => line.replace(/[\ud800-\udbff][\udc00-\udfff]/g, "?");

/** @type {Map<string, string>} */
const nearest = new Map();
for (const [from, to] of [
    ["“”„", '"'],
    ["‘’", "'"],
    ["‚", ","],
    ["‐‑‒–―−", "-"],
    ["×", "x"],
    ["œ", "oe"],
    ["Œ", "OE"],
    ["\u03bc", "µ"],
    ["β", "ß"],
    ["●", "•"],
    ["▪", "■"],
    ["▶", "►"],
    ["◀", "◄"],
])
    for (const char of from) nearest.set(char, to);
[..."╭╮╰╯━┃┏┓┗┛┣┫┳┻╋"].forEach((char, i) => {
    nearest.set(char, "┌┐└┘─│┌┐└┘├┤┬┴┼"[i]);
});

/**
 * Turns what is typed, pasted or imported into the characters of nfox (C5). Ends of lines and tabs stay: who calls says
 * what becomes of them.
 * @param {string} text
 * @param {boolean} [typed] Whether it goes in a text, and not in a drawing that has to stay aligned.
 */
export function toCharacters(text, typed = false) {
    let result = "";
    for (const char of text.normalize("NFC")) {
        if (codes.has(char) || char === "\n" || char === "\t") result += char;
        else if (char === "—") result += typed ? "--" : "-";
        else if (nearest.has(char)) result += nearest.get(char);
        // Other spaces are spaces: that is their form in NFKD, or they are invisible.
        else if (!/[\p{C}\p{M}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(char)) {
            const plain = char.normalize("NFKD").replace(/\p{M}/gu, "");
            result += plain !== "" && [...plain].every(isKnown) ? plain : "?";
        }
    }
    return result;
}
