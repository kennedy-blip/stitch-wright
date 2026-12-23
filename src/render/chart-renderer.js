import { GLYPHS } from '../engine/glyphs.js';
import { TABLE } from '../engine/symbols.js';
import { sideFor } from '../engine/written.js';

export const HEADER = 112;
export const RULER = 22;
export const cellSize = (zoom) => Math.round((28 * zoom) / 100);

export function layoutOf(rows, zoom) {
  const cell = cellSize(zoom);
  return { cell, width: HEADER + rows[0].length * cell + 12, height: RULER + rows.length * cell + 12 };
}

export function hitTest(rows, zoom, scroll, x, y) {
  const cell = cellSize(zoom);
  const col = Math.floor((x - HEADER + scroll.left) / cell);
  const row = rows.length - 1 - Math.floor((y - RULER + scroll.top) / cell);
  const inside = x >= HEADER && y >= RULER && col >= 0 && col < rows[0].length && row >= 0 && row < rows.length;
  return inside ? { row, col } : null;
}

const paths = new Map();
function glyphPath(code) {
  if (!paths.has(code)) paths.set(code, new Path2D(GLYPHS[code]));
  return paths.get(code);
}

export function drawChart(canvas, view) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { rows, ledger, errorRows, zoom, scroll, width, height, cursor, colors, repeatCols, firstRowSide, rowsBefore, ratio } = view;
  const cell = cellSize(zoom);
  const total = rows.length;
  const columns = rows[0].length;
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) Object.assign(canvas, { width: pixelWidth, height: pixelHeight });
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = colors.panel;
  ctx.fillRect(0, 0, width, height);

  const xOf = (col) => HEADER + col * cell - scroll.left;
  const yOf = (row) => RULER + (total - 1 - row) * cell - scroll.top;
  const firstCol = Math.max(0, Math.floor(scroll.left / cell));
  const lastCol = Math.min(columns - 1, Math.floor((scroll.left + width - HEADER) / cell));
  const topRow = Math.min(total - 1, total - 1 - Math.floor(scroll.top / cell));
  const bottomRow = Math.max(0, total - 1 - Math.floor((scroll.top + height - RULER) / cell));

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let row = topRow; row >= bottomRow; row -= 1) {
    const cells = rows[row];
    let col = firstCol;
    while (col > 0 && cells[col] === 'OO') col -= 1;
    for (; col <= lastCol; col += 1) {
      const code = cells[col];
      const span = TABLE.get(code)?.span ?? 1;
      const x = xOf(col);
      const y = yOf(row);
      ctx.fillStyle = code === 'X' ? colors.empty : code === 'OO' ? colors.error : colors.cell;
      ctx.fillRect(x, y, cell * span, cell);
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cell * span, cell);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(cell / 100, cell / 100);
      ctx.strokeStyle = code === 'K' || code === 'X' ? colors.quiet : colors.glyph;
      ctx.lineWidth = 8;
      ctx.stroke(glyphPath(code));
      ctx.restore();
      for (let covered = 1; covered < span && cells[col + 1] === 'OO'; covered += 1) col += 1;
    }
  }

  if (repeatCols) {
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 2;
    for (let col = repeatCols.min; col <= columns; col += repeatCols.multiple) {
      ctx.beginPath();
      ctx.moveTo(xOf(col), Math.max(RULER, yOf(topRow)));
      ctx.lineTo(xOf(col), yOf(bottomRow) + cell);
      ctx.stroke();
    }
  }

  const span = TABLE.get(rows[cursor.row]?.[cursor.col])?.span ?? 1;
  ctx.strokeStyle = colors.accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(xOf(cursor.col) + 1.5, yOf(cursor.row) + 1.5, cell * span - 2, cell - 2);

  ctx.fillStyle = colors.header;
  ctx.fillRect(0, 0, HEADER, height);
  ctx.fillRect(0, 0, width, RULER);
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const stops = [16, 48, 73, 98];
  for (let row = topRow; row >= bottomRow; row -= 1) {
    const y = yOf(row) + cell / 2 + 1;
    if (y < RULER + 6) continue;
    if (row === cursor.row) {
      ctx.fillStyle = colors.raised;
      ctx.fillRect(0, yOf(row), HEADER, cell);
      ctx.fillStyle = colors.accent;
      ctx.fillRect(0, yOf(row), 3, cell);
    }
    const entry = ledger?.rows[row];
    const labels = [row + 1, rowsBefore + row + 1, sideFor(row + 1, firstRowSide), entry ? entry.after : '-'];
    ctx.fillStyle = errorRows.has(row + 1) ? colors.danger : colors.text;
    labels.forEach((label, i) => ctx.fillText(String(label), stops[i], y));
  }
  ctx.fillStyle = colors.header;
  ctx.fillRect(0, 0, HEADER, RULER);
  ctx.fillStyle = colors.muted;
  ['Row', 'Abs', 'Side', 'Sts'].forEach((label, i) => ctx.fillText(label, stops[i], RULER / 2 + 1));
  for (let col = firstCol; col <= lastCol; col += 1) {
    const x = xOf(col) + cell / 2;
    const marked = (col === 0 || (col + 1) % 5 === 0) && Math.abs(col - cursor.col) !== 1;
    if ((marked || col === cursor.col) && x > HEADER) {
      ctx.fillStyle = col === cursor.col ? colors.accent : colors.muted;
      ctx.fillText(String(col + 1), x, RULER / 2 + 1);
    }
  }
}
