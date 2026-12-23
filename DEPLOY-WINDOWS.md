# Hướng dẫn chạy và deploy LeScan trên Windows

## 1. Chạy thử trên Windows

1. Cài Node.js LTS.
2. Clone repository và mở PowerShell tại thư mục dự án:
   ```powershell
   git clone https://github.com/lecong12/lescan.git
   cd lescan
   npm install
   npm run dev
   ```
3. Mở địa chỉ Vite hiển thị trong terminal để xem giao diện trên máy tính.

## 2. Deploy thủ công bằng Wrangler

```powershell
npm install
npm run build
npx wrangler login
npx wrangler deploy
```

Cloudflare sẽ cấp URL HTTPS dạng `https://lescan.<ten-tai-khoan>.workers.dev` nếu workers.dev đã được bật.

## 3. Tự động deploy từ GitHub Actions

Repository đã có workflow deploy. Để bật:

1. Mở GitHub → repository `lecong12/lescan` → Settings → Secrets and variables → Actions.
2. Chọn New repository secret và thêm:
   - `CLOUDFLARE_API_TOKEN`: API Token có quyền Workers Scripts: Edit và Account Settings: Read cho đúng Cloudflare account.
   - `CLOUDFLARE_ACCOUNT_ID`: Account ID của Cloudflare.
3. Sau khi lưu hai secrets, mỗi lần cập nhật mã ứng dụng trên `main`, GitHub Actions sẽ build và deploy.

Không gửi API Token trong chat, không ghi token vào mã nguồn hoặc file .env được commit.

## 4. Cài trên iPhone

1. Mở URL HTTPS bằng Safari trên iPhone.
2. Cho phép truy cập camera khi được hỏi.
3. Chọn Chia sẻ → Thêm vào Màn hình chính.
4. Chụp thử một tài liệu, chỉnh bốn góc, lưu PDF.
5. Vào Cài đặt LeScan → Sao lưu tài liệu để xuất bản sao lưu định kỳ ra Files.

## 5. Quyền riêng tư và lưu trữ

- Ảnh quét, nội dung OCR và tài liệu không được gửi lên máy chủ LeScan.
- Cloudflare chỉ phân phối mã ứng dụng tĩnh/PWA.
- Camera yêu cầu HTTPS và quyền truy cập của Safari.
- OCR Tesseract có thể tải worker và dữ liệu ngôn ngữ trong lần đầu; nội dung tài liệu được xử lý trên trình duyệt.
- IndexedDB có thể bị Safari dọn trong một số tình huống. Hãy thường xuyên xuất bản sao lưu ra ứng dụng Files.
- Bản hiện tại cho phép người dùng chỉnh bốn góc thủ công; tự động phát hiện mép giấy bằng computer vision là hạng mục nâng cấp tiếp theo.
