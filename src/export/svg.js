import { GLYPHS } from '../engine/glyphs.js';
import { TABLE } from '../engine/symbols.js';
import { sideFor } from '../engine/written.js';

const CELL = 24;
const MARGIN = 40;

const escapeXml = (text) => Array.from(text, (char) => {
  const point = char.codePointAt(0);
  if (point < 32) return ' ';
  return point > 126 || '<>&"\''.includes(char) ? `&#${point};` : char;
}).join('');

export function chartSvg(chart) {
  const { rows, repeatCols, firstRowSide } = chart;
  const columns = rows[0].length;
  const width = columns * CELL;
  const height = rows.length * CELL;
  const top = (row) => (rows.length - 1 - row) * CELL;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width + MARGIN * 2} ${height + MARGIN * 2}" width="${width + MARGIN * 2}" height="${height + MARGIN * 2}" role="img">`,
    `<title>${escapeXml(chart.name)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    `<g transform="translate(${MARGIN} ${MARGIN})" fill="none" stroke="#1d2226" stroke-linecap="round" stroke-linejoin="round">`
  ];
  rows.forEach((cells, r) => {
    cells.forEach((code, c) => {
      const cellId = `sw-r${r + 1}-c${c + 1}`;
      if (code === 'OO') {
        out.push(`<g id="${cellId}"/>`);
        return;
      }
      const span = TABLE.get(code).span;
      const fill = code === 'X' ? '#d9dde0' : '#ffffff';
      out.push(`<g id="${cellId}" transform="translate(${c * CELL} ${top(r)})"><rect width="${span * CELL}" height="${CELL}" fill="${fill}" stroke="#8b949b"/>`
        + `<path d="${GLYPHS[code]}" transform="scale(${CELL / 100})" stroke-width="8"/></g>`);
    });
  });
  if (repeatCols) {
    for (let c = repeatCols.min; c <= columns; c += repeatCols.multiple) {
      out.push(`<path d="M${c * CELL} 0V${height}" stroke="#b3261e" stroke-width="2"/>`);
    }
  }
  out.push('</g>', `<g font-family="monospace" font-size="12" fill="#1d2226">`);
  rows.forEach((_, r) => {
    const right = sideFor(r + 1, firstRowSide) === 'RS';
    const x = right ? MARGIN + width + 6 : MARGIN - 6;
    out.push(`<text x="${x}" y="${MARGIN + top(r) + 16}" text-anchor="${right ? 'start' : 'end'}">${r + 1}</text>`);
  });
  for (let c = 0; c < columns; c += 1) {
    if (c === 0 || (c + 1) % 5 === 0) out.push(`<text x="${MARGIN + c * CELL + CELL / 2}" y="${MARGIN + height + 16}" text-anchor="middle">${c + 1}</text>`);
  }
  out.push('</g>', '</svg>', '');
  return out.join('\n');
}
