// The keys that move and erase in a field, the same everywhere (N44 to N50).

/** @typedef {{ text: string, caret: number, anchor: number }} State */

/** @param {string} text @param {number} at */
const lineStart = (text, at) => text.lastIndexOf("\n", at - 1) + 1;
/** @param {string} text @param {number} at */
const lineEnd = (text, at) => {
    const end = text.indexOf("\n", at);
    return end < 0 ? text.length : end;
};
/** @param {string} text @param {number} at */
const wordStart = (text, at) => at - (/\S*\s*$/.exec(text.slice(0, at))?.[0].length ?? 0);
/** @param {string} text @param {number} at */
const wordEnd = (text, at) => at + (/^\s*\S*/.exec(text.slice(at))?.[0].length ?? 0);

/**
 * @param {State} state
 * @param {string} key The name that browsers give it.
 * @param {{ shift?: boolean, ctrl?: boolean }} [held]
 * @returns {State | null} Nothing when this key does nothing in a field.
 */
export function edit({ text, caret, anchor }, key, { shift = false, ctrl = false } = {}) {
    /** @param {number} to @returns {State} */
    const go = to => ({ text, caret: to, anchor: shift ? anchor : to });
    /** @param {number} from @param {number} to @returns {State} */
    const erase = (from, to) => ({ text: text.slice(0, from) + text.slice(to), caret: from, anchor: from });
    const first = Math.min(caret, anchor);
    const last = Math.max(caret, anchor);
    const selected = first !== last;
    switch (key) {
        case "ArrowLeft":
            if (selected && !shift && !ctrl) return go(first);
            return go(ctrl ? wordStart(text, caret) : Math.max(0, caret - 1));
        case "ArrowRight":
            if (selected && !shift && !ctrl) return go(last);
            return go(ctrl ? wordEnd(text, caret) : Math.min(text.length, caret + 1));
        case "ArrowUp": {
            const start = lineStart(text, caret);
            if (start === 0) return go(0);
            const above = lineStart(text, start - 1);
            return go(Math.min(above + caret - start, start - 1));
        }
        case "ArrowDown": {
            const end = lineEnd(text, caret);
            if (end === text.length) return go(end);
            return go(Math.min(end + 1 + caret - lineStart(text, caret), lineEnd(text, end + 1)));
        }
        case "Home":
            return go(ctrl ? 0 : lineStart(text, caret));
        case "End":
            return go(ctrl ? text.length : lineEnd(text, caret));
        case "Backspace":
            if (selected) return erase(first, last);
            return erase(ctrl ? wordStart(text, caret) : Math.max(0, caret - 1), caret);
        case "Delete":
            if (selected) return erase(first, last);
            return erase(caret, ctrl ? wordEnd(text, caret) : Math.min(text.length, caret + 1));
        case "a":
            return ctrl ? { text, caret: text.length, anchor: 0 } : null;
        default:
            return null;
    }
}
