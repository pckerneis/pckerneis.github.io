// Plays samples one after the other, where the browser makes sound. It runs apart from the rest: nothing is shared.

/** Beyond this time, in seconds, what waits is dropped: sound would come too late (T15). */
const LONGEST = 0.25;
const KEPT = 0.1;

class Queue extends AudioWorkletProcessor {
    constructor() {
        super();
        /** @type {Float32Array[]} */
        this.blocks = [];
        this.waiting = 0;
        this.at = 0;
        /** @param {MessageEvent<Float32Array>} event */
        this.port.onmessage = ({ data }) => {
            this.blocks.push(data);
            this.waiting += data.length;
            if (this.waiting > LONGEST * sampleRate) this.skip(this.waiting - Math.floor(KEPT * sampleRate));
        };
    }

    /** @param {number} length */
    skip(length) {
        this.at += length;
        this.waiting -= length;
        while (this.blocks.length > 0 && this.at >= this.blocks[0].length) this.at -= this.blocks.shift()?.length ?? 0;
    }

    /** @param {Float32Array[][]} _inputs @param {Float32Array[][]} outputs */
    process(_inputs, [[output]]) {
        for (let done = 0; done < output.length && this.waiting > 0; ) {
            const block = this.blocks[0].subarray(this.at, this.at + output.length - done);
            output.set(block, done);
            done += block.length;
            this.skip(block.length);
        }
        return true;
    }
}

registerProcessor("queue", Queue);
