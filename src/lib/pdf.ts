import { PDFDocument } from 'pdf-lib'
import { imageToJpegBytes } from './image'
import type { ScanDocument } from '../types'

export async function makePdf(doc: ScanDocument): Promise<Blob> {
  const pdf = await PDFDocument.create()
  for (const page of doc.pages) {
    const jpg = await pdf.embedJpg(await imageToJpegBytes(page.dataUrl))
    const size = jpg.scale(1); const a4 = { width: 595.28, height: 841.89 }
    const ratio = Math.min(a4.width / size.width, a4.height / size.height)
    const width = size.width * ratio; const height = size.height * ratio
    const p = pdf.addPage([a4.width, a4.height]); p.drawImage(jpg, { x: (a4.width - width) / 2, y: (a4.height - height) / 2, width, height })
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' })
}
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500)
}