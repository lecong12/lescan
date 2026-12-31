import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { imageToJpegBytes } from './image'
import type { ScanDocument } from '../types'
import { stripDiacritics, lightSize } from './pdfText'

export type PdfQuality = 'original' | 'light'
async function jpegBytes(dataUrl: string, quality: PdfQuality): Promise<Uint8Array> {
  if (quality === 'original') return imageToJpegBytes(dataUrl)
  const img = new Image()
  await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('Không đọc được ảnh trang.')); img.src = dataUrl })
  const size = lightSize(img.naturalWidth, img.naturalHeight)
  const canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height
  const ctx = canvas.getContext('2d'); if (!ctx) return imageToJpegBytes(dataUrl)
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size.width, size.height); ctx.drawImage(img, 0, 0, size.width, size.height)
  return imageToJpegBytes(canvas.toDataURL('image/jpeg', 0.72))
}
export async function makePdf(doc: ScanDocument, quality: PdfQuality = 'original'): Promise<Blob> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(doc.title); pdf.setAuthor('LeScan'); pdf.setCreator('LeScan')
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (const page of doc.pages) {
    const jpg = await pdf.embedJpg(await jpegBytes(page.dataUrl, quality))
    const size = jpg.scale(1); const a4 = { width: 595.28, height: 841.89 }
    const ratio = Math.min(a4.width / size.width, a4.height / size.height)
    const width = size.width * ratio; const height = size.height * ratio
    const x = (a4.width - width) / 2; const y = (a4.height - height) / 2
    const p = pdf.addPage([a4.width, a4.height]); p.drawImage(jpg, { x, y, width, height })
    // Lớp chữ ẩn từ OCR để PDF tìm kiếm được (bỏ dấu vì font chuẩn PDF không có tiếng Việt).
    for (const line of page.ocrLines || []) {
      const text = stripDiacritics(line.text).trim(); if (!text) continue
      const fontSize = Math.max(4, Math.min(28, line.height * height))
      p.drawText(text.slice(0, 300), { x: x + (line.x || 0) * width, y: y + height - ((line.y || 0) + line.height) * height, size: fontSize, font, color: rgb(1, 1, 1), opacity: 0 })
    }
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500)
}
