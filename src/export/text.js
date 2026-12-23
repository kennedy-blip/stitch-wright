import { writtenInstructions } from '../engine/written.js';

export const toAscii = (text) =>
  text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7e]/gu, '?');

export const fileSlug = (name, fallback = 'chart') =>
  toAscii(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || fallback;

export function instructionsText(chart, startRow = 1) {
  return [
    toAscii(chart.name),
    `Stitches on the needle before row ${startRow}: ${chart.startStitches}`,
    '',
    ...writtenInstructions(chart.rows, chart.firstRowSide, { startRow }),
    ''
  ].join('\n');
}
