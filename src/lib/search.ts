import type { ScanDocument } from '../types'

export function normalizeSearchText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()
}

export function matchesDocumentQuery(doc: ScanDocument, query: string): boolean {
  const needle = normalizeSearchText(query)
  if (!needle) return true
  const haystack = normalizeSearchText([
    doc.title,
    doc.folder || '',
    ...(doc.tags || []),
    ...doc.pages.map(page => page.text || '')
  ].join(' '))
  return needle.split(/\s+/).every(word => haystack.includes(word))
}
