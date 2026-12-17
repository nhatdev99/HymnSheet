# Hướng dẫn Phát hành & Hồ sơ Xuất bản Ứng dụng (Release Package) — HymnSheet

Tài liệu này tập hợp đầy đủ danh mục kiểm tra trước khi phát hành, hồ sơ đăng tải lên **Apple App Store / TestFlight**, **Google Play**, phát hành kiểm thử `.ipa` unsigned và quy trình vận hành sau phát hành cho **HymnSheet `v1.1.0`**.

---

## 1. Danh mục Kiểm tra Trước khi Phát hành (Pre-Release Checklist)

### 1.1. Chất lượng Mã nguồn & Kiểm thử
- [ ] `npm run typecheck` đạt `0` lỗi.
- [ ] `npm test` đạt toàn bộ `53/53` bài kiểm thử lõi âm nhạc.
- [ ] Số phiên bản khớp nhau giữa `package.json`, `app.json` (`expo.version`) và tag Git (`vX.Y.Z`).
- [ ] Đã cập nhật `CHANGELOG.md` đầy đủ cho phiên bản phát hành.
- [ ] Kiểm tra ngôn ngữ giao diện tuân thủ quy tắc sạch thuật ngữ kỹ thuật (`.agents/rules/clean-ui-language.md`).

### 1.2. Kiểm thử Chức năng trên Thiết bị Thật (iPhone / iPad)
- [ ] **Soạn nhạc & Ký âm**: Chấm nốt, đổi dấu hóa, nối trường độ (Tie), luyến (Slur), chùm ba, lời tiếng Việt có dấu (1–4 lời), thu phóng khuông nhạc không vỡ bố cục.
- [ ] **Hợp âm & Dịch giọng**: Gợi ý hợp âm Cơ bản / Nâng cao, dịch tone `±½` cung giữ đúng hợp âm đảo bass (`G/B`, `D7/F#`).
- [ ] **Nghe thử & Chạy nốt**: Nghe rõ đồng thời **Giai điệu + Đệm hợp âm** trên cả 3 tiếng đàn **Piano / Organ / Guitar** ngay cả khi gạt cần im lặng (Silent Mode); kiểm tra **Tắt giai điệu (chỉ đệm)**, **Đếm vào**, **Chạy nốt ngang 60fps** và **Lặp đoạn A–B**.
- [ ] **Chế độ Nhạc công**: Nền tối sân khấu (Stage Dark), tự cuộn mượt, giữ sáng màn hình, chuyển bài trong Setlist, hiển thị kẹp Capo Guitar.
- [ ] **Quét bản nhạc**: Kiểm tra cả 2 chế độ **Trên máy (không cần mạng)** (sau khi tải gói) và **Qua mạng**, kiểm tra xin quyền Camera & Thư viện ảnh.
- [ ] **Xuất / Nhập tệp**: Xuất `.pdf` (in A4 sắc nét), xuất/nhập `.xml` và `.json`.

### 1.3. Pháp lý, Quyền riêng tư & Yêu cầu Apple / Google
- [ ] Điền đầy đủ thông tin đơn vị phát hành và email liên hệ thật vào `docs/PRIVACY_POLICY.md`, `docs/TERMS_OF_SERVICE.md` và `SECURITY.md`.
- [ ] Đăng tải công khai (HTTPS) các trang:
  - **Privacy Policy URL**: `https://<tenmien>/privacy`
  - **Terms of Service URL**: `https://<tenmien>/terms`
  - **Support URL**: `https://<tenmien>/support` (hoặc trang GitHub Issues chính thức)
- [ ] Rà soát `THIRD_PARTY_NOTICES.md` — đặc biệt xác nhận giấy phép trọng số HOMR và chính sách dùng mô hình Gemma nếu phát hành thương mại diện rộng.
- [ ] **Apple Privacy Manifest (`PrivacyInfo.xcprivacy`)**: Khi chuyển sang phát hành chính thức lên App Store, thêm cấu hình `ios.privacyManifests` vào `app.json`:
  ```json
  "privacyManifests": {
    "NSPrivacyTracking": false,
    "NSPrivacyTrackingDomains": [],
    "NSPrivacyCollectedDataTypes": [],
    "NSPrivacyAccessedAPITypes": [
      {
        "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryUserDefaults",
        "NSPrivacyAccessedAPITypeReasons": ["CA92.1"]
      },
      {
        "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryFileTimestamp",
        "NSPrivacyAccessedAPITypeReasons": ["C617.1"]
      }
    ]
  }
  ```
- [ ] **Export Compliance (Apple App Store)**: Ứng dụng chỉ dùng mã hóa HTTPS/TLS tiêu chuẩn của hệ điều hành cho kết nối mạng → khai báo `ITSAppUsesNonExemptEncryption: false` trong `app.json → expo.ios.infoPlist` để miễn thủ tục khai báo xuất khẩu mã hóa.
- [ ] **Kiểm tra Bundle ID & Ký số**: Xác nhận `ios.bundleIdentifier` (`com.nhatdev99.hymnsheet` hoặc mã của tổ chức) và `android.package`, cấu hình Distribution Certificate / Provisioning Profile (iOS) và Upload Keystore (Android).

---

## 2. Hồ sơ Đăng tải App Store & Google Play (Store Listing Metadata)

> Toàn bộ nội dung mô tả dưới đây được biên soạn theo ngôn ngữ tự nhiên, dễ hiểu cho ca viên, nhạc công và người soạn nhạc.

### 2.1. Thông tin chung
- **Tên ứng dụng**: `HymnSheet`
- **Phụ đề (Subtitle — tối đa 30 ký tự)**:
  - Tiếng Việt: `Soạn & Đệm Sheet Nhạc Thánh Ca`
  - English: `Hymn Sheet Music & Chord Pad`
- **Danh mục chính (Primary Category)**: `Music` (Âm nhạc)
- **Danh mục phụ (Secondary Category)**: `Productivity` (Năng suất) hoặc `Education` (Giáo dục)
- **Xếp hạng độ tuổi (Age Rating)**: `4+` (App Store) / `Everyone` (Google Play) — không chứa nội dung nhạy cảm, không mạng xã hội, không mua hàng ẩn.
- **Từ khóa (App Store Keywords — tối đa 100 ký tự)**:
  - Tiếng Việt: `sheet nhạc,thánh ca,hợp âm,đổi tone,soạn nhạc,khuông nhạc,ca đoàn,đệm đàn,piano,guitar,organ`
  - English: `sheet music,hymn,chords,transpose,music notation,choir,piano accompaniment,guitar capo,setlist`

### 2.2. Văn bản Quảng bá (Promotional Text — tối đa 170 ký tự)
- **Tiếng Việt**:
  > Soạn sheet nhạc, gõ lời tiếng Việt, gợi ý hợp âm tự động, đổi tone 1 chạm và nghe thử với tiếng Piano, Organ, Guitar cùng chế độ chạy nốt trực quan.
- **English**:
  > Compose sheet music, add lyrics, auto-suggest chords, transpose in one tap, and rehearse with Piano, Organ & Guitar accompaniment plus live running notes.

### 2.3. Mô tả Chi tiết (Full Description — Tiếng Việt)
> **HymnSheet** là người bạn đồng hành gọn nhẹ, tiện lợi dành cho ca viên, nhạc công, ca trưởng và người soạn nhạc thánh ca. Mọi thao tác từ ghi chép giai điệu, gõ lời tiếng Việt, tìm hợp âm, đổi giọng cho đến tập hát và trình diễn sân khấu đều nằm gọn ngay trên điện thoại.
>
> **SOẠN THẢO SHEET NHẠC NHANH & ĐẸP MẮT**
> - Chấm nốt trực quan theo từng ô nhịp hoặc phóng to 1 ô nhịp để chỉnh sửa tỉ mỉ.
> - Đầy đủ ký hiệu âm nhạc: 24 giọng Trưởng/Thứ, dấu hóa, dấu nối, dấu luyến, chùm ba, lặp lại, nhịp lấy đà, sắc thái cường độ và nhãn đoạn (Điệp khúc, Phiên khúc…).
> - Chọn 3 kiểu chữ nốt nhạc cổ điển và viết từ 1 đến 4 lời tiếng Việt có dấu ngay dưới khuông nhạc.
>
> **GỢI Ý HỢP ÂM & ĐỔI TONE 1 CHẠM**
> - Tự động gợi ý hợp âm khớp giai điệu với 2 phong cách **Cơ bản** (dễ đệm) và **Nâng cao** (hợp âm màu và bass đảo như `G/B`, `D7/F#`).
> - Tăng/giảm tone nửa cung hoặc chọn giọng bất kỳ: toàn bộ nốt nhạc, hóa biểu và hợp âm tự động chuyển đổi chính xác.
>
> **NGHE THỬ & CHẠY NỐT CÙNG ĐỆM ĐÀN**
> - Nghe thử ngay trên máy với 3 tiếng đàn tự nhiên: **Piano**, **Organ nhà thờ** và **Guitar dây nylon** — không cần kết nối mạng.
> - Chế độ **Chạy nốt ngang** theo nhịp, nổi sáng đồng bộ Nốt nhạc + Hợp âm + Lời hát.
> - Có thể tắt tiếng giai điệu để chỉ nghe đệm đàn tập hát, bật đếm vào 1 ô nhịp, gõ nhịp hoặc lặp lại đoạn khó.
>
> **QUÉT BẢN NHẠC GIẤY & XUẤT TỆP IN ẤN**
> - Chụp ảnh bản nhạc giấy hoặc chọn tệp `.pdf` để chuyển nhanh thành bản nhạc chỉnh sửa được (hỗ trợ cả chế độ quét qua mạng và tải gói nhận diện dùng ngay trên máy không cần mạng).
> - Xuất bản nhạc ra tệp `.pdf` khổ A4 sắc nét để in cho ca đoàn, hoặc sao lưu/trao đổi qua tệp `.xml` và `.json`.
>
> **CHẾ ĐỘ NHẠC CÔNG TRÊN SÂN KHẤU**
> - Giao diện nền tối dịu mắt, tự động giữ sáng màn hình, hiển thị vừa màn hình như bản in, tự cuộn mượt theo nhịp độ.
> - Quản lý danh sách bài hát biểu diễn (Setlist) và quy đổi hợp âm theo ngăn kẹp Capo Guitar.
>
> **RIÊNG TƯ & HOẠT ĐỘNG KHÔNG CẦN MẠNG**
> - Không cần tạo tài khoản, không quảng cáo, không theo dõi. Toàn bộ bản nhạc được lưu an toàn ngay trên thiết bị của bạn.

### 2.4. Bộ Ảnh Chụp Màn hình Khuyến nghị (Screenshots Shot List)
Chuẩn bị tối thiểu 5–6 ảnh cho iPhone 6.9" (1320×2868) và iPad 13" (2064×2752):
1. **Màn hình Soạn thảo chính**: Khuông nhạc đẹp với lời Việt, hợp âm phía trên và thanh công cụ đáy gọn gàng.
2. **Nghe thử & Chạy nốt ngang**: Hiển thị dải chạy nốt, hợp âm hiện tại → tiếp theo và thanh chọn Piano/Organ/Guitar.
3. **Gợi ý hợp âm & Đổi tone**: Bảng gợi ý hợp âm thông minh và thanh tăng/giảm giọng `±½` cung.
4. **Chế độ Nhạc công (Stage Dark)**: Toàn màn hình nền tối sắc nét kèm Setlist và Capo Guitar.
5. **Quét bản nhạc**: Màn hình quét ảnh/PDF với tùy chọn Trên máy / Qua mạng.
6. **Xuất PDF A4**: Xem trước bản nhạc A4 sắc nét sẵn sàng in ấn.

### 2.5. Ghi chú gửi Đội ngũ Duyệt Ứng dụng (App Review Notes)
> **Sign-in Required**: No. HymnSheet does not require user accounts or login; all core features work immediately upon launch with a preloaded sample hymn.
>
> **How to Test Core Features**:
> 1. Launch the app to view the preloaded hymn score with notes, Vietnamese lyrics, and chord symbols.
> 2. Tap the **Play** button in the top bar to test real-instrument melody + chord accompaniment playback (Piano / Organ / Guitar) and switch to the horizontal **Running Notes** view.
> 3. Tap the **Transpose** or **Chords** tab in the bottom bar to test instant key transposition and automatic chord suggestions.
> 4. Tap **Performance Mode** (music stand icon) to test Stage Dark mode, auto-scroll, Guitar Capo, and Setlists.
> 5. Tap **Scan** to test sheet music import from Photo Library / Camera (the reviewer may test either the online scan mode or download the optional on-device recognition pack).
>
> **Permissions Justification**:
> - *Camera & Photo Library*: Used exclusively when the user taps "Scan" to photograph or select sheet music pages for digitization.
> - *Audio*: Used for offline instrument playback (Piano, Organ, Guitar) and metronome count-in.

---

## 3. Quy trình Phát hành Phiên bản (Release Workflow)

### 3.1. Quy ước Phiên bản (Semantic Versioning)
- `MAJOR.MINOR.PATCH` (ví dụ `1.1.0`):
  - `MAJOR`: Thay đổi lớn về cấu trúc dữ liệu hoặc mốc phát hành sản phẩm.
  - `MINOR`: Thêm tính năng mới tương thích ngược.
  - `PATCH`: Sửa lỗi, tối ưu hiệu năng hoặc cập nhật bảo mật.
- Pre-release kiểm thử: `v<version>-pre.<số>` (ví dụ `v1.1.0-pre.1`).

### 3.2. Phát hành Bản Kiểm thử iOS Unsigned (GitHub Actions)
1. Cập nhật `version` trong `package.json`, `app.json` và ghi chú trong `CHANGELOG.md`.
2. Chạy `npm run typecheck && npm test` đảm bảo 100% pass, commit & push lên `main`.
3. Vào GitHub → **Actions** → **Build iOS Unsigned Pre-release (Mac M1)** → **Run workflow** (nhập `tag`, `release_notes`).
4. Khi hoàn tất, kiểm tra mã băm `SHA-256` và tải tệp `.ipa` tại GitHub Releases để cài thử qua SideStore / AltStore / Sideloadly / TrollStore.

### 3.3. Phát hành Chính thức lên App Store / TestFlight (Signed)
1. Chạy `expo prebuild --platform ios --clean --non-interactive --no-install`, chạy `bash scripts/fetch-ios-ort.sh`, sau đó `cd ios && pod install`.
2. Mở `ios/HymnSheet.xcworkspace` trên Xcode:
   - Chọn **Signing & Capabilities** → gán Team, Distribution Certificate & Provisioning Profile.
   - Tăng `CFBundleVersion` (Build Number) cao hơn bản đã nộp trước đó.
   - Chọn **Product → Archive** → **Distribute App → App Store Connect**.
3. Phân phối nội bộ qua **TestFlight** tối thiểu 24–48 giờ trước khi nhấn **Submit for Review**.

### 3.4. Kế hoạch Khôi phục (Rollback) & Xử lý Sự cố
- **Lỗi nghiêm trọng trong ứng dụng di động**: Tạm dừng phân phối theo giai đoạn (Phased Release) trên App Store Connect / Google Play, mở nhanh nhánh `hotfix/vX.Y.(Z+1)` từ tag ổn định gần nhất, vá lỗi, kiểm thử đầy đủ và phát hành bản vá khẩn cấp.
- **Lỗi hoặc quá tải dịch vụ quét qua mạng (`omr-worker/`)**: Kiểm tra log bằng `wrangler tail`, khôi phục phiên bản trước bằng `wrangler rollback` (hoặc điều chỉnh `RATE_LIMIT_MAX_PER_HOUR`). Trong thời gian xử lý, mọi tính năng lõi và quét trên máy của người dùng không bị gián đoạn.
