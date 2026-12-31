// Độ khác biệt trung bình giữa hai khung hình xám thu nhỏ (0-255).
// Nhỏ = máy/giấy đứng yên; lớn = đang di chuyển hoặc đổi trang.
export function frameDiff(a: ArrayLike<number> | null, b: ArrayLike<number>) {
  if (!a || a.length !== b.length || !b.length) return Infinity
  let sum = 0
  for (let i = 0; i < b.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / b.length
}
export const STABLE_DIFF = 3
export const MOTION_DIFF = 10
