// Addresses (P1, P15) and what they say to the page that they open (P7, N61 to N63).

/** How much a link can say, counted after its `?` (Q10). */
export const MAX_QUERY = 1000;
/** How long an address that leads out of nfox can be (Q11). */
export const MAX_WEB = 500;

/** @param {string} text */
const decode = text => {
    const spaced = text.replaceAll("+", " ");
    try {
        return decodeURIComponent(spaced);
    } catch {
        return spaced;
    }
};

/**
 * @param {string} text What follows the `?`.
 * @returns {Record<string, string>}
 */
export function readQuery(text) {
    /** @type {Map<string, string>} */
    const query = new Map();
    for (const part of text.split("&")) {
        if (part === "") continue;
        const equal = part.indexOf("=");
        query.set(decode(equal < 0 ? part : part.slice(0, equal)), equal < 0 ? "" : decode(part.slice(equal + 1)));
    }
    return Object.fromEntries(query);
}

/**
 * @param {string} address `/page` or `/username/page`, and maybe `?` and a query.
 * @returns {{ user: string | null, name: string, query: string } | null} Nothing when it is not an address.
 */
export function readAddress(address) {
    const mark = address.indexOf("?");
    const path = mark < 0 ? address : address.slice(0, mark);
    const parts = path.split("/");
    if (parts.shift() !== "" || parts.length > 2 || parts.includes("")) return null;
    const name = parts.pop();
    if (name === undefined) return null;
    return { user: parts[0] ?? null, name, query: mark < 0 ? "" : address.slice(mark + 1) };
}

/**
 * An address that leads out of nfox (P16), as browsers write it: what a person reads is where they go.
 * @param {string} address
 * @returns {string | null} Nothing when it cannot be opened (N24).
 */
export function readWeb(address) {
    const url = URL.canParse(address) ? new URL(address) : null;
    // A name before the host, as in https://bank.example@fox.example/, only hides where it leads.
    if (url?.protocol !== "https:" || url.username || url.password) return null;
    return url.href.length > MAX_WEB ? null : url.href;
}
