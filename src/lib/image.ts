import type { ScanFilter } from '../types'

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(file) })
}
export function processImage(source: string, filter: ScanFilter): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas'); const max = 2400; const scale = Math.min(1, max / Math.max(img.width, img.height))
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d'); if (!ctx) return reject(new Error('Không thể xử lý ảnh.'))
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      if (filter !== 'original') {
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height); const d = image.data
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
          if (filter === 'gray') d[i] = d[i + 1] = d[i + 2] = lum
          if (filter === 'bw') { const v = lum > 165 ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v }
          if (filter === 'document') { const v = Math.max(0, Math.min(255, (lum - 128) * 1.55 + 145)); d[i] = d[i + 1] = d[i + 2] = v }
        }
        ctx.putImageData(image, 0, 0)
      }
      resolve(canvas.toDataURL('image/jpeg', 0.88))
    }
    img.onerror = () => reject(new Error('Không đọc được ảnh.')); img.src = source
  })
}
export async function imageToJpegBytes(dataUrl: string): Promise<Uint8Array> {
  const response = await fetch(dataUrl); return new Uint8Array(await response.arrayBuffer())
}