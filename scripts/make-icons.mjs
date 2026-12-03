// Иконка «домик в снегу»: пиксель-арт 32×32 → PNG нужных размеров.
// Запуск: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const PAL = {
  '.': [8, 16, 48], // ночь
  ',': [18, 31, 80], // ночь светлее
  '*': [255, 255, 255], // звезда
  w: [238, 243, 255], // снег
  W: [185, 198, 230], // тень снега
  b: [116, 67, 31], // брёвна
  B: [74, 42, 24], // тёмное дерево
  y: [255, 210, 87], // свет в окне
  o: [239, 171, 79], // свет темнее
  r: [154, 69, 54], // труба
  g: [154, 163, 196], // дым
};

const ART = [
  '................................',
  '................................',
  '...*.........gg.................',
  '............gggg.......*........',
  '.............gg.................',
  '........*...rr..................',
  '............rr..................',
  '.........,,,rrww,,..............',
  '........,,wwwwwwww,,............',
  '.......,wwwwwwwwwwww,.......*...',
  '......wwwwwwwwwwwwwwww..........',
  '.....wwwwwwwwwwwwwwwwww.........',
  '....wwwwwwwwwwwwwwwwwwww........',
  '...wwwBBBBBBBBBBBBBBBBwww.......',
  '..wwBBBbbbbbbbbbbbbbbBBBww......',
  '.....BbbbbbbbbbbbbbbbbbB........',
  '.....bbbyyyybbbbbyyyybbb........',
  '.....BbbyoyybBBbbyoyybbB........',
  '.....bbbyyyybbbbbyyyybbb........',
  '.....BbbwwwwbbbbbwwwwbbB........',
  '.....bbbbbbbbbbbbbbbbbbb........',
  '.....BbbbbbbBBBBbbbbbbbB........',
  '.....bbbyyyybyybbyyyybbb........',
  '.....BbbyoyybyoybyoyybbB........',
  '.....bbbyyyybyybbyyyybbb........',
  '...wwBbbwwwwbyybbwwwwbbBww......',
  '.wwwwwwwwwwwbyybwwwwwwwwwwww....',
  'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww',
  'wwwWWwwwwwwwwwwwwwwwwwwWWWwwwwww',
  'WWWWWWWwwwwwwwwwwwwwwWWWWWWWwwww',
  'WWWWWWWWWWWWwwwwwwWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW',
];

// Сдвигаем рисунок к центру по горизонтали.
const rows = ART.map((r) => (r.slice(-3) + r).slice(0, 32));

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size) {
  const scale = size / 32;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const ch = rows[Math.floor(y / scale)][Math.floor(x / scale)];
      const [r, g, b] = PAL[ch] ?? PAL['.'];
      const i = y * (size * 3 + 1) + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/apple-touch-icon.png', png(192)); // iOS сам уменьшит до 180
writeFileSync('public/icons/icon-192.png', png(192));
writeFileSync('public/icons/icon-512.png', png(512));
console.log('icons ok');
