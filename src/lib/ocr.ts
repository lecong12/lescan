import type { ScanPage } from '../types'

export function prepareOcrImage(source: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(2, 3200 / Math.max(image.naturalWidth, image.naturalHeight))
      const width = Math.max(1, Math.round(image.naturalWidth * scale))
      const height = Math.max(1, Math.round(image.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return reject(new Error('Không thể chuẩn bị ảnh cho OCR.'))
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, width, height)
      const pixels = context.getImageData(0, 0, width, height)
      const data = pixels.data
      // Mild grayscale + contrast enhancement. Avoid hard thresholding,
      // which destroys Vietnamese diacritics and thin serif strokes.
      for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
        const enhanced = Math.max(0, Math.min(255, (gray - 128) * 1.18 + 128))
        data[i] = data[i + 1] = data[i + 2] = enhanced
      }
      context.putImageData(pixels, 0, 0)
      resolve(canvas.toDataURL('image/png'))
    }
    image.onerror = () => reject(new Error('Không đọc được ảnh để OCR.'))
    image.src = source
  })
}

export async function recognizeVietnamese(worker: any, source: string) {
  const prepared = await prepareOcrImage(source)
  await worker.setParameters({
    preserve_interword_spaces: '1',
    user_defined_dpi: '300',
    tessedit_pageseg_mode: '6',
    textord_heavy_nr: '1',
    language_model_penalty_non_freq_dict_word: '0.2'
  })
  return worker.recognize(prepared)
}
