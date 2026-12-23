# LeScan

LeScan là PWA quét tài liệu theo hướng local-first. Ảnh quét và hồ sơ tài liệu được lưu trong IndexedDB của trình duyệt trên iPhone; ứng dụng không có tài khoản, backend hay cơ sở dữ liệu máy chủ.

## Tính năng hiện có

- Chụp tài liệu bằng camera sau của iPhone (HTTPS và quyền camera).
- Nhập ảnh từ thư viện.
- Điều chỉnh thủ công bốn góc giấy và làm phẳng phối cảnh bằng phép biến đổi homography.
- Bộ lọc ảnh: gốc, tài liệu, xám, trắng đen.
- Quản lý tài liệu nhiều trang, đổi tên, xóa trang.
- Xuất PDF và JPG.
- OCR tiếng Việt + tiếng Anh bằng Tesseract.js.
- Sao lưu/khôi phục thư viện thành JSON.
- PWA, hoạt động offline sau khi tải ứng dụng và tài nguyên giao diện.
- Yêu cầu trình duyệt giữ dữ liệu cục bộ lâu dài nếu API Storage Persistence được hỗ trợ.

## Chạy trên Windows

```powershell
npm install
npm run dev
```

## Kiểm tra build

```powershell
npm run build
```

GitHub Actions tự động chạy kiểm tra build mỗi khi push lên `main`.

## Deploy Cloudflare Pages

Dự án được kết nối với GitHub repository `lecong12/lescan` và tự động build/deploy khi có commit mới trên nhánh `main`.

- Build command: `npm run build`
- Build output directory: `dist`
- Website: https://lescan-1vz.pages.dev

## Deploy Cloudflare Workers bằng Wrangler (tùy chọn)

Nếu muốn triển khai dưới dạng Worker riêng thay vì Cloudflare Pages:

```powershell
npm run build
npx wrangler login
npx wrangler deploy
```

## Cài trên iPhone

Mở URL HTTPS bằng Safari → Chia sẻ → Thêm vào Màn hình chính. Cho phép truy cập camera khi được hỏi.

## Quyền riêng tư và lưu trữ

- Ảnh quét, nội dung OCR và tài liệu không được gửi lên máy chủ LeScan.
- Camera yêu cầu HTTPS và quyền truy cập của Safari.
- OCR Tesseract có thể tải worker và dữ liệu ngôn ngữ trong lần đầu; nội dung tài liệu được xử lý trên trình duyệt.
- IndexedDB có thể bị Safari dọn trong một số tình huống. Hãy thường xuyên xuất bản sao lưu ra ứng dụng Files.
- Bản hiện tại cho phép người dùng chỉnh bốn góc thủ công; tự động phát hiện mép giấy bằng computer vision là hạng mục nâng cấp tiếp theo.
