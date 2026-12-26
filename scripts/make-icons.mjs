// Draws the Code Streak icon (an amber flame on an ink tile) and writes it as
// PNG files: public/icon for the extension, mobile/assets for the phone app,
// desktop/assets for the laptop app.
// No image libraries needed.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const INK = [28, 27, 25];
const AMBER = [255, 161, 22];
const PAPER = [251, 248, 243];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/**
 * A flame: a round base that narrows to a tip leaning slightly to one side.
 * Coordinates run 0..1 across the tile. `scale` shrinks it around its base.
 */
function inFlame(x, y, scale) {
  const baseX = 0.5;
  const baseY = 0.6;
  const radius = 0.25 * scale;
  const tipY = baseY - 0.5 * scale;

  if (Math.hypot(x - baseX, y - baseY) <= radius) return true;
  if (y > baseY || y < tipY) return false;

  const rise = (baseY - y) / (baseY - tipY); // 0 at the base, 1 at the tip
  const halfWidth = radius * Math.pow(1 - rise, 0.75);
  const lean = 0.09 * scale * Math.sin(rise * Math.PI) * rise;
  return Math.abs(x - (baseX + lean)) <= halfWidth;
}

/** Flame colours for the toolbar, one per state of the day (see lib/view.ts). */
const MOODS = {
  green: [44, 187, 93],
  amber: AMBER,
  red: [179, 38, 30],
  grey: [138, 134, 128],
};

let flame = AMBER;

/** Color and opacity of one point on the tile. */
function sample(x, y) {
  const corner = 0.22;
  const dx = Math.max(corner - x, x - (1 - corner), 0);
  const dy = Math.max(corner - y, y - (1 - corner), 0);
  if (Math.hypot(dx, dy) > corner) return null;

  if (inFlame(x, y + 0.06, 0.48)) return PAPER; // inner core, sitting low in the flame
  if (inFlame(x, y, 1)) return flame;
  return INK;
}

/** The flame alone: `shrink` sets its size around the middle, `core` the colour inside. */
function flameOnly(shrink, core = PAPER, outer = () => flame) {
  return (x, y) => {
    const fx = (x - 0.5) / shrink + 0.5;
    const fy = (y - 0.5) / shrink + 0.5;
    if (inFlame(fx, fy + 0.06, 0.48)) return core;
    if (inFlame(fx, fy, 1)) return outer();
    return null;
  };
}

/** A square with no rounded corners, filled with `background`, with the flame on top. */
function square(shrink, background) {
  const draw = flameOnly(shrink);
  return (x, y) => draw(x, y) ?? background;
}

function drawIcon(size, pick = sample) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const grid = 4; // sub-samples per pixel edge, for smooth edges

  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // PNG filter type: none
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let hits = 0;
      for (let sy = 0; sy < grid; sy++) {
        for (let sx = 0; sx < grid; sx++) {
          const color = pick((x + (sx + 0.5) / grid) / size, (y + (sy + 0.5) / grid) / size);
          if (!color) continue;
          r += color[0];
          g += color[1];
          b += color[2];
          hits++;
        }
      }
      const i = row + 1 + x * 4;
      if (hits) {
        raw[i] = r / hits;
        raw[i + 1] = g / hits;
        raw[i + 2] = b / hits;
      }
      raw[i + 3] = (255 * hits) / (grid * grid);
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icon', { recursive: true });
for (const size of [16, 32, 48, 96, 128]) {
  writeFileSync(`public/icon/${size}.png`, drawIcon(size));
}

// The toolbar icon changes colour with the day: green done, amber open, red urgent, grey resting.
mkdirSync('public/icon/mood', { recursive: true });
for (const [name, color] of Object.entries(MOODS)) {
  flame = color;
  for (const size of [16, 32]) writeFileSync(`public/icon/mood/${name}-${size}.png`, drawIcon(size));
}
flame = AMBER;

// The phone app. Android cuts its own shape out of the icon, so these are full squares,
// and the adaptive foreground keeps the flame inside the middle part that is always shown.
const app = 'mobile/assets';
writeFileSync(`${app}/icon.png`, drawIcon(1024, square(0.8, INK)));
writeFileSync(`${app}/android-icon-background.png`, drawIcon(512, () => INK));
writeFileSync(`${app}/android-icon-foreground.png`, drawIcon(512, flameOnly(0.6)));
writeFileSync(`${app}/android-icon-monochrome.png`, drawIcon(432, flameOnly(0.6, null, () => [255, 255, 255])));
writeFileSync(`${app}/splash-icon.png`, drawIcon(1024));
writeFileSync(`${app}/favicon.png`, drawIcon(48));
// The flame shown at the top of the first screen.
writeFileSync(`${app}/flame.png`, drawIcon(192, flameOnly(1.3)));
// The laptop app: the installer and the Start menu use one large icon.
mkdirSync('desktop/assets', { recursive: true });
writeFileSync('desktop/assets/icon.png', drawIcon(512));
console.log('Icons written to public/icon, mobile/assets and desktop/assets');
