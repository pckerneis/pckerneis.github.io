// Plays sound in the browser (C10 to C12).

import { Sound } from "../shell/sound.js";

export class Speaker {
    /** @private @type {AudioContext | null} */
    context = null;
    /** @private @type {AudioWorkletNode | null} */
    node = null;
    /** @private @type {Sound | null} */
    sound = null;
    /** @private Whether this browser cannot play. */
    failed = false;

    /** The person did something: browsers allow no sound before (C12). */
    wake() {
        if (this.context) {
            // A phone stops it when it rings, for example.
            if (this.context.state !== "running") this.context.resume().catch(() => {});
            return;
        }
        const context = new AudioContext({ latencyHint: "interactive" });
        this.context = context;
        context.audioWorklet.addModule(new URL("queue.js", import.meta.url)).then(
            () => {
                this.node = new AudioWorkletNode(context, "queue", { numberOfInputs: 0, outputChannelCount: [1] });
                this.node.connect(context.destination);
                this.sound = new Sound(context.sampleRate);
            },
            () => {
                this.failed = true;
            },
        );
    }

    /** For a page that starts: `Infinity` while what is played is lost (C12). Before the person does something, nothing waits. */
    open() {
        if (!this.context || this.failed) return 0;
        return this.node && this.context.state === "running" ? 0 : Infinity;
    }

    /** @param {Uint8Array} bytes */
    play(bytes) {
        if (!this.node || !this.sound || this.context?.state !== "running") return;
        const samples = this.sound.convert(bytes);
        this.node.port.postMessage(samples, [samples.buffer]);
    }
}
