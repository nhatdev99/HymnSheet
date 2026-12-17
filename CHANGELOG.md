# Lịch sử Phiên bản (Changelog) — HymnSheet

Tất cả các thay đổi quan trọng của **HymnSheet** đều được ghi nhận tại đây theo chuẩn [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/) và [Semantic Versioning](https://semver.org/).

---

## [1.1.0] - 2026-12-15

### Thêm mới
- **Chế độ Chạy nốt ngang (Running Notes Ribbon)**: Dải nốt nhạc chạy ngang mượt 60fps với vạch nhịp cố định (28% chiều ngang), hiển thị hợp âm hiện tại → hợp âm sắp tới.
- **Nổi sáng đồng bộ 3 lớp & Kim chạy 60fps**: Tự động làm nổi bật đồng thời **Nốt nhạc + Hợp âm + Lời bài hát** trên khuông nhạc.
- **Tắt riêng Giai điệu (chỉ nghe đệm đàn)**: Hỗ trợ chế độ đệm hát tự do cùng **Đếm vào 1 ô nhịp** (`1 · 2 · 3 · 4` theo đúng loại nhịp `4/4`, `3/4`, `2/4`, `6/8`).

### Sửa lỗi & Cải thiện
- **Sửa lỗi phát âm thanh trên iOS (`HymnSheetAudioModule.swift`)**:
  - Thêm bộ trộn `AVAudioMixerNode` trung gian trước `AVAudioUnitReverb` để phát đồng thời cả kênh giai điệu và kênh đệm hợp âm.
  - Nâng dải lực bấm hợp âm thoát khỏi lớp tiếng nhỏ/tối (`0..64`) của FluidR3 và cân bằng lại âm lượng tổng cho loa iPhone.
  - Thêm bộ đếm mã nốt (`melodyNoteTokens` / `chordNoteTokens`) ngăn lệnh nhả phím của phách trước cắt ngang nốt trùng khi chuyển hợp âm.
- Sắp xếp chuẩn thứ tự preset SoundFont tăng dần (`0:0`, `0:19`, `0:24`) trong `hymnsheet-instruments.sf2`.
- Mở rộng nhận diện ký hiệu hợp âm có ngoặc (`C(add9)`, `Cm(maj7)`, `G(sus4)`).

---

## [1.0.0] - 2026-12-15

### Thêm mới
- **Nghe thử giai điệu & Đệm hợp âm trên máy**: Tích hợp bộ mẫu âm thanh FluidR3 GM rút gọn (`5.63 MB`) cho 3 nhạc cụ **Piano**, **Organ nhà thờ** và **Guitar dây nylon**, hỗ trợ gõ nhịp, lặp đoạn A–B, chạm ô nhịp để nhảy tới và mở rộng dấu lặp (`|: :|`, khung `1.`/`2.`, `D.C.`, `D.S.`, `Coda`).
- **Gợi ý hợp âm thông minh nâng cấp**: Tự động khớp trọng số cao độ, phách mạnh/yếu, nhịp lấy đà và mật độ 1 hoặc 2 hợp âm mỗi ô nhịp với 2 phong cách **Cơ bản** và **Nâng cao**.

---

## [0.4.0] - 2026-12-14

### Thêm mới
- **Chế độ Nhạc công (Musician Performance Mode)**: Nền tối sân khấu (Stage Dark), hiển thị vừa màn hình như bản in PDF, tự cuộn mượt 60fps, giữ sáng màn hình, quản lý Setlist và quy đổi hợp âm theo ngăn Capo Guitar.
- **Hệ thống ký hiệu âm nhạc đầy đủ**: Dấu luyến (Slur), chùm ba (Triplet), nối đuôi tự động (Auto-beaming), chuyển giọng giữa bài, khung lặp `1.`/`2.`, dấu sắc thái (`pp`–`ff`, `sfz`), dấu diễn cảm (`staccato`, `tenuto`, `accent`, `fermata`).
- **3 phông chữ ký âm SMuFL** (`Bravura`, `Leland`, `Petaluma`) và cấu hình hiển thị 2–6 ô nhịp trên mỗi dòng, co giãn khuông nhạc đàn hồi theo độ dài lời tiếng Việt.
- **Nhận diện thương hiệu mới**: Logo nét chỉ liền mạch (`BrandLogo`) và thanh công cụ cố định dùng `Ionicons`.
- **CI/CD Mac M1 & Mac Intel**: Tách 2 workflow build iOS unsigned độc lập (`macos-26` và `macos-26-intel`).

---

## [0.3.0] - 2026-12-14

### Thêm mới
- **Quét bản nhạc trên máy không cần mạng (iOS)**: Module native `HymnSheetOmr` tích hợp `PDFKit`, Apple `Vision` OCR tiếng Việt và `ONNX Runtime 1.24.3` với cơ chế tải gói nhận diện 1 lần.
- **Màn hình quét riêng biệt (`ScanScreen`)**: Hỗ trợ chụp ảnh, chọn ảnh và tách từng trang PDF.
- **Xuất & Nhập đa định dạng**: Xuất bản in `.pdf` A4 sắc nét, xuất/nhập tệp nhạc `.xml` (MusicXML 4.0) và `.json`.

---

## [0.2.0] - 2026-12-13

### Thêm mới
- **Thanh công cụ cố định (`FixedFunctionBar`)** cải thiện trải nghiệm thao tác trên màn hình điện thoại.
- **Quét tài liệu qua Cloudflare Workers AI** (`omr-worker/`) với giới hạn tần suất theo IP và màn hình duyệt bản nháp.
- **Workflow GitHub Actions** tự động build tệp `.ipa` unsigned kiểm thử trên iOS.

---

## [0.1.0] - 2026-12-13

### Khởi tạo
- Ứng dụng soạn thảo sheet nhạc nền tảng React Native / Expo / TypeScript.
- Viết lời tiếng Việt dưới khuông nhạc, dịch giọng `±½` cung, gợi ý hợp âm cơ bản và lưu thư viện cục bộ.
