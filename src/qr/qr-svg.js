const ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCK_COUNT = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
const QUIET = 4;

const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i += 1) {
  EXP[i] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const multiply = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function generator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    poly = [...poly, 0].map((value, at) => value ^ multiply(poly[at - 1] ?? 0, EXP[i]));
  }
  return poly.slice(1);
}

function remainder(data, divisor) {
  const rest = Array(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift();
    rest.push(0);
    divisor.forEach((value, i) => { rest[i] ^= multiply(value, factor); });
  }
  return rest;
}

function alignmentCentres(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => version * 4 + 10 - i * step).reverse()];
}

function rawCodewords(version) {
  const aligned = alignmentCentres(version).length;
  let bits = (16 * version + 128) * version + 64;
  if (aligned) bits -= (25 * aligned - 10) * aligned - 55;
  if (version >= 7) bits -= 36;
  return Math.floor(bits / 8);
}

function encodeText(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const capacity = (v) => rawCodewords(v) - ECC_PER_BLOCK[v - 1] * BLOCK_COUNT[v - 1];
  const header = (v) => (v < 10 ? 12 : 20);
  const version = ECC_PER_BLOCK.findIndex((_, i) => header(i + 1) + bytes.length * 8 <= capacity(i + 1) * 8) + 1;
  if (!version) throw new RangeError('The text is too long for a QR code.');
  let bits = `0100${bytes.length.toString(2).padStart(header(version) - 4, '0')}`;
  bits += bytes.map((byte) => byte.toString(2).padStart(8, '0')).join('');
  const total = capacity(version);
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length));
  bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g).map((chunk) => parseInt(chunk, 2));
  for (let i = 0; data.length < total; i += 1) data.push(i % 2 ? 0x11 : 0xec);

  const count = BLOCK_COUNT[version - 1];
  const divisor = generator(ECC_PER_BLOCK[version - 1]);
  const short = Math.floor(total / count);
  const firstLong = count - (total % count);
  let at = 0;
  const blocks = Array.from({ length: count }, (_, i) => {
    const block = data.slice(at, at + short + (i >= firstLong ? 1 : 0));
    at += block.length;
    return block;
  });
  const parity = blocks.map((block) => remainder(block, divisor));
  const weave = (lists) => Array.from({ length: Math.max(...lists.map((list) => list.length)) }, (_, i) =>
    lists.map((list) => list[i]).filter((value) => value !== undefined)).flat();
  return { version, codewords: [...weave(blocks), ...weave(parity)] };
}

function checksum(value, poly, degree) {
  let rest = value;
  for (let i = 0; i < degree; i += 1) rest = (rest << 1) ^ ((rest >> (degree - 1)) * poly);
  return (value << degree) | rest;
}

const MASKS = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2
];

function penalty(grid) {
  const size = grid.length;
  const columns = grid[0].map((_, x) => grid.map((row) => row[x]));
  let score = 0;
  for (const line of [...grid, ...columns].map((cells) => cells.map(Number).join(''))) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) score += run.length - 2;
    score += 40 * [...line.matchAll(/(?=00001011101|10111010000)/g)].length;
  }
  let dark = 0;
  grid.forEach((row, y) => row.forEach((cell, x) => {
    dark += cell ? 1 : 0;
    if (y && x && cell === row[x - 1] && cell === grid[y - 1][x] && cell === grid[y - 1][x - 1]) score += 3;
  }));
  return score + 10 * Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size));
}

export function qrMatrix(text) {
  const { version, codewords } = encodeText(text);
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    grid[y][x] = Boolean(dark);
    fixed[y][x] = true;
  };
  const rings = (cx, cy, radius, lightRings) => {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) set(cx + dx, cy + dy, !lightRings.includes(Math.max(Math.abs(dx), Math.abs(dy))));
    }
  };
  for (let i = 0; i < size; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) rings(x, y, 4, [2, 4]);
  const centres = alignmentCentres(version);
  const last = centres.length - 1;
  centres.forEach((x, i) => centres.forEach((y, j) => {
    if (!((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0))) rings(x, y, 2, [1]);
  }));
  const drawFormat = (mask) => {
    const bits = checksum(mask, 0x537, 10) ^ 0x5412;
    for (let i = 0; i < 15; i += 1) {
      const dark = (bits >> i) & 1;
      if (i < 6) set(8, i, dark);
      else if (i < 8) set(8, i + 1, dark);
      else if (i === 8) set(7, 8, dark);
      else set(14 - i, 8, dark);
      if (i < 8) set(size - 1 - i, 8, dark);
      else set(8, size - 15 + i, dark);
    }
    set(8, size - 8, true);
  };
  drawFormat(0);
  if (version >= 7) {
    const bits = checksum(version, 0x1f25, 12);
    for (let i = 0; i < 18; i += 1) {
      const far = size - 11 + (i % 3);
      const near = Math.floor(i / 3);
      set(far, near, (bits >> i) & 1);
      set(near, far, (bits >> i) & 1);
    }
  }
  let bit = 0;
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const y = up ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (fixed[y][x]) continue;
        grid[y][x] = Boolean((codewords[bit >> 3] >> (7 - (bit & 7))) & 1);
        bit += 1;
      }
    }
  }
  const plain = grid.map((row) => [...row]);
  const apply = (mask) => {
    plain.forEach((row, y) => row.forEach((cell, x) => {
      if (!fixed[y][x]) grid[y][x] = cell !== (MASKS[mask](x, y) === 0);
    }));
    drawFormat(mask);
  };
  const scores = MASKS.map((_, mask) => {
    apply(mask);
    return penalty(grid);
  });
  apply(scores.indexOf(Math.min(...scores)));
  return grid;
}

export function qrSvg(text) {
  const grid = qrMatrix(text);
  const side = grid.length + QUIET * 2;
  const dots = grid.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + QUIET} ${y + QUIET}h1v1h-1z`] : []))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges" role="img">`
    + `<path fill="#fff" d="M0 0h${side}v${side}H0z"/><path fill="#000" d="${dots}"/></svg>\n`;
}
