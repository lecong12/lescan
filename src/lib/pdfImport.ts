import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { OcrLine } from '../types'

export type ImportedPdfPage = {
  dataUrl: string
  text: string
  ocrLines: OcrLine[]
}

let workerConfigured = false

export async function importPdf(file: File, onProgress?: (page: number, total: number) => void): Promise<ImportedPdfPage[]> {
  if (!workerConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url).toString()
    workerConfigured = true
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjs.getDocument({ data: bytes, useSystemFonts: true }).promise
  const pages: ImportedPdfPage[] = []
  try {
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo)
      const base = page.getViewport({ scale: 1 })
      const scale = Math.min(2.2, 2600 / Math.max(base.width, base.height))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) throw new Error('Không tạo được ảnh trang PDF.')
      await page.render({ canvasContext: context, viewport, canvas } as any).promise
      const dataUrl = canvas.toDataURL('image/jpeg', 0.94)

      const content = await page.getTextContent()
      const items = (content.items as any[]).filter(item => typeof item.str === 'string' && item.str.trim() && Array.isArray(item.transform))
      const lineMap = new Map<string, any[]>()
      for (const item of items) {
        const x = item.transform[4]
        const y = item.transform[5]
        const key = Math.round(y * 2) / 2
        lineMap.set(String(key), [...(lineMap.get(String(key)) || []), { ...item, x, y }])
      }
      const rows = [...lineMap.values()].sort((a, b) => b[0].y - a[0].y)
      const ocrLines: OcrLine[] = rows.map((row, index) => {
        row.sort((a, b) => a.x - b.x)
        const first = row[0]
        const text = row.map((item: any) => item.str).join(' ').replace(/\s+/g, ' ').trim()
        const left = Math.min(...row.map((item: any) => item.x))
        const right = Math.max(...row.map((item: any) => item.x + (item.width || 0)))
        const top = first.y + Math.max(...row.map((item: any) => item.height || 0))
        const bottom = Math.min(...row.map((item: any) => item.y))
        return {
          text, x: left / base.width, width: Math.max(0.01, (right - left) / base.width),
          y: 1 - top / base.height, height: Math.max(0.008, (top - bottom) / base.height),
          paragraphIndex: index, blockIndex: 0
        }
      }).filter(line => line.text)
      pages.push({ dataUrl, text: ocrLines.map(line => line.text).join('\n'), ocrLines })
      onProgress?.(pageNo, pdf.numPages)
    }
  } finally {
    await pdf.destroy()
  }
  return pages
}
