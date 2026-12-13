# HymnSheet

HymnSheet là ứng dụng tạo và chỉnh sửa sheet nhạc trên iOS, Android và Web (React Native, Expo, TypeScript), dùng phông ký âm **Bravura (SMuFL)** và hỗ trợ quét tài liệu qua **Cloudflare Workers AI**.

## Tính năng chính

- **Soạn thảo sheet nhạc 2 chế độ**: Khuông nhạc nối tiếp nhiều ô nhịp trên cùng dòng (mặc định) và nút **Phóng to 1 ô** để chấm nốt tỉ mỉ trên màn hình nhỏ.
- **Ký âm đầy đủ chuẩn quốc tế**: Hóa biểu 24 giọng Trưởng/Thứ (`C Major`, `G Major`, `A Minor`…), dấu hóa (`♯`, `♭`, `♮`), trường độ từ **Tròn → Móc kép (1/16)**, **chấm dôi**, **dấu nối trường độ (Tie)**, **nhịp lấy đà**, đa dạng nhịp (`2/4`, `3/4`, `4/4`, `6/8`) và **nhãn đoạn** (`ĐK`, `Phiên khúc`…).
- **Viết lời dưới khuông nhạc**: Hỗ trợ 1–4 lời tiếng Việt có dấu, gõ từng âm tiết (`Space`/`Enter` tự nhảy sang nốt kế, tự bỏ qua dấu lặng & nốt nối `tie`) hoặc rải nhanh cả câu lời vào ô nhịp.
- **Gợi ý hợp âm phía trên khuông nhạc (Offline)**: Động cơ hòa âm Viterbi với 2 phong cách **Cơ bản** (dễ đệm) và **Nâng cao** (màu & bass đảo như `G/B`, `C/E`, `Dm7`), mặc định chỉ điền chỗ trống để không ghi đè hợp âm tự nhập, kèm Top 3 gợi ý cho từng ô nhịp và bộ ghép hợp âm thủ công.
- **Thay đổi tone lên xuống (Transpose)**: Nút `-½` / `+½` nửa cung và bảng chọn giọng (có tùy chọn chỉ đổi hóa biểu), tự động chuyển hóa biểu, nốt nhạc và toàn bộ hợp âm (kể cả bass đảo), kèm cảnh báo và nút dịch `±1 quãng tám` khi vượt `G3–C6`.
- **Quét tài liệu (Cloudflare Workers AI) & Nhập MusicXML offline**: Chụp/chọn ảnh bản nhạc (hoặc tách từng trang PDF trên Web) gửi qua `omr-worker/`, duyệt kết quả trước khi **Tạo bản nhạc mới** hoặc **Nối vào bản hiện tại**; hỗ trợ nhập trực tiếp file `.xml` (MusicXML) không cần mạng.

## Chạy dự án

```sh
npm ci
npm run web
```

Dùng `npm run android` hoặc `npm run ios` cho môi trường Expo native.

### Kiểm thử tự động

```sh
npm run typecheck
npm test
npm --prefix omr-worker run typecheck
npm --prefix omr-worker test
```

### Dịch vụ quét Cloudflare Workers AI

Ứng dụng đã gắn sẵn URL Worker mặc định:
`https://hymnsheet-omr-worker.thanhnhattnn.workers.dev`

Xem hướng dẫn trong [`omr-worker/README.md`](omr-worker/README.md) nếu bạn muốn tự deploy hoặc chỉnh sửa Worker (hoặc ghi đè bằng `EXPO_PUBLIC_OMR_WORKER_URL` / mục **Cài đặt** trong app).

### Build bản iOS Unsigned Pre-release bằng GitHub Actions

1. Vào tab **Actions** trên GitHub → chọn **Build iOS Unsigned Pre-release**.
2. Bấm **Run workflow** (có thể để trống `tag` để tự sinh `v0.2.0-pre.<số-lần-chạy>`).
3. Khi chạy xong, file `.ipa` unsigned sẽ có ở cả mục **Artifacts** lẫn trang **Releases** (gắn nhãn **Pre-release**) để cài kiểm thử qua AltStore / SideStore / Sideloadly / TrollStore.

Phông Bravura được phân phối theo giấy phép kèm trong `assets/Bravura-LICENSE.txt`.
