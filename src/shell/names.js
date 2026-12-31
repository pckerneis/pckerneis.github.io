// The names of pages, and those of their files (P13, F29).

/** @param {string} name @returns {string | null} What is wrong with it, or nothing. */
export function wrongName(name) {
    if (name.trim() === "") return "a page needs a name";
    if ([...name].length > 40) return "a name has 40 characters at most";
    const char = /[/#?%\\:]/.exec(name)?.[0];
    return char ? `a name cannot have ${char}` : null;
}

/** Makes a name of another text: what a name cannot have becomes `-`, and it is cut. @param {string} text */
export const toName = text => [...text.replace(/[/#?%\\:]/g, "-")].slice(0, 40).join("");

/** @param {string} char */
const percent = char => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`;

/** @param {string} name */
export const toFileName = name =>
    `${name
        .replace(/[<>:"|?*\\/%\u0000-\u001f]/g, percent)
        .replace(/^\./, percent)
        .replace(/[. ]$/, percent)}.js`;

/** @param {string} file @returns {string | null} Nothing when it is not the file of a page. */
export const fromFileName = file =>
    /^[^.].*\.js$/.test(file)
        ? file.slice(0, -3).replace(/%([0-9A-Fa-f]{2})/g, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
        : null;

/**
 * A name that is not taken: `night`, then `night 2`, `night 3`…
 * @param {string} name
 * @param {(name: string) => boolean} isTaken
 */
export function freeName(name, isTaken) {
    if (!isTaken(name)) return name;
    const base = name.replace(/ \d+$/, "");
    for (let i = 2; ; i++) {
        const next = `${[...base].slice(0, 39 - `${i}`.length).join("")} ${i}`;
        if (!isTaken(next)) return next;
    }
}
