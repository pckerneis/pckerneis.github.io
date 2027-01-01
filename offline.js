// Keeps nfox on the device, so that it opens without a network (E7). What is on the site is always the first choice.

const KEPT = "nfox";
const FILES = [
    "./",
    "manifest.json",
    "icon.png",
    "spec/font.hex",
    "vendor/quickjs/quickjs.wasm",
    "pages/index.json",
    "src/engine/address.js",
    "src/engine/characters.js",
    "src/engine/colours.js",
    "src/engine/engine.js",
    "src/engine/mistake.js",
    "src/engine/page.js",
    "src/engine/prelude.js",
    "src/engine/quickjs.js",
    "src/shell/bar.js",
    "src/shell/choice.js",
    "src/shell/edit.js",
    "src/shell/fit.js",
    "src/shell/font.js",
    "src/shell/link.js",
    "src/shell/names.js",
    "src/shell/pad.js",
    "src/shell/play.js",
    "src/shell/screen.js",
    "src/shell/shell.js",
    "src/shell/sound.js",
    "src/site/main.js",
    "src/site/pixels.js",
    "src/site/queue.js",
    "src/site/speaker.js",
    "src/site/store.js",
    "src/site/typing.js",
    "src/site/view.js",
    "pages/home.js",
    "pages/la-silice.js",
    "pages/reverie-subaquatique.js",
    "pages/society.js",
    "pages/sortie-de-secours.js"
];

/** How long the network has to answer when a file is kept, in milliseconds. */
const PATIENCE = 4000;

self.addEventListener("install", event => {
    const files = FILES.map(file => new Request(file, { cache: "no-cache" }));
    event.waitUntil(
        caches
            .open(KEPT)
            .then(cache => cache.addAll(files))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

/** Other sites can be under the same address, and are none of its business. */
const OURS = new Set(FILES.map(file => new URL(file, self.registration.scope).href));

/** @param {Request} request */
const answer = async request => {
    const cache = await caches.open(KEPT);
    const kept = await cache.match(request, { ignoreSearch: true });
    try {
        const signal = kept ? AbortSignal.timeout(PATIENCE) : undefined;
        const fresh = await fetch(request.url, { cache: "no-cache", signal });
        if (fresh.ok) await cache.put(request.url, fresh.clone());
        return fresh.ok || !kept ? fresh : kept;
    } catch (error) {
        if (kept) return kept;
        throw error;
    }
};

self.addEventListener("fetch", event => {
    const { request } = event;
    if (request.method === "GET" && OURS.has(request.url.replace(/[?#].*$/, ""))) event.respondWith(answer(request));
});
