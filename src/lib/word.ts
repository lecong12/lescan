import { Document, Packer, Paragraph, TextRun, PageBreak, AlignmentType } from 'docx'
import type { ScanDocument, OcrLine } from '../types'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function pageParagraphs(lines: OcrLine[], fallbackText: string): Paragraph[] {
  const source = lines.length ? [...lines].sort((a, b) => a.y - b.y || a.x - b.x) :
    fallbackText.split(/\r?\n/).filter(Boolean).map((text, index) => ({ text, x: 0, y: index * 0.025, height: 0.018 }))
  let previousY = 0
  return source.map((line, index) => {
    const fontSize = clamp(line.height * 690, 8, 22)
    const gap = index === 0 ? line.y * 690 : Math.max(0, (line.y - previousY) * 690 - fontSize)
    previousY = line.y
    return new Paragraph({
      alignment: AlignmentType.LEFT,
      indent: { left: Math.round(clamp(line.x, 0, 0.8) * 9000) },
      spacing: { before: Math.round(clamp(gap, 0, 90) * 20), after: 0, line: 260 },
      children: [new TextRun({ text: line.text, font: 'Arial', size: Math.round(fontSize * 2) })]
    })
  })
}

export async function makeWord(doc: ScanDocument): Promise<Blob> {
  const children: Paragraph[] = []
  doc.pages.forEach((page, index) => {
    if (index > 0) children.push(new Paragraph({ children: [new PageBreak()] }))
    children.push(...pageParagraphs(page.ocrLines || [], page.text || ''))
  })
  const document = new Document({
    creator: 'LeScan',
    title: doc.title,
    description: 'Văn bản OCR có thể chỉnh sửa, tái tạo vị trí dòng theo bản quét.',
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1000, right: 1000, bottom: 1000, left: 1000 }
        }
      },
      children
    }]
  })
  return Packer.toBlob(document)
}
