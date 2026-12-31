/** Something wrong in the text or the code of a page, to be told to its author. */
export class Mistake extends Error {
    /**
     * @param {string} message
     * @param {number | null} [line] The line of the file, from 1, when it is known.
     */
    constructor(message, line = null) {
        super(message);
        this.name = "Mistake";
        this.line = line;
    }
}
