/**
 * Reads `spec/font.hex`: 16 bytes per character, from the top row (C4).
 * @param {string} text
 */
export const readFont = text =>
    Uint8Array.from(
        text
            .trim()
            .split("\n")
            .flatMap(line => line.replace(/^\w+:?\s*/, "").match(/[0-9a-f]{2}/gi) ?? [])
            .map(byte => Number.parseInt(byte, 16)),
    );
