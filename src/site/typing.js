// What is typed with the keyboard of a phone, an accent that waits for its letter, or a way to write that has a window of
// its own: the browser needs a field for it. This one is never seen, and what changes in it goes to nfox.

/** Something to erase, so that erasing is told. */
const START = "  ";
/** Beyond this length, the field starts again. */
const LONG = 200;

/**
 * What to erase before the end, then what to type, to go from one text to another.
 * @param {string} before
 * @param {string} after
 */
export function difference(before, after) {
    let same = 0;
    while (same < before.length && before[same] === after[same]) same++;
    return { erased: before.length - same, typed: after.slice(same) };
}

export class Typing {
    /**
     * @param {HTMLTextAreaElement} field
     * @param {(text: string) => void} type
     * @param {() => void} erase
     */
    constructor(field, type, erase) {
        /** @private */
        this.field = field;
        /** @private */
        this.before = START;
        field.addEventListener("input", event => {
            const { erased, typed } = difference(this.before, field.value);
            for (let i = 0; i < erased; i++) erase();
            if (typed !== "") type(typed);
            this.before = field.value;
            if (event instanceof InputEvent && event.isComposing) return;
            if (field.value.length > LONG || field.value.length < START.length) this.clear();
        });
        field.addEventListener("compositionend", () => this.clear());
        field.addEventListener("paste", event => {
            event.preventDefault();
            type(event.clipboardData?.getData("text/plain").replaceAll("\r\n", "\n") ?? "");
        });
    }

    /** @private */
    clear() {
        this.field.value = START;
        this.before = START;
    }

    get isOpen() {
        return document.activeElement === this.field;
    }

    /** Phones show their keyboard only while they handle what a finger did. @param {boolean} open */
    set(open) {
        if (open === this.isOpen) return;
        if (!open) return this.field.blur();
        this.clear();
        this.field.focus({ preventScroll: true });
        this.field.setSelectionRange(START.length, START.length);
    }
}
