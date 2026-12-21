// Original vector landscape. Rebuild with node scripts/landscape.mjs.
import { writeFileSync } from 'node:fs'
let seed = 98
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const round = (n) => Math.round(n * 10) / 10
const list = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
const ridge = (path, color, trees = 0, scatter = 2) => {
  const height = (x) => {
    let i = path.findIndex((p) => p[0] >= x)
    if (i <= 0) return path[0][1]
    const [a, b] = path[i - 1],
      [c, d] = path[i]
    return b + ((d - b) * (x - a)) / (c - a)
  }
  const start = path[0][0],
    end = path.at(-1)[0]
  const pts = list(Math.ceil((end - start) / 2), (i) => {
    const x = start + i * 2
    return (
      x + ',' + round(height(x) + (random() - 0.5) * scatter + (Math.sin(x / 9) * scatter) / 3) + ' '
    )
  })
  return (
    '<g fill="' +
    color +
    '"><polygon points="' +
    start +
    ',218 ' +
    pts +
    end +
    ',218"/>' +
    (trees
      ? list(Math.floor((end - start) / 1.8), (i) => {
          const x = start + i * 1.8,
            h = (0.16 + random() ** 2) * trees
          return (
            '<use href="#p" transform="translate(' +
            round(x) +
            ' ' +
            round(height(x) + 3) +
            ') scale(' +
            round(h / 24) +
            ')"/>'
          )
        })
      : '') +
    '</g>'
  )
}
const waves = (count, y, w, h, color, opacity) =>
  '<g stroke="' +
  color +
  '" opacity="' +
  opacity +
  '">' +
  list(count, () => {
    let x = round(60 + random() * 895),
      yy = round(y + random() * h)
    return (
      '<path d="M' +
      x +
      ' ' +
      yy +
      'h' +
      round(random() * w + 4) +
      '" stroke-width="' +
      round(0.3 + random() * 1.3) +
      '"/>'
    )
  }) +
  '</g>'
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 300" preserveAspectRatio="none">
<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#d7e6e2"/><stop offset=".56" stop-color="#faf5df"/><stop offset="1" stop-color="#bbd4cb"/></linearGradient>
<linearGradient id="fade"><stop stop-color="#f2f6ef"/><stop offset=".23" stop-color="#f2f6ef" stop-opacity=".83"/><stop offset=".52" stop-color="#f2f6ef" stop-opacity="0"/></linearGradient>
<linearGradient id="mist" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#f6f7e8" stop-opacity=".64"/></linearGradient>
<linearGradient id="lake" x2="0" y2="1"><stop stop-color="#deebe2"/><stop offset=".47" stop-color="#b8d6ce"/><stop offset="1" stop-color="#85b5ac"/></linearGradient>
<path id="p" d="M0 0v-3h-5l2-2-1 0 2-3-2 1 2-4-1 1 2-5-1 1 2-10 1.8 10-1-1 2 5-1 .2L4-7 2-8 4-5 3-5 5-3H1V0Z"/>
<filter id="noise"><feTurbulence type="fractalNoise" baseFrequency=".59" numOctaves="3" stitchTiles="stitch"/></filter>
</defs><path fill="url(#sky)" d="M0 0h1000v300H0z"/><circle cx="650" cy="96" r="39" fill="#ffce85"/><circle cx="650" cy="96" r="36" fill="#ffda99"/>
${ridge(
  [
    [0, 173],
    [190, 108],
    [233, 132],
    [308, 123],
    [350, 136],
    [435, 84],
    [460, 96],
    [545, 55],
    [616, 106],
    [642, 108],
    [675, 124],
    [720, 74],
    [758, 97],
    [850, 48],
    [1000, 55],
  ],
  '#c0d4cc',
  0,
  4,
)}
${ridge(
  [
    [0, 172],
    [284, 142],
    [365, 135],
    [430, 165],
    [530, 114],
    [563, 118],
    [598, 143],
    [661, 162],
    [746, 130],
    [829, 85],
    [883, 112],
    [1000, 93],
  ],
  '#a0c1ba',
  0,
  4,
)}
<path fill="url(#mist)" d="M0 90h1000v115H0z"/>
${ridge(
  [
    [0, 110],
    [235, 152],
    [290, 143],
    [400, 105],
    [442, 116],
    [491, 147],
    [540, 159],
    [576, 179],
    [660, 185],
    [756, 184],
    [790, 172],
    [870, 129],
    [923, 92],
    [1000, 108],
  ],
  '#87afa6',
  9,
)}
${ridge(
  [
    [0, 154],
    [312, 122],
    [352, 155],
    [424, 158],
    [473, 177],
    [523, 186],
    [608, 201],
    [693, 197],
    [739, 181],
    [812, 145],
    [850, 137],
    [922, 83],
    [1000, 65],
  ],
  '#5c9086',
  12,
)}
<path fill="url(#mist)" d="M0 134h1000v72H0z"/>
${ridge(
  [
    [0, 138],
    [340, 168],
    [407, 176],
    [443, 191],
    [522, 199],
    [610, 205],
    [730, 204],
    [862, 153],
    [935, 134],
    [1000, 87],
  ],
  '#46796e',
  16,
)}
<path fill="url(#lake)" d="M0 204h1000v96H0z"/>
${waves(145, 205, 110, 94, '#f6f9e7', 0.7)}${waves(95, 210, 65, 90, '#528d85', 0.29)}
<g stroke="#fff4d1" stroke-width="2">${list(34, () => '<path d="M' + round(580 + random() * 93) + ' ' + round(205 + random() * 95) + 'h' + round(2 + random() * 55) + '"/>')}</g>
<g transform="translate(665 228)"><path d="M-15 0H15L9 5H-11Z" fill="#365e58"/><path d="M1-2V-38L13-3Z" fill="#fff9e0"/><path d="M-2-3V-31L-13-3Z" fill="#fffdf1"/><path d="M0-41V2" stroke="#42635a"/><path d="M-20 7h32m-23 4H7" stroke="#faf8df" stroke-width="2"/></g>
<g fill="none" stroke="#3f675d" stroke-width="2.2" stroke-linecap="round"><path d="M470 58q9 1 12 7 3-6 12-9M508 35q6 0 9 5 3-6 8-6M534 70q5 0 8 4 3-5 8-6"/></g>
<g transform="translate(0 100)">${ridge(
  [
    [718, 184],
    [803, 162],
    [880, 140],
    [916, 115],
    [962, 71],
    [1000, 37],
  ],
  '#326858',
  42,
)}</g>
<g transform="translate(0 105)">${ridge(
  [
    [825, 202],
    [911, 161],
    [953, 128],
    [1000, 120],
  ],
  '#164e43',
  83,
)}${ridge(
  [
    [0, 99],
    [255, 94],
    [309, 111],
    [367, 144],
    [442, 161],
    [515, 195],
  ],
  '#689689',
  23,
)}</g>
<path d="M0 0h1000v300H0z" filter="url(#noise)" opacity=".12"/><path d="M0 0h1000v300H0z" fill="url(#fade)"/></svg>`
writeFileSync('public/lake.svg', svg)
const palette = {
  '#f2f6ef': '#20362e',
  '#d7e6e2': '#183338',
  '#faf5df': '#587b77',
  '#bbd4cb': '#548887',
  '#ffce85': '#e8e4bc',
  '#ffda99': '#ffffe6',
  '#c0d4cc': '#486c6c',
  '#a0c1ba': '#426364',
  '#87afa6': '#365856',
  '#5c9086': '#23494a',
  '#46796e': '#163d3c',
  '#deebe2': '#749c95',
  '#b8d6ce': '#487773',
  '#85b5ac': '#214b49',
  '#326858': '#0f3530',
  '#164e43': '#0a2925',
  '#689689': '#224641',
  '#3f675d': '#b0c3b7',
  '#f6f7e8': '#658b82',
  '#f6f9e7': '#94b5a7',
}
let night = svg
for (const [from, to] of Object.entries(palette)) night = night.replaceAll(from, to)
night = night.replace(
  '<circle cx="650"',
  list(
    39,
    () =>
      '<circle cx="' +
      round(310 + random() * 690) +
      '" cy="' +
      round(random() * 85) +
      '" r="' +
      round(0.5 + random()) +
      '" opacity="' +
      round(0.28 + random() * 0.5) +
      '" fill="#fff6df"/>',
  ) + '<circle cx="650"',
)
writeFileSync('public/night.svg', night)
