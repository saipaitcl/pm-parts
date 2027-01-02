// Shop logo on part photos. The look is only these numbers and the logo file.
const path = require('path');
const sharp = require('sharp');

const LOGO = path.join(__dirname, '..', '..', 'public', 'img', 'logo.png');
const MAX_SIDE = 1600;      // photo is made smaller than this, never larger
const CORNER = { width: 0.2, margin: 0.025, opacity: 0.9 };  // bottom right, share of the short side x1.3
const CENTRE = { width: 0.5, opacity: 0.12 };                // faint, so the photo cannot be reused elsewhere

async function logo(width, opacity) {
  const { data, info } = await sharp(LOGO).resize({ width }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i] * opacity);
  const input = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  return { input, width: info.width, height: info.height };
}

// Any JPG / PNG / WEBP in, upright JPG with the logo out. Camera data (place, phone) is dropped.
async function watermark(buffer) {
  const { format } = await sharp(buffer, { limitInputPixels: 60e6 }).metadata();
  if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error('not a JPG / PNG / WEBP photo'); // never SVG, HEIC, ...
  const { data, info } = await sharp(buffer, { limitInputPixels: 60e6 })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });
  const short = Math.min(info.width, info.height);
  if (short < 100) throw Object.assign(new Error('too small'), { tooSmall: true });
  const corner = await logo(Math.round(short * CORNER.width * 1.3), CORNER.opacity);
  const centre = await logo(Math.round(short * CENTRE.width), CENTRE.opacity);
  const gap = Math.round(short * CORNER.margin);
  return sharp(data)
    .composite([
      { input: centre.input, gravity: 'centre' },
      { input: corner.input, left: info.width - corner.width - gap, top: info.height - corner.height - gap },
    ])
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
}

module.exports = { watermark };
