// The pages of this browser, and what pages keep in it.

/** @import { Store } from "../shell/shell.js" */

const PAGE = "nfox/page/";
const MEMORY = "nfox/memory/";

/** @param {Storage} storage @param {() => number} date @returns {Store} */
export function openStore(storage, date) {
    /** @param {string} key @param {string} text */
    const write = (key, text) => {
        try {
            storage.setItem(key, text);
            return true;
        } catch {
            // There is no more room, or the browser keeps nothing.
            return false;
        }
    };
    /** A page is kept with the date of its last change on a first line. @param {string} name */
    const find = name => {
        const kept = storage.getItem(PAGE + name);
        if (kept === null) return null;
        const end = kept.indexOf("\n");
        return { changed: Number(kept.slice(0, end)), text: kept.slice(end + 1) };
    };
    return {
        list: () =>
            Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? "")
                .filter(key => key.startsWith(PAGE))
                .map(key => key.slice(PAGE.length))
                .map(name => ({ name, changed: find(name)?.changed ?? 0 })),
        read: name => find(name)?.text ?? null,
        // Two changes in the same millisecond are two changes.
        write: (name, text) => write(PAGE + name, `${Math.max(date(), (find(name)?.changed ?? 0) + 1)}\n${text}`),
        has: name => storage.getItem(PAGE + name) !== null,
        rename(name, to) {
            for (const [from, into] of [
                [PAGE + name, PAGE + to],
                [`${MEMORY}page:${name}`, `${MEMORY}page:${to}`],
            ]) {
                const kept = storage.getItem(from);
                // The place of the first is needed for the second.
                storage.removeItem(from);
                if (kept === null) storage.removeItem(into);
                else storage.setItem(into, kept);
            }
        },
        remove(name) {
            storage.removeItem(PAGE + name);
            storage.removeItem(`${MEMORY}page:${name}`);
        },
        stamp: name => find(name)?.changed ?? null,
        memory: key => storage.getItem(MEMORY + key),
        remember(key, text) {
            if (text !== null) return write(MEMORY + key, text);
            storage.removeItem(MEMORY + key);
            return true;
        },
    };
}
