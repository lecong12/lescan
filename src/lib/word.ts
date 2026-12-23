import { zipSync, strToU8 } from 'fflate'
import type { ScanDocument, OcrLine } from '../types'

const PAGE_W = 595.28
const PAGE_H = 841.89
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

async function normalizePageImage(dataUrl: string): Promise<string> {
  if (dataUrl.startsWith('data:image/png;base64,') || dataUrl.startsWith('data:image/jpeg;base64,')) return dataUrl
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) return reject(new Error('Không thể chuyển ảnh trang sang định dạng Word hỗ trợ.'))
      context.drawImage(image, 0, 0)
      resolve(canvas.toDataURL('image/png'))
    }
    image.onerror = () => reject(new Error('Không đọc được ảnh trang để xuất Word.'))
    image.src = dataUrl
  })
}

function decodeDataUrl(dataUrl: string): { bytes: Uint8Array; ext: string; mime: string } {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/)
  if (!match) throw new Error('Ảnh trang không đúng định dạng để xuất Word.')
  const mime = match[1]
  const binary = atob(match[2])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return { bytes, ext: mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png', mime }
}

function textBox(line: OcrLine, index: number): string {
  const x = clamp(line.x, 0, 1) * PAGE_W
  const y = clamp(line.y, 0, 1) * PAGE_H
  const width = clamp(line.width || 0.65, 0.025, 1) * PAGE_W
  const height = clamp(line.height, 0.008, 0.12) * PAGE_H
  const fontSize = clamp(height * 0.82, 5.5, 24)
  const text = xml(line.text.trim())
  // Each OCR line is a real editable Word text box. White fill masks the
  // corresponding pixels in the reference scan without changing other areas.
  return `<w:p><w:r><w:pict><v:shape id="ocr_${index}" type="#_x0000_t202" style="position:absolute;margin-left:${x.toFixed(2)}pt;margin-top:${y.toFixed(2)}pt;width:${(width + 2).toFixed(2)}pt;height:${(height + 2).toFixed(2)}pt;z-index:1;mso-position-horizontal-relative:page;mso-position-vertical-relative:page" stroked="f" filled="t" fillcolor="#FFFFFF"><v:textbox inset="1pt,0pt,1pt,0pt"><w:txbxContent><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="exact"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="${Math.round(fontSize * 2)}"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>`
}

export async function makeWord(doc: ScanDocument): Promise<Blob> {
  const files: Record<string, Uint8Array> = {}
  const contentTypes = new Set<string>()
  const rels: string[] = []
  const body: string[] = []
  let relId = 1

  for (let pageIndex = 0; pageIndex < doc.pages.length; pageIndex++) {
    const page = doc.pages[pageIndex]
    const normalizedImage = await normalizePageImage(page.dataUrl)
    const image = decodeDataUrl(normalizedImage)
    const imageName = `page${pageIndex + 1}.${image.ext}`
    const imageRel = `rId${relId++}`
    files[`word/media/${imageName}`] = image.bytes
    contentTypes.add(`<Default Extension="${image.ext}" ContentType="${image.mime}"/>`)
    rels.push(`<Relationship Id="${imageRel}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${imageName}"/>`)

    // Full-page reference scan remains visible, including seals, signatures,
    // logos, tables and typography. OCR text boxes sit above it and are editable.
    body.push(`<w:p><w:r><w:pict><v:shape id="page_bg_${pageIndex + 1}" type="#_x0000_t75" style="position:absolute;margin-left:0pt;margin-top:0pt;width:${PAGE_W}pt;height:${PAGE_H}pt;z-index:-251658240;mso-position-horizontal-relative:page;mso-position-vertical-relative:page" stroked="f" filled="t"><v:imagedata r:id="${imageRel}" o:title="Trang ${pageIndex + 1}"/></v:shape></w:pict></w:r></w:p>`)

    const lines: OcrLine[] = (page.ocrLines || []).filter(line => line.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x)
    if (!lines.length) throw new Error('Trang ' + (pageIndex + 1) + ' chưa có dòng OCR. Không xuất DOCX chỉ chứa ảnh; hãy chạy OCR lại trang này.')
    lines.forEach((line, index) => body.push(textBox(line, pageIndex * 10000 + index)))
    if (pageIndex < doc.pages.length - 1) body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><w:body><w:p><w:r><w:pict><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/></v:shapetype><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype></w:pict></w:r></w:p>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`
  files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...contentTypes].join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`)
  files['_rels/.rels'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  files['word/_rels/document.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`)
  files['word/document.xml'] = strToU8(documentXml)
  files['word/styles.xml'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>')
  const zipped = zipSync(files, { level: 6 })
  return new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}
