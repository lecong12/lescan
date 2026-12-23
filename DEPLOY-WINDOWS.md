# Hướng dẫn chạy và deploy LeScan trên Windows

1. Cài Node.js LTS.
2. Giải nén mã nguồn hoặc clone repo.
3. Mở PowerShell tại thư mục dự án:
   ```powershell
   npm install
   npm run build
   ```
4. Đăng nhập Cloudflare:
   ```powershell
   npx wrangler login
   ```
5. Deploy:
   ```powershell
   npx wrangler deploy
   ```
6. Mở URL HTTPS do Cloudflare cấp bằng Safari trên iPhone.
7. Chọn Chia sẻ → Thêm vào Màn hình chính.

Lưu ý: HTTPS cần thiết để dùng camera. Dữ liệu scan được lưu trong IndexedDB trên trình duyệt iPhone; hãy xuất bản sao lưu định kỳ ra Files.
