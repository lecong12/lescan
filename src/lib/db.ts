import { openDB } from 'idb'
import type { ScanDocument } from '../types'

const DB_NAME = 'lescan-local'
const DB_VERSION = 1
const database = openDB(DB_NAME, DB_VERSION, {
  upgrade(db) { if (!db.objectStoreNames.contains('documents')) db.createObjectStore('documents', { keyPath: 'id' }) }
})

export async function getDocuments(includeDeleted = false): Promise<ScanDocument[]> {
  const db = await database
  return (await db.getAll('documents')).filter(doc => includeDeleted || !doc.deletedAt).sort((a, b) => b.updatedAt - a.updatedAt)
}
export async function saveDocument(doc: ScanDocument): Promise<void> {
  const db = await database
  await db.put('documents', doc)
}
export async function deleteDocument(id: string): Promise<void> {
  const db = await database
  await db.delete('documents', id)
}
export async function exportBackup(): Promise<Blob> {
  const docs = await getDocuments(true)
  return new Blob([JSON.stringify({ app: 'LeScan', version: 1, exportedAt: new Date().toISOString(), documents: docs })], { type: 'application/json' })
}
function isValidDocument(value: unknown): value is ScanDocument {
  if (!value || typeof value !== 'object') return false
  const doc = value as Partial<ScanDocument>
  return typeof doc.id === 'string' && doc.id.length > 0 &&
    typeof doc.title === 'string' &&
    typeof doc.createdAt === 'number' && typeof doc.updatedAt === 'number' &&
    Array.isArray(doc.pages) && doc.pages.length > 0 &&
    doc.pages.every(page => page && typeof page.id === 'string' &&
      typeof page.dataUrl === 'string' && page.dataUrl.startsWith('data:image/'))
}

export async function importBackup(file: File): Promise<number> {
  const parsed = JSON.parse(await file.text()) as { app?: string; documents?: unknown[] }
  if (parsed.app !== 'LeScan' || !Array.isArray(parsed.documents) || !parsed.documents.every(isValidDocument)) {
    throw new Error('Tệp sao lưu không hợp lệ.')
  }
  const existingIds = new Set((await getDocuments()).map(doc => doc.id))
  let imported = 0
  for (const doc of parsed.documents) {
    // Restoring an older backup must not silently overwrite a newer local copy.
    const restored = existingIds.has(doc.id)
      ? { ...doc, id: crypto.randomUUID(), title: `${doc.title} (khôi phục)` }
      : doc
    await saveDocument(restored)
    imported++
  }
  return imported
}
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist()
  } catch { /* Browser may deny persistent storage; backups remain available. */ }
  return false
}
