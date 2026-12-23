import { zipSync, strToU8 } from 'fflate'
import type { ScanDocument, OcrLine } from '../types'

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

function makeParagraphs(lines: OcrLine[], fallbackText: string): string[] {
  const sorted = [...lines].filter(line => line.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x)
  if (!sorted.length) return fallbackText.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean).map(text => paragraphXml(text, 12, 'both', 0))

  const groups: OcrLine[][] = []
  const startsNewParagraph = (text: string) =>
    /^(?:[-•▪●]|\\+\\s|(?:Điều\\s+\\d+\\.|[IVX]+\\.|\\d+(?:\\.\\d+)*[.)]?)\\s|Bước\\s+\\d+[:.])/iu.test(text.trim()) ||
    /^(?:QUYẾT ĐỊNH|THỂ LỆ|NƠI NHẬN|BAN TỔ CHỨC|TRƯỞNG BAN|PHÓ TRƯỞNG BAN)/iu.test(text.trim())

  for (const line of sorted) {
    const current = line.text.trim()
    const group = groups[groups.length - 1]
    const previous = group?.[group.length - 1]
    if (!previous) { groups.push([line]); continue }

    const gap = line.y - (previous.y + previous.height)
    const lineHeight = Math.max(previous.height, line.height, 0.012)
    const indentShift = line.x - previous.x
    const newMarker = startsNewParagraph(current)
    const hasParagraphIds = line.paragraphIndex !== undefined && previous.paragraphIndex !== undefined
    const sameOcrParagraph = hasParagraphIds &&
      line.paragraphIndex === previous.paragraphIndex &&
      (line.blockIndex ?? 0) === (previous.blockIndex ?? 0)

    // Tesseract's paragraph/block hierarchy is the strongest signal. If it is
    // absent, use a tolerant geometric rule: scanned lines often have noisy
    // bounding boxes, so a strict 1.45-line-height threshold splits sentences.
    const sameVisualParagraph = !hasParagraphIds &&
      gap >= -0.012 &&
      gap <= Math.max(0.085, lineHeight * 3.2) &&
      indentShift < 0.12

    if (!newMarker && (sameOcrParagraph || sameVisualParagraph)) group.push(line)
    else groups.push([line])
  }

  return groups.map(group => {
    const first = group[0]
    const center = first.x + (first.width || 0.6) / 2
    const text = group.map(line => line.text.trim()).filter(Boolean).join(' ')
    const upper = text === text.toLocaleUpperCase('vi-VN')
    let align = 'both'
    if (upper || (group.length === 1 && center > 0.36 && center < 0.64 && (first.width || 0) < 0.62)) align = 'center'
    else if (group.length === 1 && first.x > 0.62 && (first.width || 0) < 0.35) align = 'right'
    const fontSize = clamp(Math.max(...group.map(line => line.height)) * 690, 10, 14)
    const indent = Math.round(clamp(first.x - 0.08, 0, 0.25) * 720)
    return paragraphXml(text, fontSize, align, indent)
  })
}
function paragraphXml(text: string, fontSize: number, align: string, indent: number): string {
  const halfPoints = Math.round(fontSize * 2)
  return `<w:p><w:pPr><w:jc w:val="${align}"/><w:ind w:firstLine="${indent}"/><w:spacing w:after="100" w:line="300" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="${halfPoints}"/><w:lang w:val="vi-VN"/></w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`
}

export async function makeWord(doc: ScanDocument): Promise<Blob> {
  const body: string[] = []
  for (let pageIndex = 0; pageIndex < doc.pages.length; pageIndex++) {
    const page = doc.pages[pageIndex]
    const paragraphs = makeParagraphs(page.ocrLines || [], page.text || '')
    if (!paragraphs.length) throw new Error('Trang ' + (pageIndex + 1) + ' chưa có nội dung OCR. Hãy chạy OCR lại trước khi xuất Word.')
    if (pageIndex > 0) body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
    body.push(...paragraphs)
  }
  if (!body.length) throw new Error('Tài liệu chưa có nội dung để xuất Word.')

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="500" w:footer="500"/></w:sectPr></w:body></w:document>`
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/document.xml': strToU8(documentXml),
    'word/styles.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr></w:style></w:styles>')
  }
  const zipped = zipSync(files, { level: 6 })
  return new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}
