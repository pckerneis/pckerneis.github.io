/* nfox 1
author: pckerneis
description: my portfolio
*/
/* drawing
    ########################
    ########################
    ########################

    mostly starting new projects
    ♫ sound    ░ characters    {} code

                   (don't click me!)
  BytebeatCloud ···································
    write and share music written as code
    ► visit

  nfox ············································
    the text-based platform this site is built on

    run in a terminal (requires node.js):
    > npx "github:pckerneis/nfox"

  512PX UNDER ·····································
    a game about robots in a buried factory
    ► play

  BEYOND 512-PX ···································
    a WIP game about robots living in a dumpyard  
    ► watch demo

  other stuff
    ► some pixel or textmode art
    ► soundcloud 1
    ► soundcloud 2
    ► soundcloud 3
    ► my github
    ► dead water: novel about neural leasing
*/

ink("new projects", 16)

for (const highlight of [
    "BytebeatCloud",
    "512PX UNDER",
    "nfox",
    "BEYOND 512-PX"
]) {
    ink(highlight, 15)
}

for (const link of [
    " ► visit ",
    " ► play ",
    " ► watch demo ",
    " ► some pixel or textmode art ",
    " ► soundcloud 1 ",
    " ► soundcloud 2 ",
    " ► soundcloud 3 ",
    " ► my github ",
    " ► dead water: novel about neural leasing "
]) {
    ink(link, 11)
}

palette[12] = [10, 10, 10]
ink("npx \"github:pckerneis/nfox\"", 15 + 16 * 12)

const name = "pckerneis"
const colours = [1, 2, 3, 4, 5, 6, 8, 9, 10]
const left = drawing[0].indexOf("#")
const top = 1 // the line in the middle

const wave = (t, x, y) => {
    const i = (x - left) / 2
    if (!Number.isInteger(i) || i >= name.length) return " "
    const height = Math.round(Math.sin(t / 4000 * 2.5 - i * 0.7))
    return y === top + height ? [name[i], colours[i]] : " "
}

colours.forEach((colour, i) => {
    palette[colour] = t => [0, 1, 2].map(part =>
        40 + 22 * Math.sin(t / 8000 * 0.8 - i * 0.25 + part * 2.1))
})

touch(" ► visit ", "https://bytebeat.cloud")
touch(" ► play ", "https://www.lexaloffle.com/bbs/?pid=102471")
touch(" ► watch demo ", "https://www.instagram.com/reel/DhlMB3ROLiI")
touch(" ► some pixel or textmode art ", "https://lospec.com/0x006b6370")
touch(" ► soundcloud 1 ", "https://soundcloud.com/pck404")
touch(" ► soundcloud 2 ", "https://soundcloud.com/pck808")
touch(" ► soundcloud 3 ", "https://soundcloud.com/pierrecarton")
touch(" ► my github ", "https://github.com/pckerneis")
touch(" ► dead water: novel about neural leasing ", "https://eau-morte-ff8842.netlify.app/")

ink("(don't click me!)", () => musicOn ? 15 : 12)

const LENGTH = 3 * 8000
let glitchEnd = 0
let musicOn = false
let audioStart = 0

touch("don't click me!", t => {
    if (!musicOn) {
        musicOn = true
        glitchEnd = t + LENGTH
        audioStart = t
    } else {
        musicOn = false
    }
})

// Always the same number between 0 and 1 for the same three numbers.
const chance = (a, b, c) => {
    const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
    return n - Math.floor(n)
}

// While the music plays, the button says how to stop it.
const secret = "(don't click me!)"
const labelY = drawing.findIndex(line => line.includes(secret))
const labelX = drawing[labelY].indexOf(secret)
const label = (x, y) => {
    if (!musicOn || y !== labelY || x < labelX || x >= labelX + secret.length) return null
    return "(click to stop)"[x - labelX] ?? " "
}

// What a cell shows when nothing is broken.
const calm = (t, x, y) => {
    const char = label(x, y) ?? drawing[y]?.[x] ?? " "
    return char === "#" ? wave(t, x, y) : char
}

const BEAT = 4096
const pulse = t => {
    if (!musicOn) return 0
    const now = t - audioStart
    const kick = 4092 >> (now >> 14 & 15) & 1 // the same as in audio
    return (kick ? 0.1 : 0.05) * (1 - now % BEAT / (BEAT / 2))
}

// What it shows instead, or null when this cell is spared.
const glitch = (t, x, y) => {
    const force = Math.max((glitchEnd - t) / LENGTH, pulse(t))
    if (force <= 0) return null
    const step = (t - audioStart) >> 10 // four times per beat

    // Some characters turn into others, four by four.
    if (chance(step, x >> 2, y) < force * 0.5)
        return [chars[Math.floor(chance(step, x, y + 99) * 256)], colours[(x + y + step) % colours.length]]

    // Some lines slip to one side.
    if (chance(step, y >> 1, 500) > force * 0.8) return null
    const slip = Math.round((chance(step, y >> 1, 700) - 0.5) * 30 * force)
    const shown = calm(t, x - slip, y)
    return typeof shown === "string" ? [shown, chance(step, y, 900) < 0.3 ? 15 : 7] : shown
}

show("#", (t, x, y) => glitch(t, x, y) ?? wave(t, x, y))
show("", (t, x, y) => glitch(t, x, y) ?? label(x, y))

audio = now => {
    if (!musicOn) return 128
    const t = now - audioStart // the music starts at its beginning

    return (i=t>>11&31,b=t>>14&15,e=t&2048?0:480*(2048-(t&2047)),(((((t*(0xDEADBEEF>>i&15)/2|t>>3)&255)-128)*127*(b>3)+(t*('0x'+'A5A5A5A5A5AD6394A5A5A5A5A529CEFF'[i])/4&128?120:-120)*(~t&2047)/16*(b<15)>>8)*(256-(e*(36860>>b&1)>>12))+(127-Math.abs((3072*(t&4095)/((t&4095)+400)+64&255)*2-255))*(e*(4092>>b&1)>>12)>>8)+128)
}
