import { Document, Packer, Paragraph, TextRun, PageBreak, AlignmentType } from 'docx'
import type { ScanDocument, OcrLine } from '../types'

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function buildPage(lines: OcrLine[], fallbackText: string): Paragraph[] {
  const source: OcrLine[] = lines.length
    ? [...lines].filter(line => line.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x)
    : fallbackText.split(/\r?\n/).filter(Boolean).map((text, index) => ({ text, x: 0.08, y: 0.04 + index * 0.025, height: 0.018 }))

  // Tesseract already provides paragraph boundaries. Use them instead of
  // guessing paragraph breaks from tiny vertical gaps between OCR lines.
  const groups: OcrLine[][] = []
  for (const line of source) {
    const current = groups[groups.length - 1]
    const previous = current?.[current.length - 1]
    const sameParagraph = current && line.paragraphIndex !== undefined &&
      previous?.paragraphIndex !== undefined && line.paragraphIndex === previous.paragraphIndex
    const fallbackSameParagraph = current && line.paragraphIndex === undefined &&
      previous?.paragraphIndex === undefined &&
      line.y - (previous.y + previous.height) < Math.max(0.025, previous.height * 2.8)
    if (sameParagraph || fallbackSameParagraph) current!.push(line)
    else groups.push([line])
  }

  return groups.map((group, index) => {
    const first = group[0]
    const last = group[group.length - 1]
    const center = first.x + (first.width || 0.6) / 2
    let alignment = AlignmentType.JUSTIFIED
    // Only infer centered/right alignment for short, single-line headings.
    if (group.length === 1 && center > 0.34 && center < 0.66 && (first.width || 0) < 0.58) alignment = AlignmentType.CENTER
    else if (group.length === 1 && first.x > 0.62 && (first.width || 0) < 0.34) alignment = AlignmentType.RIGHT

    const fontSize = clamp(Math.max(...group.map(line => line.height)) * 690, 9, 14)
    const previousGroup = groups[index - 1]
    const previousEnd = previousGroup ? previousGroup[previousGroup.length - 1].y + previousGroup[previousGroup.length - 1].height : 0
    const before = index === 0 ? Math.max(0, first.y * 15840) : Math.max(0, (first.y - previousEnd) * 15840)
    // Join visual lines with spaces inside a Word paragraph. Word then wraps
    // naturally to the page width instead of forcing OCR line breaks.
    const paragraphText = group.map(line => line.text.trim()).filter(Boolean).join(' ')
    return new Paragraph({
      alignment,
      indent: { left: Math.round(clamp(first.x, 0, 0.55) * 6500) },
      spacing: { before: Math.round(clamp(before, 0, 500)), after: 0, line: 280 },
      children: [new TextRun({ text: paragraphText, font: 'Times New Roman', size: Math.round(fontSize * 2) })]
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
    description: 'Văn bản OCR có thể chỉnh sửa; giữ cấu trúc đoạn và để Word tự xuống dòng.',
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
