# Chính sách Quyền riêng tư — HymnSheet

- **Ngày có hiệu lực**: `[Điền ngày phát hành chính thức, ví dụ: 01/01/2027]`
- **Phiên bản áp dụng**: HymnSheet `1.1.0` trở lên (iOS, Android và Web)
- **Đơn vị / Cá nhân phát hành**: `[Điền Tên Đơn vị hoặc Cá nhân phát hành]`
- **Email liên hệ về quyền riêng tư**: `[Điền Email hỗ trợ, ví dụ: privacy@tenmien.com]`

> **Lưu ý trước khi xuất bản**: Vui lòng thay thế toàn bộ các mục đặt trong dấu ngoặc vuông `[...]` bằng thông tin chính thức của đơn vị phát hành và đăng tải trang này lên một đường dẫn công khai (HTTPS) để khai báo trên Apple App Store và Google Play.

---

## 1. Cam kết cốt lõi

HymnSheet được thiết kế theo nguyên tắc **ưu tiên quyền riêng tư và lưu trữ ngay trên thiết bị của bạn**:

- **Không yêu cầu đăng ký tài khoản** và không thu thập họ tên, email, số điện thoại hay vị trí của bạn.
- **Không quảng cáo, không công cụ theo dõi hành vi**, không bán hay chia sẻ dữ liệu người dùng cho bên thứ ba.
- **Toàn bộ bản nhạc, lời hát, danh sách biểu diễn và cài đặt** được lưu trực tiếp trong bộ nhớ trên máy của bạn.

---

## 2. Dữ liệu nào được lưu trên thiết bị của bạn?

Khi sử dụng HymnSheet, các dữ liệu sau chỉ được lưu cục bộ trên điện thoại hoặc trình duyệt của bạn:

1. **Thư viện bản nhạc**: Tiêu đề, tác giả, nốt nhạc, hợp âm, lời bài hát và các ký hiệu âm nhạc bạn tự soạn hoặc nhập từ tệp `.json` / `.xml`.
2. **Danh sách bài hát biểu diễn (Setlist)** và tùy chọn trình diễn (nền tối/sáng, tốc độ tự cuộn, mức kẹp Capo).
3. **Tùy chọn hiển thị & nghe thử**: Phông chữ ký âm, cỡ khuông nhạc, số ô nhịp trên mỗi dòng, nhạc cụ mặc định và nhịp độ.
4. **Gói nhận diện trên máy (tùy chọn)**: Nếu bạn chủ động tải gói nhận diện không cần mạng (~87 MB), tệp gói này được lưu trong thư mục riêng của ứng dụng và bạn có thể xóa bất kỳ lúc nào trong phần cài đặt của ứng dụng.

Bạn có toàn quyền **xuất sao lưu** (`.json`, `.xml`, `.pdf`) hoặc **xóa hoàn toàn** mọi dữ liệu này bằng cách xóa bản nhạc trong ứng dụng hoặc gỡ cài đặt ứng dụng.

---

## 3. Khi nào dữ liệu được gửi qua mạng?

HymnSheet chỉ sử dụng kết nối mạng trong **02 trường hợp hoàn toàn do bạn chủ động kích hoạt**:

### 3.1. Chế độ "Quét bản nhạc qua mạng" (tùy chọn)
- **Dữ liệu gửi đi**: Chỉ duy nhất hình ảnh trang bản nhạc bạn chụp hoặc chọn (định dạng `.jpg`, `.png`, `.webp`, tối đa 6 MB) và tên tệp (nếu có), được mã hóa truyền tải qua kết nối an toàn **HTTPS**.
- **Mục đích xử lý**: Hệ thống phân tích hình ảnh để chuyển đổi thành bản nhạc nháp (nốt nhạc, hợp âm, lời hát) và gửi kết quả trả ngay về thiết bị của bạn.
- **Không lưu trữ lâu dài**: Hình ảnh của bạn chỉ được xử lý tạm thời trong bộ nhớ để tạo kết quả và **không được lưu vào cơ sở dữ liệu hay kho lưu trữ** của nhà phát hành sau khi phản hồi hoàn tất.
- **Chống lạm dụng hệ thống**: Địa chỉ IP kết nối có thể được hệ thống hạ tầng (Cloudflare) sử dụng tạm thời trong bộ nhớ để giới hạn tần suất quét hợp lý (mặc định 20 lượt/giờ) nhằm bảo vệ dịch vụ cho tất cả người dùng.
- **Lựa chọn hoàn toàn không gửi ảnh ra ngoài**: Bạn luôn có thể chuyển sang chế độ **Quét trên máy (không cần mạng)** — mọi thao tác phân tích hình ảnh và PDF sẽ chạy 100% trên điện thoại của bạn.

### 3.2. Tải "Gói nhận diện trên máy" (tùy chọn)
- Khi bạn bấm tải gói nhận diện không cần mạng, ứng dụng sẽ tải 02 tệp gói dữ liệu công khai từ máy chủ lưu trữ tệp phát hành (GitHub Releases) về bộ nhớ cục bộ của thiết bị. Quá trình này không gửi bất kỳ dữ liệu cá nhân hay bản nhạc nào của bạn lên mạng.

---

## 4. Quyền truy cập thiết bị mà ứng dụng yêu cầu

HymnSheet chỉ xin quyền hệ thống đúng lúc bạn dùng tính năng tương ứng:

| Quyền thiết bị | Mục đích sử dụng | Bắt buộc? |
|---|---|---|
| **Máy ảnh (Camera)** | Chụp ảnh trang bản nhạc giấy để quét và tạo bản nhạc trong ứng dụng. | Không — chỉ dùng khi bạn chọn chụp ảnh. |
| **Thư viện ảnh (Photo Library)** | Chọn ảnh bản nhạc có sẵn trên máy để quét. | Không — chỉ dùng khi bạn chọn ảnh từ thư viện. |
| **Tệp & Chia sẻ (Files / Share Sheet)** | Nhập tệp `.json`, `.xml`, `.pdf` hoặc xuất/in bản nhạc ra `.pdf`, `.xml`, `.json`. | Không — chỉ dùng khi bạn chủ động nhập/xuất tệp. |
| **Âm thanh (Audio Playback)** | Phát giai điệu, đệm hợp âm và tiếng gõ nhịp ngay trên loa thiết bị. | Có — khi bạn bấm nghe thử. |

Bạn có thể thu hồi quyền Máy ảnh hoặc Thư viện ảnh bất kỳ lúc nào trong phần **Cài đặt** của iOS / Android mà vẫn sử dụng bình thường toàn bộ tính năng soạn nhạc, nghe thử và biểu diễn.

---

## 5. Quyền riêng tư của trẻ em

HymnSheet phù hợp cho mọi lứa tuổi (xếp hạng `4+` / `Everyone`) và không cố ý thu thập bất kỳ dữ liệu cá nhân định danh nào từ trẻ em dưới 13 tuổi (hoặc độ tuổi quy định tại quốc gia của bạn).

---

## 6. Quyền của người dùng đối với dữ liệu

Theo Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân (Việt Nam), GDPR (Châu Âu) và CCPA (Hoa Kỳ), bạn có quyền:

- **Truy cập và xuất dữ liệu**: Xuất toàn bộ bản nhạc của bạn ra tệp `.json`, `.xml` hoặc `.pdf` bất kỳ lúc nào.
- **Chỉnh sửa và xóa dữ liệu**: Chỉnh sửa trực tiếp trên máy hoặc xóa vĩnh viễn bằng cách xóa bản nhạc / xóa gói nhận diện trên máy / gỡ ứng dụng.
- **Từ chối xử lý qua mạng**: Luôn có quyền chọn chế độ quét trên máy hoặc soạn thảo thủ công mà không cần kết nối mạng.
- **Liên hệ thắc mắc hoặc khiếu nại**: Gửi email về `[Điền Email hỗ trợ]`; chúng tôi sẽ phản hồi trong vòng 07 ngày làm việc.

---

## 7. Thay đổi Chính sách Quyền riêng tư

Khi có cập nhật mới về tính năng hoặc quy định pháp luật, chúng tôi sẽ cập nhật ngày hiệu lực ở đầu tài liệu này và công bố phiên bản mới tại trang chính sách của ứng dụng.

---

## 8. Bảng khai báo cho Apple App Store & Google Play (Tóm tắt tham chiếu)

### Apple App Privacy ("Nutrition Label")
- **Data Used to Track You**: Không có (`None`).
- **Data Linked to You**: Không có (`None`).
- **Data Not Linked to You**:
  - *User Content → Photos or Videos* (chỉ xử lý tạm thời trên máy chủ khi người dùng chọn quét bản nhạc qua mạng; không lưu trữ, không gắn danh tính).
  - *Diagnostics / Network IP (Ephemeral)*: Chỉ dùng tạm trong bộ nhớ cho giới hạn tần suất chống lạm dụng.
- **Privacy Manifest (`PrivacyInfo.xcprivacy`)**:
  - `NSPrivacyTracking`: `false`
  - `NSPrivacyAccessedAPITypes`: `NSPrivacyAccessedAPICategoryUserDefaults` (lý do `CA92.1` — lưu cấu hình cục bộ qua AsyncStorage) và `NSPrivacyAccessedAPICategoryFileTimestamp` (lý do `C617.1` — quản lý tệp xuất/nhập và gói nhận diện cục bộ).

### Google Play Data Safety
- **Thu thập dữ liệu cá nhân**: Không thu thập và không chia sẻ dữ liệu với bên thứ ba cho mục đích quảng cáo/phân tích.
- **Xử lý tạm thời (Processed Ephemerally)**: Ảnh trang bản nhạc người dùng chủ động gửi khi dùng chế độ quét qua mạng được truyền qua HTTPS và không lưu trữ sau khi trả kết quả.
- **Mã hóa khi truyền tải**: Có (HTTPS/TLS).

---

## 9. English Summary (For App Store & Google Play Reviewers)

**HymnSheet** is an offline-first sheet music editor, accompaniment player, and musician performance viewer.

- **No accounts, no ads, no analytics, no tracking.**
- All musical scores, lyrics, setlists, and display preferences are stored strictly locally on the user's device.
- **Camera & Photo Library** permissions are requested only when the user chooses to scan sheet music.
- **On-device scanning** runs 100% locally after the user optionally downloads the open-source recognition pack.
- **Online scanning (optional)** transmits only the user-selected sheet image over HTTPS to our stateless processing endpoint to return a draft score; images are **not stored or retained** after processing.
- **Contact**: `[Insert Privacy Support Email]`
