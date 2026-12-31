/** The sixteen colours of the VGA, red, green and blue from 0 to 63 (C7). */
export const VGA = [
    [0, 0, 0],
    [0, 0, 42],
    [0, 42, 0],
    [0, 42, 42],
    [42, 0, 0],
    [42, 0, 42],
    [42, 21, 0],
    [42, 42, 42],
    [21, 21, 21],
    [21, 21, 63],
    [21, 63, 21],
    [21, 63, 63],
    [63, 21, 21],
    [63, 21, 63],
    [63, 63, 21],
    [63, 63, 63],
];

/**
 * A part of a colour, on a screen of 8 bits per part (C8).
 * @param {number} value From 0 to 63.
 */
export const toByte = value => value * 4 + (value >> 4);
