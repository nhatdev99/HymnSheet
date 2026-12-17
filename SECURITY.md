# Chính sách Bảo mật (Security Policy)

## 1. Phiên bản được hỗ trợ bảo mật

| Phiên bản | Trạng thái hỗ trợ |
|---|---|
| `1.1.x` | Được hỗ trợ đầy đủ |
| `1.0.x` | Chỉ vá lỗi nghiêm trọng (khuyến nghị nâng lên `1.1.x`) |
| `< 1.0.0` | Ngừng hỗ trợ |

---

## 2. Báo cáo Lỗ hổng Bảo mật

Nếu bạn phát hiện bất kỳ lỗ hổng bảo mật nào trong ứng dụng HymnSheet hoặc dịch vụ quét bản nhạc `omr-worker/`, vui lòng **không công khai trực tiếp** trên GitHub Issues công cộng trước khi lỗ hổng được khắc phục.

Hãy liên hệ riêng với đội ngũ kỹ thuật qua:
- **Email bảo mật**: `[Điền Email bảo mật, ví dụ: security@tenmien.com]`
- **Hoặc** sử dụng tính năng **GitHub Security Advisories** (*Security → Report a vulnerability*) trên kho mã nguồn dự án.

Vui lòng đính kèm:
1. Mô tả chi tiết vấn đề và ảnh hưởng tiềm ẩn.
2. Các bước tái hiện (phiên bản ứng dụng, hệ điều hành iOS/Android/Web).
3. Đề xuất hướng khắc phục (nếu có).

Chúng tôi cam kết xác nhận tiếp nhận trong vòng **48 giờ làm việc** và thông báo tiến độ khắc phục minh bạch.

---

## 3. Kiểm soát An ninh Hiện có

- **Dữ liệu cục bộ không máy chủ**: Toàn bộ thư viện bản nhạc nằm trên thiết bị người dùng, loại bỏ nguy cơ rò rỉ cơ sở dữ liệu tập trung.
- **Worker phi trạng thái (`omr-worker/`)**:
  - Kiểm tra định dạng MIME (`image/jpeg`, `image/png`, `image/webp`) và giới hạn kích thước tối đa (`6 MB`).
  - Giới hạn tần suất theo IP (`20 lượt/giờ`) chống lạm dụng tài nguyên AI.
  - Hỗ trợ bảo vệ bằng `API_TOKEN` (Bearer token qua Cloudflare Secret) khi triển khai nội bộ hoặc kiểm soát truy cập chặt.
  - Không lưu trữ ảnh bản nhạc trên đĩa hay cơ sở dữ liệu.
- **Không lưu bí mật trong mã nguồn**: Không bao giờ commit khóa ký số Apple (`.p12`, `.mobileprovision`), Android Keystore (`.jks`, `.keystore`), Cloudflare API Token hay `API_TOKEN` vào Git. Mọi khóa bí mật phải quản lý qua GitHub Actions Secrets hoặc Cloudflare Wrangler Secrets.
- **Xác thực toàn vẹn bản phát hành**: Mọi tệp `.ipa` phát hành qua GitHub Actions đều đi kèm mã băm **SHA-256** để người dùng kiểm tra tính toàn vẹn trước khi cài đặt.
