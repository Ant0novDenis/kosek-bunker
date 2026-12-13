import { AVATAR_MAX_BYTES } from '@shared/avatar'

/** Размер, вписанный в квадрат max×max, с сохранением пропорций; без увеличения. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h))
  return { w: Math.round(w * k), h: Math.round(h * k) }
}

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

const bytesOf = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4)

/** Аватар: квадрат 96×96 по центру картинки, JPEG; качество снижается, пока не влезет в лимит. */
export async function readAvatar(file: Blob): Promise<string> {
  const img = await loadImage(file)
  const side = Math.min(img.naturalWidth, img.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 96, 96)
  for (const q of [0.85, 0.7, 0.55, 0.4]) {
    const url = canvas.toDataURL('image/jpeg', q)
    if (bytesOf(url) <= AVATAR_MAX_BYTES) return url
  }
  throw new Error('avatar too large')
}

/** Фон: до 1600 px по большей стороне, JPEG. */
export async function readBackground(file: Blob): Promise<string> {
  const img = await loadImage(file)
  const { w, h } = fitSize(img.naturalWidth, img.naturalHeight, 1600)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', 0.8)
}
