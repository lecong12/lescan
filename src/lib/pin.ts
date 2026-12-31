// Khóa PIN giao diện: chỉ lưu bản băm SHA-256 kèm muối, không lưu PIN gốc.
export const PIN_KEY = 'lescan-pin-hash'
export function validPin(pin: string) { return /^\d{4,6}$/.test(pin) }
export async function hashPin(pin: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}:${pin}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}
export async function makePinRecord(pin: string) {
  const salt = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('')
  return `${salt}.${await hashPin(pin, salt)}`
}
export async function checkPin(pin: string, record: string | null) {
  if (!record || !validPin(pin)) return false
  const [salt, expected] = record.split('.')
  if (!salt || !expected) return false
  return (await hashPin(pin, salt)) === expected
}
