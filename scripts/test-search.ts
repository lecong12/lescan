import assert from 'node:assert/strict'
import { matchesDocumentQuery, normalizeSearchText } from '../src/lib/search.ts'

assert.equal(normalizeSearchText('  Hóa ĐƠN điện  '), 'hoa don dien')
const doc = { id:'1', title:'Hóa đơn tháng 12', folder:'Kế toán', tags:['điện'], createdAt:1, updatedAt:1, pages:[{ id:'p1', dataUrl:'data:image/jpeg;base64,x', createdAt:1, filter:'original' as const, text:'Tổng tiền thanh toán' }] }
assert.equal(matchesDocumentQuery(doc, 'hoa don'), true)
assert.equal(matchesDocumentQuery(doc, 'ke toan'), true)
assert.equal(matchesDocumentQuery(doc, 'thanh toan'), true)
assert.equal(matchesDocumentQuery(doc, 'hop dong'), false)
console.log('search tests passed')
