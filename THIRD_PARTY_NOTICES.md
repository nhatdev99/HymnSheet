# Thông báo Giấy phép Mã nguồn mở & Bên thứ ba (Third-Party Notices)

Ứng dụng **HymnSheet** sử dụng các thư viện, phông chữ ký âm, bộ mẫu nhạc cụ và thành phần mã nguồn mở dưới đây. Chúng tôi trân trọng ghi nhận đóng góp của các tác giả và tuân thủ đầy đủ điều kiện cấp phép của từng thành phần.

---

## 1. Phông chữ Ký âm & Giao diện (Font Software)

| Thành phần | Tác giả / Nguồn | Giấy phép | Vị trí trong dự án |
|---|---|---|---|
| **Bravura** (SMuFL) | Copyright © Steinberg Media Technologies GmbH | SIL Open Font License 1.1 | `assets/Bravura.otf`, `assets/Bravura-LICENSE.txt` |
| **Petaluma** (SMuFL) | Copyright © Steinberg Media Technologies GmbH | SIL Open Font License 1.1 | `assets/Petaluma.otf` |
| **Leland** (SMuFL) | MuseScore / Tantacrul & cộng đồng MuseScore | SIL Open Font License 1.1 | `assets/Leland.otf` |
| **Be Vietnam Pro** | BetterGUI / Google Fonts (`@expo-google-fonts/be-vietnam-pro`) | SIL Open Font License 1.1 | Đóng gói qua npm |
| **Lora** | Cyreal / Google Fonts (`@expo-google-fonts/lora`) | SIL Open Font License 1.1 | Đóng gói qua npm |
| **Ionicons** | Ionic / `@expo/vector-icons` | MIT License | `assets/Ionicons.ttf` |

> **Lưu ý tuân thủ SIL OFL 1.1**: Các phông chữ theo giấy phép SIL OFL 1.1 được phép nhúng và phân phối cùng phần mềm miễn phí hoặc thương mại, với điều kiện giữ nguyên thông báo bản quyền, không bán riêng lẻ bản thân tệp phông chữ và không sử dụng Tên Phông Chữ Bảo Lưu (Reserved Font Name) cho phiên bản phông bị chỉnh sửa. Toàn văn giấy phép nằm tại `assets/Bravura-LICENSE.txt`.

---

## 2. Bộ Mẫu Âm thanh Nhạc cụ (SoundFont)

| Thành phần | Tác giả / Nguồn | Giấy phép | Vị trí trong dự án |
|---|---|---|---|
| **FluidR3 General MIDI SoundFont (Subset)** | Copyright © 2000–2008 Frank Wen | MIT License | `modules/hymnsheet-audio/ios/Resources/hymnsheet-instruments.sf2` & `FLUIDR3_LICENSE.txt` |

- Tệp `hymnsheet-instruments.sf2` được rút gọn bằng `scripts/extract-hymn-sf2.py` gồm 3 nhạc cụ: **Yamaha Grand Piano (0:0)**, **Church Organ (0:19)** và **Nylon String Guitar (0:24)**.
- Tệp `FLUIDR3_LICENSE.txt` được đóng gói trực tiếp vào resource bundle của ứng dụng iOS (`HymnSheetAudioResources.bundle`).

---

## 3. Thành phần Nhận diện Bản nhạc & Trí tuệ Nhân tạo

| Thành phần | Tác giả / Nguồn | Giấy phép / Điều khoản | Cách sử dụng |
|---|---|---|---|
| **Microsoft ONNX Runtime (iOS `1.24.3`)** | Microsoft Corporation (`Microsoft.ML.OnnxRuntime`) | MIT License | Tải từ NuGet khi build iOS (`scripts/fetch-ios-ort.sh`) cho nhận diện trên máy |
| **HOMR ONNX Checkpoints** | `liebharc/homr` (GitHub Releases) | Mã nguồn mở (xem lưu ý pháp lý bên dưới) | Người dùng chủ động tải về thiết bị (không đóng gói sẵn trong file `.ipa`) |
| **Cloudflare Workers AI & Gemma** | Cloudflare, Inc. / Google (`@cf/google/gemma-4-26b-a4b-it`) | Cloudflare Developer Platform Terms & Gemma Terms of Use | Chạy từ xa trên `omr-worker/` khi người dùng chọn quét qua mạng |

> **Khuyến nghị kiểm tra pháp lý trước khi phát hành thương mại diện rộng**:
> 1. **HOMR Checkpoints (`liebharc/homr`)**: Dự án `homr` phát hành mã nguồn theo giấy phép mã nguồn mở (MIT/GPL tùy nhánh — cần xác nhận lại giấy phép cụ thể của trọng số `onnx_checkpoints` tại kho `github.com/liebharc/homr` trước khi phát hành thương mại). Hiện ứng dụng **không đóng gói sẵn** mô hình vào file cài đặt mà chỉ để người dùng tải tùy chọn; nếu phát hành thương mại App Store, khuyến nghị tự lưu trữ trọng số đã xác minh giấy phép trên CDN của đơn vị phát hành để tránh phụ thuộc liên kết bên thứ ba.
> 2. **Gemma Terms of Use**: Nếu vận hành dịch vụ quét qua mạng dùng mô hình `@cf/google/gemma-4-26b-a4b-it`, cần đảm bảo tuân thủ [Gemma Prohibited Use Policy](https://ai.google.dev/gemma/prohibited_use_policy) và cung cấp thông báo nguồn phù hợp.

---

## 4. Thư viện Phần mềm Chính (JavaScript / React Native / Expo)

| Gói phần mềm | Phiên bản | Giấy phép |
|---|---|---|
| `react` / `react-dom` | `19.3.0` | MIT |
| `react-native` | `0.88.2` | MIT |
| `react-native-web` | `^0.21.4` | MIT |
| `expo` & các gói `expo-*` (`expo-font`, `expo-file-system`, `expo-image-picker`, `expo-document-picker`, `expo-print`, `expo-sharing`, `expo-keep-awake`) | `~58.x` | MIT |
| `@react-native-async-storage/async-storage` | `2.2.0` | MIT |
| `react-native-safe-area-context` | `~5.11.1` | MIT |
| `react-native-svg` | `15.16.0` | MIT |
| `typescript` | `~6.0.3` | Apache-2.0 |

---

## 5. Bản sao Giấy phép MIT chuẩn (Áp dụng cho các thư viện MIT)

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
