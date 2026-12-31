// Share links: the page is in the link, and nothing is hosted (F30, F31).

/** Where nfox is (S6). */
export const SITE = "https://pckerneis.github.io/nfox/";
/** The largest text of a page in a link, once unpacked. */
export const MAX_TEXT = 4 * 1024 * 1024;
/** Beyond, some apps cut a link, then nfox refuses to make it (E16). */
export const LONG_LINK = 2000;
export const MAX_LINK = 32000;
const TURNS = 600000;
const SALT = 16;
const NONCE = 12;

/** @param {Uint8Array} bytes */
const toBase64 = bytes => {
    let text = "";
    for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
};
/** @param {string} text */
const fromBase64 = text => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));

/**
 * @param {Uint8Array<ArrayBuffer>} bytes
 * @param {CompressionStream | DecompressionStream} stream
 * @param {number} most
 */
async function pass(bytes, stream, most) {
    const writer = stream.writable.getWriter();
    // What goes wrong here is told by the reader too.
    writer.write(bytes).catch(() => {});
    writer.close().catch(() => {});
    /** @type {Uint8Array[]} */
    const parts = [];
    let length = 0;
    const reader = stream.readable.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > most) {
            await reader.cancel();
            throw new Error("too large");
        }
        parts.push(value);
    }
    const result = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
        result.set(part, at);
        at += part.length;
    }
    return result;
}

/** @param {string} password @param {Uint8Array<ArrayBuffer>} salt */
async function keyOf(password, salt) {
    const secret = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, [
        "deriveKey",
    ]);
    return crypto.subtle.deriveKey(
        { name: "PBKDF2", hash: "SHA-256", salt, iterations: TURNS },
        secret,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
    );
}

/**
 * @param {{ name: string, text: string }} page
 * @param {string} [password]
 */
export async function makeLink({ name, text }, password) {
    const bytes = await pass(new TextEncoder().encode(`${name}\n${text}`), new CompressionStream("deflate"), Infinity);
    if (!password) return `${SITE}#~1${toBase64(bytes)}`;
    const salt = crypto.getRandomValues(new Uint8Array(SALT));
    const nonce = crypto.getRandomValues(new Uint8Array(NONCE));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, await keyOf(password, salt), bytes));
    const all = new Uint8Array(SALT + NONCE + sealed.length);
    all.set(salt);
    all.set(nonce, SALT);
    all.set(sealed, SALT + NONCE);
    return `${SITE}#~2${toBase64(all)}`;
}

/** @param {string} link @returns {"open" | "locked" | null} */
export const kindOfLink = link => {
    const kind = /#~([12])[\w-]+$/.exec(link)?.[1];
    return kind === "1" ? "open" : kind === "2" ? "locked" : null;
};

/**
 * Reads a link, whatever the address of nfox before its `#`.
 * @param {string} link
 * @param {string} [password]
 * @returns {Promise<{ name: string, text: string } | null>} Nothing when it cannot be read, or not with this password.
 */
export async function readLink(link, password = "") {
    const [, kind, data] = /#~([12])([\w-]+)$/.exec(link) ?? [];
    if (!kind) return null;
    try {
        let bytes = fromBase64(data);
        if (kind === "2") {
            const key = await keyOf(password, bytes.slice(0, SALT));
            const iv = bytes.slice(SALT, SALT + NONCE);
            bytes = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, bytes.slice(SALT + NONCE)));
        }
        const all = await pass(bytes, new DecompressionStream("deflate"), MAX_TEXT + 1000);
        const text = new TextDecoder("utf-8", { fatal: true }).decode(all);
        const end = text.indexOf("\n");
        if (end < 0 || all.length > MAX_TEXT + new TextEncoder().encode(text.slice(0, end + 1)).length) return null;
        return { name: text.slice(0, end), text: text.slice(end + 1) };
    } catch {
        return null;
    }
}
