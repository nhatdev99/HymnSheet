---
trigger: always_on
description: Giữ ngôn ngữ giao diện người dùng trong sạch, không dùng thuật ngữ kỹ thuật chuyên ngành và không hiển thị phần cài đặt máy chủ/worker.
---

# Quy tắc Ngôn ngữ Giao diện & Cấu hình Người dùng

Khi thiết kế hoặc chỉnh sửa giao diện người dùng (UI copy, nút bấm, tiêu đề, thông báo lỗi, hướng dẫn, cài đặt):

1. **Không sử dụng thuật ngữ kỹ thuật chuyên ngành** trên giao diện hiển thị cho người dùng cuối (trừ phần mở rộng tên tệp quen thuộc như `.json`, `.xml`, `.pdf`, `.jpg`, `.png` và ký hiệu âm nhạc quốc tế như `C4`, `G Major`, `Am7`, `D7/F#`).
   - Tránh hoàn toàn các từ như: *Cloudflare, Workers AI, Worker, API Token, ONNX, OMR, model, checkpoint, endpoint, rate-limit, MusicXML, Score v2, PDFKit, Vision, AirPrint, Offline/Online* kiểu kỹ thuật — thay bằng tiếng Việt tự nhiên, gần gũi (ví dụ: *"tệp nhạc (.xml)"*, *"trên máy (không cần mạng)"*, *"qua mạng"*, *"gói nhận diện trên máy"*, *"lượt quét tạm hết, thử lại sau"*).
2. **Không hiển thị phần cài đặt máy chủ / Worker** trên giao diện ứng dụng (không hiện ô nhập URL Worker, API Token hay biến môi trường).
3. **Không tự ý chỉnh sửa `omr-worker/`** trừ khi người dùng yêu cầu trực tiếp.
4. **Ngôn ngữ tự nhiên, ngắn gọn, dễ hiểu** đối với người dùng phổ thông (ca viên, nhạc công, người soạn nhạc).
