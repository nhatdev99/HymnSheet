# HymnSheet

HymnSheet là trình soạn bản nhạc trên iOS và Android, dùng React Native, Expo và TypeScript. Có thể thử trình soạn trên web.

## Chạy dự án

Cần Node.js 24 và npm.

```sh
npm ci
npm run web
```

Dùng `npm run android` hoặc `npm run ios` để mở bằng môi trường Expo tương thích. Trình mô phỏng iOS yêu cầu macOS.

## Soạn bản nhạc đầu tiên

1. Chọn **Tạo bản nhạc**, đặt tên và chọn nhịp 3/4 hoặc 4/4.
2. Chọn trường độ rồi chạm khuông nhạc hoặc nút cao độ. Dùng **Dấu lặng** để thêm khoảng nghỉ.
3. Chạm một ký hiệu để sửa cao độ, trường độ hoặc xóa. Chọn **+ Ô nhịp** để tiếp tục.
4. Quay về **Thư viện** để mở lại bản nhạc đã lưu. Dữ liệu nằm trong bộ nhớ ứng dụng hoặc trình duyệt đã dùng để tạo bản nhạc.

Phiên bản đầu có một bè khóa Sol, cao độ Đô4 đến La5, và nốt từ tròn đến móc đơn. Mỗi ô nhịp giới hạn tổng trường độ theo số chỉ nhịp.

## Các mốc tiếp theo

- Xuất MusicXML để chỉnh sửa trong phần mềm ký âm và PDF để in.
- Chụp ảnh bản nhạc in, nhận dạng ký hiệu rồi nhập kết quả vào trình soạn để người dùng kiểm tra và sửa.

`npm run typecheck` kiểm tra kiểu TypeScript. Phông Bravura được phân phối theo giấy phép kèm trong `assets/Bravura-LICENSE.txt`.
