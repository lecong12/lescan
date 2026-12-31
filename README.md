# LeScan

LeScan là PWA quét tài liệu theo hướng local-first. Ảnh quét và hồ sơ tài liệu được lưu trong IndexedDB của trình duyệt trên iPhone; ứng dụng không có tài khoản, backend hay cơ sở dữ liệu máy chủ.

## Tính năng hiện có

- Chụp tài liệu bằng camera sau của iPhone (HTTPS và quyền camera).
- Nhập ảnh từ thư viện.
- Điều chỉnh thủ công bốn góc giấy và làm phẳng phối cảnh bằng phép biến đổi homography.
- Bộ lọc ảnh: màu, tài liệu, rõ nét, sáng, xám, trắng đen.
- Quản lý tài liệu nhiều trang: thư mục, thẻ, khóa đánh dấu, đổi tên, sắp xếp/kéo thả trang, xoay, nhân bản, chọn nhiều trang, xem lớn từng trang.
- Nhập nhiều ảnh/PDF thành một tài liệu; xuất PDF, Word (.docx) và JPG; chia sẻ qua bảng chia sẻ của iPhone.
- OCR tiếng Việt + tiếng Anh bằng Tesseract.js; tìm kiếm không dấu theo tên, thư mục, thẻ và nội dung OCR; chép văn bản OCR.
- Yêu thích/ghim tài liệu, gộp nhiều tài liệu, tách trang đã chọn thành tài liệu mới, thùng rác khôi phục được, đèn flash camera, OCR tất cả trang một lần, PDF tìm kiếm được chữ (lớp chữ ẩn từ OCR) với tùy chọn bản nhẹ.
- Sao lưu/khôi phục thư viện thành JSON; khôi phục kiểm tra dữ liệu và không ghi đè tài liệu trùng mã.
- PWA, hoạt động offline sau khi tải ứng dụng và tài nguyên giao diện.
- Yêu cầu trình duyệt giữ dữ liệu cục bộ lâu dài nếu API Storage Persistence được hỗ trợ.

## Chạy trên Windows

```powershell
npm install
npm run dev
```

## Kiểm tra build

```powershell
npm test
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
- Quét nhiều trang tự động nhận diện mép giấy; nhập từng ảnh có thể chỉnh bốn góc thủ công. Nếu nhận diện tự động không đủ bốn góc, hãy chụp lại trên nền tương phản.
