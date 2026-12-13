# HymnSheet OMR Worker (Cloudflare Workers + Workers AI)

Dịch vụ quét ảnh bản nhạc hoàn toàn **serverless** (không cần Docker hay VPS), chạy trên **Cloudflare Workers Free** (100.000 request/ngày + 10.000 Neurons/ngày miễn phí trên Workers AI).

## Triển khai trong 3 bước

### 1. Cài đặt và đăng nhập Cloudflare
```sh
cd omr-worker
npm install
npx wrangler login
```

### 2. Deploy Worker lên Cloudflare
```sh
npm run deploy
```
Sau khi deploy xong, Wrangler sẽ in ra URL dạng:
`https://hymnsheet-omr-worker.<tai-khoan-cua-ban>.workers.dev`

*(Tùy chọn bảo mật nội bộ)* Nếu muốn khóa riêng bằng mật khẩu token:
```sh
npx wrangler secret put API_TOKEN
```
Mặc định khi không đặt `API_TOKEN`, Worker vẫn được bảo vệ bằng **giới hạn 20 lượt quét/giờ/IP** (`RATE_LIMIT_MAX_PER_HOUR`) và giới hạn ảnh ≤ 6 MB.

### 3. Gắn URL mặc định vào ứng dụng HymnSheet
Tạo file `.env` ở thư mục gốc của dự án `HymnSheet`:
```env
EXPO_PUBLIC_OMR_WORKER_URL=https://hymnsheet-omr-worker.<tai-khoan-cua-ban>.workers.dev
```
Người dùng mở ứng dụng lên là quét được ngay mà **không cần nhập cấu hình gì**. Ngoài ra có thể ghi đè URL/Token trong mục **Cài đặt** ngay trong ứng dụng khi cần thử nghiệm.

## Kiểm thử cục bộ
```sh
npm run typecheck
npm test
```
