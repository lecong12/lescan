# LeScan

Ứng dụng PWA quét tài liệu, tạo PDF và OCR. Thiết kế local-first: ảnh và tài liệu được lưu trong IndexedDB trên trình duyệt của thiết bị; không có tài khoản hoặc backend lưu trữ.

## Chạy trên Windows

```powershell
npm install
npm run dev
```

## Kiểm tra build

```powershell
npm run build
```

## Deploy Cloudflare Workers

```powershell
npm run build
npx wrangler login
npx wrangler deploy
```

## Cài trên iPhone

Mở URL HTTPS bằng Safari → Chia sẻ → Thêm vào MH chính. Cho phép truy cập camera khi được hỏi.

## Quyền riêng tư và giới hạn hiện tại

- Camera yêu cầu HTTPS và quyền truy cập của Safari.
- Ảnh, bản quét, OCR đã lưu và tệp sao lưu nằm trên thiết bị.
- OCR Tesseract có thể tải dữ liệu ngôn ngữ lần đầu; quá trình này không tải tài liệu lên máy chủ.
- MVP hiện chưa có nhận diện tự động bốn góc và chỉnh phối cảnh.
- Xuất bản sao lưu định kỳ ra Files để tránh mất dữ liệu nếu Safari dọn bộ nhớ website.
