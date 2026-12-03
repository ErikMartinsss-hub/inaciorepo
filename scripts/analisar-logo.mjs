import sharp from 'sharp'
import fs from 'node:fs'

const input = 'E:/inaciobombas/img/logo.jpg'
const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const { width, height, channels } = info
const idx = (x, y) => (y * width + x) * channels

const isBg = (r, g, b) => {
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return max - min <= 16 && luma >= 145 && luma <= 238
}

// bbox
let minX = width, minY = height, maxX = -1, maxY = -1
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const i = idx(x, y)
  if (isBg(data[i], data[i+1], data[i+2])) continue
  if (x < minX) minX = x; if (x > maxX) maxX = x
  if (y < minY) minY = y; if (y > maxY) maxY = y
}

// colunas ocupadas (para separar icone do texto)
const colHit = new Array(width).fill(0)
for (let x = minX; x <= maxX; x++) {
  let hit = 0
  for (let y = minY; y <= maxY; y += 2) {
    const i = idx(x, y)
    if (!isBg(data[i], data[i+1], data[i+2])) hit++
  }
  colHit[x] = hit
}
const occupied = []
for (let x = minX; x <= maxX; x++) occupied.push(colHit[x] > 2)
// encontra primeiro vazio grande depois do icone
let gapStart = -1, gapLen = 0, bestGap = null
for (let x = minX; x <= maxX; x++) {
  if (!occupied[x - minX]) {
    if (gapStart < 0) gapStart = x
    gapLen++
  } else {
    if (gapStart >= 0 && gapLen > 12 && gapStart > minX + 50 && !bestGap) bestGap = { start: gapStart, len: gapLen }
    gapStart = -1; gapLen = 0
  }
}

// cores reais dominantes fora do fundo
const hist = new Map()
for (let y = minY; y <= maxY; y += 2) for (let x = minX; x <= maxX; x += 2) {
  const i = idx(x, y)
  const [r, g, b] = [data[i], data[i+1], data[i+2]]
  if (isBg(r, g, b)) continue
  const k = `${r >> 5},${g >> 5},${b >> 5}`
  hist.set(k, (hist.get(k) || 0) + 1)
}
const cores = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => {
  const [r, g, b] = k.split(',').map(Number)
  return { hex: '#' + [r, g, b].map(v => (v << 5 | v).toString(16).padStart(2, '0')).join(''), n }
})

console.log(JSON.stringify({ bbox: { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 }, gap: bestGap, cores }, null, 2))
