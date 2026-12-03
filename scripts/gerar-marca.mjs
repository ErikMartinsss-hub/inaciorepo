import sharp from 'sharp'
import fs from 'node:fs'

const input = 'E:/inaciobombas/img/logo.jpg'
const outDir = 'E:/inaciobombas/site/public'
fs.mkdirSync(outDir, { recursive: true })

const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const { width, height, channels } = info
const idx = (x, y) => (y * width + x) * channels

const distBg = (r, g, b) => Math.min(
  (Math.abs(r - 168) + Math.abs(g - 168) + Math.abs(b - 168)) / 3,
  (Math.abs(r - 208) + Math.abs(g - 208) + Math.abs(b - 208)) / 3,
)
const spread = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b)
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b

const alpha = new Float32Array(width * height)
const rgb = new Uint8ClampedArray(width * height * 3)
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const i = idx(x, y), p = y * width + x
  const r = data[i], g = data[i+1], b = data[i+2]
  rgb[p*3] = r; rgb[p*3+1] = g; rgb[p*3+2] = b
  const neutral = spread(r, g, b) <= 18
  const l = luma(r, g, b)
  let a
  if (!neutral) a = 1
  else if (l < 140) a = 1
  else if (l > 243) a = 1
  else a = Math.max(0, Math.min(1, (distBg(r, g, b) - 9) / 20))
  alpha[p] = a
}

// Propaga a cor dos pixels opacos para as bordas, eliminando o cinza do fundo.
for (let pass = 0; pass < 10; pass++) {
  const src = new Uint8ClampedArray(rgb)
  const srcA = new Float32Array(alpha)
  let changed = 0
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const p = y * width + x
    if (srcA[p] > 0.995) continue
    let r = 0, g = 0, b = 0, n = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const q = (y + dy) * width + (x + dx)
      if (srcA[q] > 0.995) { r += src[q*3]; g += src[q*3+1]; b += src[q*3+2]; n++ }
    }
    if (n) {
      rgb[p*3] = r / n; rgb[p*3+1] = g / n; rgb[p*3+2] = b / n
      changed++
    }
  }
  if (!changed) break
}

const rgba = Buffer.alloc(width * height * 4)
for (let p = 0; p < width * height; p++) {
  rgba[p*4] = rgb[p*3]; rgba[p*4+1] = rgb[p*3+1]; rgba[p*4+2] = rgb[p*3+2]
  rgba[p*4+3] = Math.round(alpha[p] * 255)
}

const base = sharp(rgba, { raw: { width, height, channels: 4 } })
const bbox = { left: 261, top: 679, width: 1507, height: 689 }
const iconBox = { left: 261, top: 679, width: 602, height: 689 }

const fullPng = await base.clone().extract(bbox).png({ compressionLevel: 9 }).toBuffer()
await sharp(fullPng).resize({ width: 900 }).webp({ quality: 94, alphaQuality: 100, effort: 6 }).toFile(`${outDir}/marca.webp`)
await sharp(fullPng).resize({ width: 900 }).png({ compressionLevel: 9 }).toFile(`${outDir}/marca.png`)

const iconPng = await base.clone().extract(iconBox).png({ compressionLevel: 9 }).toBuffer()
const iconSq = await sharp(iconPng)
  .resize(689, 689, { fit: 'contain', position: 'center', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer()
const icon256 = await sharp(iconSq).resize(256, 256).png({ compressionLevel: 9 }).toBuffer()
await sharp(icon256).toFile(`${outDir}/marca-icone.png`)
await sharp(icon256).webp({ quality: 94, alphaQuality: 100, effort: 6 }).toFile(`${outDir}/marca-icone.webp`)
await sharp(iconSq).resize(96, 96).png({ compressionLevel: 9 }).toFile(`${outDir}/marca-icone-96.png`)
await sharp(iconSq).resize(64, 64).png({ compressionLevel: 9 }).toFile(`${outDir}/favicon.png`)
await sharp(iconSq).resize(32, 32).png({ compressionLevel: 9 }).toFile(`${outDir}/favicon-32.png`)
await sharp(iconSq).resize(180, 180).png({ compressionLevel: 9 }).toFile(`${outDir}/apple-touch-icon.png`)

const ogLogo = await sharp(fullPng).resize({ width: 720 }).png().toBuffer()
await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#0a1428' } })
  .composite([{ input: ogLogo, gravity: 'center' }])
  .jpeg({ quality: 90 })
  .toFile(`${outDir}/og.jpg`)

// Validação
const check = await sharp(`${outDir}/marca.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const cc = check.info.channels
let opaque = 0, semi = 0, clear = 0, grayOpaque = 0, graySemi = 0
for (let i = 0; i < check.data.length; i += cc) {
  const a = check.data[i+3]
  const r = check.data[i], g = check.data[i+1], b = check.data[i+2]
  if (a === 0) clear++
  else if (a === 255) opaque++
  else semi++
  const neutralGray = spread(r, g, b) <= 18 && luma(r, g, b) > 150 && luma(r, g, b) < 240
  if (neutralGray && a === 255) grayOpaque++
  if (neutralGray && a > 0 && a < 255) graySemi++
}
const f = (p) => `${Math.round(fs.statSync(p).size/1024)}KB`
console.log(JSON.stringify({
  marca: { w: (await sharp(`${outDir}/marca.png`).metadata()).width, h: (await sharp(`${outDir}/marca.png`).metadata()).height, png: f(`${outDir}/marca.png`), webp: f(`${outDir}/marca.webp`) },
  icone: { w: (await sharp(`${outDir}/marca-icone.png`).metadata()).width, png: f(`${outDir}/marca-icone.png`), webp: f(`${outDir}/marca-icone.webp`) },
  alfa: { opaque, semi, clear, grayOpaque, graySemi }
}, null, 2))
