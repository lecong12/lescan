import { Document, Packer, Paragraph, TextRun, PageBreak, AlignmentType } from 'docx'
import type { ScanDocument, OcrLine } from '../types'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function buildPage(lines: OcrLine[], fallbackText: string): Paragraph[] {
  const source: OcrLine[] = lines.length
    ? [...lines].filter(line => line.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x)
    : fallbackText.split(/\r?\n/).filter(Boolean).map((text, index) => ({ text, x: 0.08, y: 0.04 + index * 0.025, height: 0.018 }))

  const groups: OcrLine[][] = []
  for (const line of source) {
    const current = groups[groups.length - 1]
    const previous = current?.[current.length - 1]
    const gap = previous ? line.y - (previous.y + previous.height) : Infinity
    const sameBlock = current && gap <= Math.max(0.018, (previous?.height || line.height) * 2.5)
    if (!sameBlock) groups.push([line])
    else current.push(line)
  }

  return groups.map((group, index) => {
    const first = group[0]
    const width = first.width || 0.6
    const center = first.x + width / 2
    let alignment = AlignmentType.JUSTIFIED
    if (width < 0.55 && center > 0.34 && center < 0.66) alignment = AlignmentType.CENTER
    else if (first.x > 0.57 && width < 0.36) alignment = AlignmentType.RIGHT
    const fontSize = clamp(Math.max(...group.map(line => line.height)) * 690, 9, 14)
    const previousGroup = groups[index - 1]
    const previousEnd = previousGroup ? previousGroup[previousGroup.length - 1].y + previousGroup[previousGroup.length - 1].height : 0
    const before = index === 0 ? Math.max(0, first.y * 15840) : Math.max(0, (first.y - previousEnd) * 15840)
    const children: TextRun[] = []
    group.forEach((line, lineIndex) => {
      if (lineIndex) children.push(new TextRun({ break: 1 }))
      children.push(new TextRun({ text: line.text, font: 'Times New Roman', size: Math.round(fontSize * 2) }))
    })
    return new Paragraph({
      alignment,
      indent: { left: Math.round(clamp(first.x, 0, 0.55) * 6500) },
      spacing: { before: Math.round(clamp(before, 0, 500)), after: 0, line: 280 },
      children
    })
  })
}

export async function makeWord(doc: ScanDocument): Promise<Blob> {
  const children: Paragraph[] = []
  doc.pages.forEach((page, index) => {
    if (index > 0) children.push(new Paragraph({ children: [new PageBreak()] }))
    children.push(...buildPage(page.ocrLines || [], page.text || ''))
  })
  const document = new Document({
    creator: 'LeScan',
    title: doc.title,
    description: 'Văn bản OCR có thể chỉnh sửa; bố cục ước lượng từ tọa độ nhận dạng.',
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1701 }
        }
      },
      children
    }]
  })
  return Packer.toBlob(document)
}
