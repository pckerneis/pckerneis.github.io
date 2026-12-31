// From the bytes of a page to the sound that a device plays (C10, C11).

/** What is under this is taken out, in Hz. */
const LOWEST = 20;

export class Sound {
    /** @param {number} rate What the device plays, in samples per second. */
    constructor(rate) {
        this.rate = rate;
        /** @private Where the next sample is, in parts of a byte: there are as many as `rate`. */
        this.at = 0;
        /** @private */
        this.keep = Math.exp((-2 * Math.PI * LOWEST) / rate);
        /** @private */
        this.before = 0;
        /** @private */
        this.result = 0;
    }

    /**
     * Each byte is held until the next one, without smoothing.
     * @param {Uint8Array} bytes
     * @returns {Float32Array<ArrayBuffer>} From -1 to 1.
     */
    convert(bytes) {
        const samples = new Float32Array(Math.max(0, Math.ceil((bytes.length * this.rate - this.at) / 8000)));
        for (let i = 0; i < samples.length; i++, this.at += 8000) {
            const level = (bytes[Math.floor(this.at / this.rate)] - 128) / 128;
            this.result = this.keep * (this.result + level - this.before);
            this.before = level;
            samples[i] = Math.max(-1, Math.min(1, this.result));
        }
        this.at -= bytes.length * this.rate;
        return samples;
    }
}
