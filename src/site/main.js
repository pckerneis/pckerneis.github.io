// nfox in a browser.

import { CELL, sizeFor } from "../shell/fit.js";
import { readFont } from "../shell/font.js";
import { kindOfLink } from "../shell/link.js";
import { Shell } from "../shell/shell.js";
import { Canvas } from "./pixels.js";
import { Speaker } from "./speaker.js";
import { openStore } from "./store.js";
import { Typing } from "./typing.js";
import { layOut } from "./view.js";

/** The folder of nfox. */
const HERE = new URL("../../", import.meta.url);

/** @param {string} path */
const get = async path => {
    const answer = await fetch(new URL(path, HERE));
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer;
};

const canvas = /** @type {HTMLCanvasElement} */ (document.querySelector("canvas"));
const field = /** @type {HTMLTextAreaElement} */ (document.querySelector("textarea"));

const [module, font, examples] = await Promise.all([
    get("vendor/quickjs/quickjs.wasm")
        .then(answer => answer.arrayBuffer())
        .then(bytes => WebAssembly.compile(bytes)),
    get("spec/font.hex")
        .then(answer => answer.text())
        .then(readFont),
    get("pages/index.json")
        .then(answer => answer.json())
        .then((/** @type {string[]} */ names) =>
            Promise.all(names.map(async name => ({ name, text: await (await get(`pages/${encodeURIComponent(name)}.js`)).text() }))),
        ),
]);

const screen = new Canvas(canvas, font);
const speaker = new Speaker();
let scale = 1;
let touch = matchMedia("(pointer: coarse)").matches;

/** Some browsers refuse to keep anything: nfox plays all the same. */
const storage = (() => {
    try {
        localStorage.getItem("nfox");
        return localStorage;
    } catch {
        return null;
    }
})();
/** @type {Map<string, string>} */
const passing = new Map();
/** @type {Storage} */
const nothing = {
    get length() {
        return passing.size;
    },
    key: i => [...passing.keys()][i] ?? null,
    getItem: key => passing.get(key) ?? null,
    setItem: (key, text) => void passing.set(key, text),
    removeItem: key => void passing.delete(key),
    clear: () => passing.clear(),
};

/** A site made by `nfox site` opens on a page of its own (E19). */
const home = document.querySelector("meta[name=nfox-home]")?.getAttribute("content") ?? undefined;
/** What the author of the site chose, if anything. @param {string} name */
const chosen = name => {
    const text = document.querySelector(`meta[name=${name}]`)?.getAttribute("content");
    return text ? Number(text) : undefined;
};
/** What characters have to fit in (E21). Only once: some browsers count the screen in pixels that their zoom changes. */
const side = touch ? Math.min(window.screen.width, window.screen.height) : window.screen.width;
const fontSize = chosen("nfox-font-size") ?? CELL.height;
const minColumns = chosen("nfox-min-columns");
const size = minColumns === undefined ? sizeFor(fontSize, side) : fontSize;
const least = minColumns === undefined ? undefined : { columns: minColumns, side };

const shell = new Shell({
    module,
    store: openStore(storage ?? nothing, () => Date.now()),
    examples,
    grid(pad) {
        const ratio = devicePixelRatio;
        const grid = layOut(pad, {
            width: Math.floor(innerWidth * ratio),
            height: Math.floor(innerHeight * ratio),
            seen: Math.floor((visualViewport?.height ?? innerHeight) * ratio),
            ratio,
            size,
            least,
        });
        ({ scale } = grid);
        return grid;
    },
    get touch() {
        return touch;
    },
    now: () => performance.now(),
    date: () => Date.now(),
    offset: date => -new Date(date).getTimezoneOffset(),
    seed: () => crypto.getRandomValues(new Int32Array(1))[0],
    copy: text =>
        navigator.clipboard.writeText(text).then(
            () => true,
            () => false,
        ),
    async visit(address) {
        // With "noopener", a browser does not say whether it opened.
        window.open(address, "_blank", "noopener,noreferrer");
        return true;
    },
    play: bytes => speaker.play(bytes),
    open: () => speaker.open(),
    home,
    notes: storage ? [] : ["this browser keeps nothing: your pages will be lost"],
    quit: null,
});

const typing = new Typing(
    field,
    text => shell.type(text),
    () => shell.key({ key: "Backspace", down: true }),
);

/** After what the person did: the keyboard of a phone comes and goes, and the browser knows where to go back. */
const after = () => {
    typing.set(shell.isTyping);
    if (!shell.isStart && history.state !== "in") history.pushState("in", "");
};

/** @param {PointerEvent | WheelEvent} event */
const cellAt = event => {
    const place = canvas.getBoundingClientRect();
    return /** @type {const} */ ([
        Math.floor(((event.clientX - place.left) / place.width) * screen.width) / CELL.width,
        Math.min(screen.height - 1, Math.floor(((event.clientY - place.top) / place.height) * screen.height)) / CELL.height,
    ]);
};

addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    touch = event.pointerType !== "mouse";
    speaker.wake();
    const [x, y] = cellAt(event).map(Math.floor);
    shell.down(x, y, event.pointerId);
});
addEventListener("pointermove", event => {
    if (event.buttons === 0) return;
    const [x, y] = cellAt(event).map(Math.floor);
    shell.move(x, y, event.pointerId);
});
/** @param {PointerEvent} event */
const up = event => {
    if (event.button > 0) return;
    // Phones allow sound when a finger leaves, not when it comes.
    speaker.wake();
    const [x, y] = cellAt(event).map(Math.floor);
    shell.up(x, y, event.pointerId);
    after();
};
addEventListener("pointerup", up);
addEventListener("pointercancel", up);
// The field would lose what is typed, and phones would zoom.
for (const name of ["mousedown", "touchstart", "touchend", "contextmenu", "dblclick"])
    addEventListener(name, event => event.preventDefault(), { passive: false });

let turned = { x: 0, y: 0 };
addEventListener(
    "wheel",
    event => {
        // A browser zooms with Ctrl.
        if (event.ctrlKey) return;
        event.preventDefault();
        const line = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? (CELL.height * scale) / devicePixelRatio : 1;
        turned.x += (2 * event.deltaX) / line;
        turned.y += event.deltaY / line;
        const [x, y] = [Math.trunc(turned.x), Math.trunc(turned.y)];
        turned = { x: turned.x - x, y: turned.y - y };
        if (x !== 0 || y !== 0) shell.wheel(x, y);
    },
    { passive: false },
);

addEventListener("keydown", event => {
    const { key, code, shiftKey, altKey } = event;
    const ctrl = event.ctrlKey || event.metaKey;
    // A letter that is being composed, or the keyboard of a phone: the field tells it.
    if (event.isComposing || key === "Unidentified" || key === "Process" || key === "Dead") return;
    const isTyping = shell.isTyping;
    // What belongs to the browser stays there.
    if (ctrl && !(isTyping && (key.length > 1 || key.toLowerCase() === "a"))) return;
    if (/^F\d+$/.test(key) || (altKey && key.length > 1)) return;
    touch = false;
    speaker.wake();
    // A letter goes to the field, and comes from it.
    if (!isTyping || key.length > 1) event.preventDefault();
    if (isTyping && key.length === 1 && !ctrl) return;
    shell.key({ key, place: code, down: true, shift: shiftKey, ctrl });
    after();
});
addEventListener("keyup", ({ key, code }) => shell.key({ key, place: code, down: false }));

for (const name of /** @type {const} */ (["copy", "cut"]))
    addEventListener(name, event => {
        const selected = shell.isTyping ? shell.play?.selected : "";
        if (!selected) return;
        event.preventDefault();
        event.clipboardData?.setData("text/plain", selected);
        if (name === "cut") shell.key({ key: "Backspace", down: true });
    });

addEventListener("blur", () => shell.play?.release());
addEventListener("pagehide", () => shell.leave());
document.addEventListener("visibilitychange", () => {
    if (document.hidden) shell.leave();
});
addEventListener("popstate", () => {
    if (shell.isStart) return;
    shell.back();
    after();
});

/** Opens the share link that the address is, if it is one (E15). */
const openLink = async () => {
    if (kindOfLink(location.hash) === null) return;
    await shell.openLink(location.hash);
    after();
};
addEventListener("hashchange", () => void openLink());

let seen = 0;
visualViewport?.addEventListener("resize", () => {
    const { height } = /** @type {VisualViewport} */ (visualViewport);
    // The keyboard of the phone was put away by its own key (N50).
    if (touch && typing.isOpen && seen < 0.8 * innerHeight && height > 0.9 * innerHeight) {
        shell.hideKeyboard();
        typing.set(shell.isTyping);
    }
    seen = height;
});

const frame = () => {
    requestAnimationFrame(frame);
    const picture = shell.frame();
    screen.show(picture, scale);
    const ratio = devicePixelRatio;
    const width = screen.width * scale;
    const { style } = canvas;
    style.width = `${width / ratio}px`;
    style.height = `${(screen.height * scale) / ratio}px`;
    style.left = `${Math.max(0, Math.floor((innerWidth * ratio - width) / 2)) / ratio}px`;
    style.top = `${visualViewport?.offsetTop ?? 0}px`;
    // A page can close its field by itself.
    if (typing.isOpen && !shell.isTyping) typing.set(false);
    // The address is a link only while what it opens is on screen.
    if (location.hash !== "" && shell.isHome && shell.message === "") history.replaceState(history.state, "", location.pathname);
};

shell.start();
await openLink();
frame();
const preview = document.querySelector("meta[name=nfox-preview]")?.getAttribute("content");
// A preview follows the files of its author (T20), and has to be seen only while it is served.
if (preview) (await import("./preview.js")).follow(preview, examples);
// Without a network, nfox opens all the same (E7).
else if (isSecureContext) navigator.serviceWorker?.register(new URL("offline.js", HERE)).catch(() => {});
