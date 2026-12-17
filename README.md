# HymnSheet

**HymnSheet** (`v1.1.0`) là ứng dụng soạn thảo, gợi ý hợp âm, đổi tone, nghe thử với đệm đàn và trình diễn sheet nhạc thánh ca trên **iOS, Android và Web** (React Native, Expo, TypeScript).

Ứng dụng hoạt động theo hướng **ưu tiên trên máy (Offline-First)**: toàn bộ thư viện bản nhạc, âm thanh nhạc cụ thật (Piano, Organ, Guitar), gợi ý hợp âm và trình diễn đều chạy cục bộ không cần tài khoản hay internet.

---

## Tính năng nổi bật

- **Soạn thảo sheet nhạc & Ký âm chuẩn quốc tế**: Hỗ trợ 3 bộ phông ký âm SMuFL (**Bravura**, **Leland**, **Petaluma**), 24 giọng Trưởng/Thứ, dấu hóa, dấu nối (Tie), dấu luyến (Slur), chùm ba (Triplet), nối đuôi tự động, lặp lại / khung `1.`–`2.`, chuyển giọng giữa bài và 1–4 lời tiếng Việt có dấu tự động co giãn khuông nhạc.
- **Gợi ý hợp âm thông minh & Đổi tone 1 chạm**: Động cơ hòa âm Viterbi (2 phong cách **Cơ bản** & **Nâng cao** có hợp âm màu và bass đảo như `G/B`, `D7/F#`), dịch giọng `±½` cung hoặc đổi giọng trực tiếp kèm tự động chuyển đổi toàn bộ nốt, hóa biểu và hợp âm.
- **Nghe thử nhạc cụ thật & Chạy nốt ngang**: Tích hợp bộ mẫu âm thanh **Piano**, **Organ nhà thờ** và **Guitar dây nylon** chạy trên máy; kim chạy 60fps, nổi sáng đồng bộ **Nốt + Hợp âm + Lời**, dải **Chạy nốt ngang**, tắt riêng giai điệu để tập hát cùng đệm đàn, đếm vào 1 ô nhịp và lặp đoạn A–B.
- **Chế độ Nhạc công (Performance Mode)**: Nền tối sân khấu (Stage Dark), hiển thị vừa màn hình như bản PDF, tự cuộn mượt 60fps, giữ sáng màn hình, quản lý **Setlist** và quy đổi **Capo Guitar**.
- **Quét bản nhạc & Xuất / Nhập đa định dạng**: Quét ảnh hoặc PDF nhiều trang (hỗ trợ cả chế độ **Trên máy không cần mạng** và **Qua mạng**); xuất bản in `.pdf` A4, sao lưu/trao đổi qua `.xml` (MusicXML 4.0) và `.json`.

---

## Bộ Tài liệu Chuyển giao, Pháp lý & Phát hành

| Tài liệu | Mục đích |
|---|---|
| [`docs/TECHNICAL_HANDOVER.md`](docs/TECHNICAL_HANDOVER.md) | Kiến trúc hệ thống, bản đồ mã nguồn, chi tiết native audio/OMR, biến môi trường, CI/CD và checklist bàn giao kỹ thuật |
| [`docs/RELEASE_GUIDE.md`](docs/RELEASE_GUIDE.md) | Checklist phát hành, hồ sơ đăng tải App Store & Google Play, hướng dẫn ký số, review notes và quy trình rollback |
| [`docs/PRIVACY_POLICY.md`](docs/PRIVACY_POLICY.md) | Chính sách Quyền riêng tư (Nghị định 13/2023/NĐ-CP, GDPR/CCPA, bảng Apple App Privacy & Google Play Data Safety) |
| [`docs/TERMS_OF_SERVICE.md`](docs/TERMS_OF_SERVICE.md) | Điều khoản Sử dụng, quyền sở hữu nội dung & trách nhiệm bản quyền bản nhạc, miễn trừ trách nhiệm |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | Danh mục đầy đủ giấy phép mã nguồn mở, phông chữ SIL OFL 1.1, SoundFont FluidR3 MIT, ONNX Runtime và lưu ý thương mại |
| [`SECURITY.md`](SECURITY.md) | Chính sách bảo mật, quy trình báo cáo lỗ hổng và kiểm soát an ninh |
| [`CHANGELOG.md`](CHANGELOG.md) | Lịch sử các phiên bản từ `v0.1.0` đến `v1.1.0` |

---

## Khởi chạy & Kiểm thử nhanh

```sh
npm ci
npm run typecheck
npm test
npm run web
```

Xem chi tiết hướng dẫn build iOS cục bộ, GitHub Actions (Mac M1 / Mac Intel) và vận hành `omr-worker/` trong [`docs/TECHNICAL_HANDOVER.md`](docs/TECHNICAL_HANDOVER.md) và [`docs/RELEASE_GUIDE.md`](docs/RELEASE_GUIDE.md).
