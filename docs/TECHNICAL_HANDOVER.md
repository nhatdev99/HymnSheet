# Tài liệu Chuyển giao Kỹ thuật — HymnSheet

- **Tên sản phẩm**: HymnSheet
- **Phiên bản hiện tại**: `1.1.0` (`app.json` / `package.json`)
- **Nền tảng mục tiêu**: iOS (`>= 15.1`), Android, Web (React Native / Expo SDK 58 + TypeScript)
- **Mã định danh gói (Bundle ID / Package)**: `com.nhatdev99.hymnsheet`
- **Kho mã nguồn**: `nhatdev99/HymnSheet` (nhánh chính: `main`)
- **Ngày cập nhật**: 17/12/2026

---

## 1. Tổng quan Kiến trúc Hệ thống

HymnSheet áp dụng kiến trúc **Offline-First (Ưu tiên hoạt động trên máy)**: toàn bộ việc soạn nhạc, lưu thư viện, gợi ý hợp âm, đổi tone, trình diễn, xuất PDF/MusicXML/JSON và phát âm thanh nhạc cụ thật đều chạy trực tiếp trên thiết bị, không yêu cầu tài khoản đăng nhập hay cơ sở dữ liệu đám mây.

Thành phần mạng duy nhất là **dịch vụ nhận diện bản nhạc tùy chọn** (`omr-worker/`) chạy phi trạng thái (stateless) trên Cloudflare Workers AI, và thao tác **tải gói mô hình nhận diện tại chỗ** 1 lần từ GitHub Releases khi người dùng chủ động yêu cầu.

```mermaid
flowchart TB
  subgraph Client["Ứng dụng HymnSheet (Expo / React Native / Web)"]
    UI["Giao diện Soạn thảo & Trình diễn<br/>App.tsx · PerformanceScreen · ScanScreen · RunningNotesView"]
    Engine["Lõi Âm nhạc Thuần TypeScript<br/>src/music/ (theory, transpose, chords, layout, playback, export/import)"]
    Storage["Lưu trữ Cục bộ<br/>AsyncStorage (4 keys) + FileSystem (offline OMR pack)"]
    AudioMod["Native Module: modules/hymnsheet-audio<br/>AVAudioEngine + AVAudioUnitSampler + FluidR3 SF2 (iOS)<br/>Web Audio Synth Fallback (Web)"]
    OmrMod["Native Module: modules/hymnsheet-omr<br/>PDFKit + Apple Vision OCR + ONNX Runtime C API (iOS)"]
  end

  subgraph Cloud["Hạ tầng Mạng Tùy chọn"]
    Worker["Cloudflare Worker (omr-worker/)<br/>Stateless · IP Rate Limit (20/giờ) · Zero Data Retention"]
    WorkersAI["Cloudflare Workers AI<br/>@cf/google/gemma-4-26b-a4b-it"]
    ModelCDN["GitHub Releases (liebharc/homr)<br/>2 tệp ONNX ZIP (~86.8 MB) tải 1 lần"]
  end

  UI --> Engine
  UI --> Storage
  UI --> AudioMod
  UI --> OmrMod
  OmrMod -. "Tải gói offline (tùy chọn)" .-> ModelCDN
  UI -. "Quét qua mạng (tùy chọn)" .-> Worker
  Worker --> WorkersAI
```

---

## 2. Công nghệ & Phiên bản Cốt lõi

| Thành phần | Công nghệ / Phiên bản | Ghi chú |
|---|---|---|
| Framework UI | React `19.3.0`, React Native `0.88.2`, Expo `~58.1.2` | Dùng Expo CNG (`expo prebuild`) — không commit thư mục `ios/` và `android/` |
| Ngôn ngữ | TypeScript `~6.0.3`, Swift `5.9` (Xcode 26 / Swift 6.3 trên CI), Objective-C | Strict TypeScript kiểm tra qua `npm run typecheck` |
| Ký âm SVG & Font | `react-native-svg 15.16.0` + SMuFL (`Bravura`, `Leland`, `Petaluma`) | Vẽ khuông nhạc thống nhất trên SVG, tự động co giãn theo độ rộng lời Việt |
| Phông chữ UI & Icon | `Be Vietnam Pro`, `Lora`, `Ionicons` | Đóng gói sẵn qua `expo-font` |
| Phát âm thanh iOS | `AVAudioEngine` + `AVAudioUnitSampler` + `AVAudioMixerNode` + `AVAudioUnitReverb` | Tệp mẫu FluidR3 GM rút gọn (`hymnsheet-instruments.sf2`, `5.63 MB`) |
| Quét trên máy iOS | `PDFKit` + `Vision` + `Microsoft.ML.OnnxRuntime 1.24.3` | Tải tự động `onnxruntime.xcframework` lúc build qua `scripts/fetch-ios-ort.sh` |
| Quét qua mạng | Cloudflare Workers + Workers AI (`omr-worker/`) | Mô hình mặc định `@cf/google/gemma-4-26b-a4b-it` |
| Kiểm thử tự động | Node built-in test runner (`node --test`) | `53/53` test unit cho lõi âm nhạc, hòa âm, transpose, playback, import/export |

---

## 3. Cấu trúc Mã nguồn & Trách nhiệm Module

```text
HymnSheet/
├── app.json                         # Cấu hình Expo, Bundle ID, quyền iOS/Android, font nhúng
├── package.json                     # Dependencies và scripts kiểm thử/chạy
├── index.ts                         # Điểm khởi chạy Expo root
├── assets/                          # Icon, Splash, logo.svg, Ionicons.ttf, Bravura/Leland/Petaluma + license
├── scripts/
│   ├── extract-hymn-sf2.py          # Rút gọn FluidR3_GM.sf2 -> 3 nhạc cụ (Piano/Organ/Guitar, sắp phdr tăng dần)
│   ├── fetch-ios-ort.sh             # Tải onnxruntime.xcframework (1.24.3) từ NuGet khi build iOS
│   └── ts-resolve.mjs               # Loader ESM cho Node test runner chạy trực tiếp file .ts
├── modules/
│   ├── hymnsheet-audio/             # Expo Local Module phát âm thanh SoundFont & Metronome
│   │   ├── index.ts                 # JS bridge (requireOptionalNativeModule)
│   │   ├── expo-module.config.json  # Khai báo autolinking Apple/Android
│   │   └── ios/
│   │       ├── HymnSheetAudio.podspec
│   │       ├── HymnSheetAudioModule.swift
│   │       └── Resources/
│   │           ├── hymnsheet-instruments.sf2
│   │           └── FLUIDR3_LICENSE.txt
│   └── hymnsheet-omr/               # Expo Local Module quét offline iOS (PDFKit + Vision + ORT C API)
│       ├── index.ts
│       ├── expo-module.config.json
│       └── ios/
│           ├── HymnSheetOmr.podspec
│           ├── HymnSheetOmrModule.swift
│           ├── HymnSheetOrtRunner.h
│           └── HymnSheetOrtRunner.m
├── src/
│   ├── App.tsx                      # Màn hình chính soạn thảo, quản lý thư viện, modal, điều phối playback
│   ├── Staff.tsx                    # Trình vẽ khuông nhạc SVG hợp nhất (nốt, dấu hóa, luyến/nối, lời, kim chạy)
│   ├── score.ts                     # Schema bản nhạc v2, di trú v1->v2, bản nhạc mẫu & ép kiểu an toàn
│   ├── theme.ts / styles.ts         # Hệ thống màu sắc, typography, spacing
│   ├── music/                       # Lõi lý thuyết & xử lý âm nhạc (100% thuần JS/TS, dễ test)
│   │   ├── types.ts                 # Kiểu dữ liệu Score, Measure, Entry, DisplaySettings, Playback...
│   │   ├── theory.ts                # Vòng quãng 5, 24 giọng, chuyển đổi MIDI/Pitch, dấu hóa trong ô nhịp
│   │   ├── transpose.ts             # Dịch giọng ±½ cung, chuyển đổi hóa biểu, hợp âm & bass đảo, cảnh báo tầm cữ
│   │   ├── chords.ts                # Động cơ gợi ý hợp âm Viterbi (Cơ bản / Nâng cao, 1 hoặc 2 hợp âm/ô)
│   │   ├── beaming.ts               # Tự động nối đuôi móc đơn/kép và chùm ba (triplet)
│   │   ├── layout.ts                # Bố cục đàn hồi theo lời tiếng Việt (elastic engraving) & fit-to-screen
│   │   ├── playback.ts              # Biên dịch Timeline (tie, staccato, fermata, repeat/volta/D.C./D.S., đệm Piano/Organ/Guitar)
│   │   ├── performance.ts           # Tính toán Capo Guitar, live transpose & tốc độ tự cuộn
│   │   ├── homrDecoder.ts / homrVocab.ts # Giải mã chuỗi token mô hình HOMR sang Score v2
│   │   ├── jsonExport.ts / jsonImport.ts # Xuất/nhập tệp .json chuẩn HymnSheet
│   │   ├── musicxmlExport.ts / musicxmlImport.ts # Xuất/nhập MusicXML 4.0 (.xml)
│   │   ├── pdfHtmlExport.ts         # Sinh HTML A4 vector SVG chuẩn in PDF
│   │   └── __tests__/*.test.ts      # 12 bộ kiểm thử đơn vị (53 test cases)
│   ├── services/
│   │   ├── audioEngine.ts           # Cầu nối giữa Native SoundFont (iOS) và Web Audio Synth (Web)
│   │   ├── playbackController.ts    # Bộ điều khiển phát nhạc 60fps không trôi nhịp, Count-In, Loop A-B, Seek
│   │   ├── displaySettings.ts       # Lưu/đọc tùy chọn hiển thị & phát nhạc
│   │   ├── performanceStorage.ts    # Lưu/đọc Setlist & cấu hình chế độ Nhạc công
│   │   ├── omrClient.ts             # Gọi API quét qua mạng tới Cloudflare Worker
│   │   ├── offlineOmrModels.ts      # Tải, giải nén, quản lý và chạy gói nhận diện trên máy
│   │   ├── exportService(.web).ts   # In PDF / chia sẻ tệp trên Mobile & Web
│   │   ├── pdfToImages(.web).ts     # Tách trang PDF thành ảnh để quét
│   │   └── keepAwake.ts             # Giữ sáng màn hình khi biểu diễn
│   └── components/                  # Các màn hình và thanh công cụ UI
│       ├── ScoreSheet.tsx           # Danh sách khuông nhạc, tối ưu cuộn mượt & highlight đồng bộ 3 lớp
│       ├── PerformanceScreen.tsx    # Chế độ Nhạc công (Stage Dark, Auto-scroll, Capo, Setlist, Fit-to-screen)
│       ├── RunningNotesView.tsx     # Dải chạy nốt ngang 60fps với vạch nhịp 28% & dự báo hợp âm tiếp theo
│       ├── PlaybackBar.tsx          # Thanh điều khiển phát nhạc (Tốc độ, Nhạc cụ, Giai điệu, Hợp âm, Đếm vào, Lặp)
│       ├── ScanScreen.tsx           # Màn hình riêng quét ảnh/PDF (Trên máy / Qua mạng) và duyệt kết quả
│       ├── FixedFunctionBar.tsx     # Thanh công cụ cố định dưới đáy dùng Ionicons
│       ├── NoteInspector.tsx / LyricsPanel.tsx / ChordPanel.tsx / SymbolPanel.tsx / TransposeBar.tsx
│       ├── SetlistManager.tsx / ExportModal.tsx / SettingsModal.tsx / BrandLogo.tsx / Button.tsx
├── omr-worker/                      # Backend Cloudflare Worker (độc lập, chỉ chỉnh khi có yêu cầu)
│   ├── wrangler.jsonc
│   ├── src/ (index.ts, visionPrompt.ts, normalize.ts, rateLimit.ts)
│   └── tests/
└── .github/workflows/               # Pipeline CI/CD build iOS unsigned (Mac M1 & Mac Intel)
    ├── _ios-unsigned-build.yml
    ├── ios-unsigned-prerelease-m1.yml
    └── ios-unsigned-prerelease.yml
```

---

## 4. Kiến trúc Dữ liệu & Lưu trữ Cục bộ

Ứng dụng **không sử dụng cơ sở dữ liệu máy chủ**. Toàn bộ dữ liệu người dùng nằm trong bộ nhớ cục bộ của thiết bị:

| Khóa lưu trữ / Đường dẫn | Vị trí | Nội dung |
|---|---|---|
| `hymnsheet:scores:v1` | `AsyncStorage` | Toàn bộ danh sách bản nhạc (`Score[]`, schema `version: 2`, hỗ trợ tự động di trú từ v1) |
| `hymnsheet:display:v1` | `AsyncStorage` | Tùy chọn hiển thị (font ký âm, số ô/dòng, tỷ lệ khuông, chế độ gợi ý hợp âm, cài đặt phát nhạc) |
| `hymnsheet:setlists:v1` | `AsyncStorage` | Danh sách bài hát biểu diễn (Setlists) cho chế độ Nhạc công |
| `hymnsheet:performance:v1` | `AsyncStorage` | Cấu hình chế độ biểu diễn (giao diện tối/sáng, giữ sáng màn hình, tốc độ cuộn, Capo) |
| `<Documents>/hymnsheet-offline-pack/` | `expo-file-system` | 2 tệp mô hình nhận diện ONNX (~86.8 MB) nếu người dùng chủ động tải về máy |

---

## 5. Ghi chú Kỹ thuật Quan trọng cho Đội ngũ Bảo trì

### 5.1. Hệ thống Phát âm thanh iOS (`HymnSheetAudioModule.swift`)
- **Mạch âm thanh (`AVAudioEngine`)**:
  `melodySampler (bus 0)` + `chordSampler (bus 1)` → **`instrumentMixer (AVAudioMixerNode)`** → `reverb (AVAudioUnitReverb)` → `engine.mainMixerNode`.
  > **Lưu ý sống còn**: Không bao giờ nối trực tiếp 2 `AVAudioUnitSampler` vào `AVAudioUnitReverb` (chỉ có 1 cổng vào `bus 0`), vì kết nối thứ hai sẽ ngắt kết nối thứ nhất.
- **Cân bằng lực bấm FluidR3**: Bộ mẫu FluidR3 GM có lớp tiếng `vel = 0..64` bị lọc trầm rất mạnh (`initialFilterFc = -2786 cents`) và preset Piano giảm sẵn `-14 dB`. Do đó `HymnSheetAudioModule.swift` giữ lực bấm hợp âm trong dải `66..114` (`masterGain = -1.0 dB`) và giai điệu trong `72..127` (`masterGain = +2.0 dB`).
- **Chống cắt nốt trùng**: Mỗi `startNote` tăng `noteTokenCounter` và lưu vào `melodyNoteTokens` / `chordNoteTokens`; lệnh `stopNote` trễ chỉ thực thi nếu token của nốt vẫn khớp và `generation` chưa đổi.
- **Tạo lại tệp SoundFont**: Chạy `python3 scripts/extract-hymn-sf2.py` (cần `/usr/share/sounds/sf2/FluidR3_GM.sf2`). Script đảm bảo `phdr` được sắp xếp tăng dần chuẩn SF2 2.01: `0:0` Yamaha Grand Piano, `0:19` Church Organ, `0:24` Nylon String Guitar.

### 5.2. Hệ thống Quét trên máy iOS (`HymnSheetOmrModule.swift`)
- Khi chạy `expo prebuild --platform ios`, bắt buộc phải chạy `bash scripts/fetch-ios-ort.sh` trước `pod install` để tải `onnxruntime.xcframework` vào `modules/hymnsheet-omr/ios/Frameworks/`.
- Thư mục `modules/hymnsheet-omr/ios/Frameworks/` không lưu trực tiếp trong Git (để giữ dung lượng repo nhẹ) mà được tải tự động bởi script hoặc GitHub Actions.

### 5.3. Nền tảng Android (Hạng mục chuyển giao tiếp theo)
- Hai module native `modules/hymnsheet-audio/android/` và `modules/hymnsheet-omr/android/` hiện mới có khung `build.gradle`. Trên Android hiện tại:
  - Chức năng soạn nhạc, gợi ý hợp âm, đổi tone, trình diễn, xuất PDF/XML/JSON và quét qua mạng hoạt động đầy đủ.
  - Để hỗ trợ **phát nhạc cụ SoundFont native** và **quét không cần mạng trên Android**, đội ngũ tiếp nhận cần bổ sung lớp Kotlin cho `HymnSheetAudioModule` (ví dụ dùng `Oboe` / `TinySoundFont` hoặc `FluidSynth` + tệp `hymnsheet-instruments.sf2` đã có sẵn) và `HymnSheetOmrModule` (ONNX Runtime Android + `PdfRenderer` + ML Kit/Tesseract OCR).

### 5.4. Quy tắc Ngôn ngữ Giao diện (UI Copy Governance)
Dự án có quy tắc bắt buộc tại `.agents/rules/clean-ui-language.md`:
- Không đưa thuật ngữ kỹ thuật chuyên ngành lên giao diện người dùng cuối (chỉ giữ đuôi tệp quen thuộc `.json`, `.xml`, `.pdf`, `.jpg`, `.png` và ký hiệu âm nhạc quốc tế như `C4`, `G Major`, `Am7`, `D7/F#`).
- Không hiển thị màn hình cài đặt URL Worker hay API Token cho người dùng phổ thông.

---

## 6. Hướng dẫn Cài đặt Môi trường & Kiểm thử

### 6.1. Yêu cầu hệ thống
- **Node.js**: `22.x` (khớp với CI) và `npm`
- **iOS local build**: macOS với Xcode `26.x` (Swift `6.3+`) và CocoaPods
- **Cloudflare Worker** (chỉ khi cần triển khai backend mới): `wrangler` CLI và tài khoản Cloudflare có Workers AI

### 6.2. Lệnh phát triển & kiểm thử
```bash
# 1. Cài đặt dependencies
npm ci

# 2. Kiểm tra kiểu TypeScript và toàn bộ 53 unit tests
npm run typecheck
npm test

# 3. Chạy bản Web để kiểm thử nhanh giao diện
npm run web

# 4. Kiểm tra backend OMR Worker (tùy chọn)
npm --prefix omr-worker ci
npm --prefix omr-worker run typecheck
npm --prefix omr-worker test
```

### 6.3. Build bản iOS Cục bộ (Signed / Unsigned)
```bash
# Sinh thư mục ios/ từ app.json và local modules
EXPO_PUBLIC_OMR_WORKER_URL="https://hymnsheet-omr-worker.thanhnhattnn.workers.dev" \
  npx expo prebuild --platform ios --clean --non-interactive --no-install

# Tải ONNX Runtime xcframework cho iOS
bash scripts/fetch-ios-ort.sh

# Cài CocoaPods
cd ios && pod install && cd ..

# Mở Xcode để ký số phát hành App Store hoặc build chạy trên thiết bị thật
open ios/HymnSheet.xcworkspace
```

---

## 7. Cấu hình Biến Môi trường & CI/CD

### 7.1. Biến môi trường Ứng dụng (Build-time)
| Biến | Mặc định | Mục đích |
|---|---|---|
| `EXPO_PUBLIC_OMR_WORKER_URL` | `https://hymnsheet-omr-worker.thanhnhattnn.workers.dev` | Địa chỉ dịch vụ quét bản nhạc qua mạng |

### 7.2. Biến môi trường Cloudflare Worker (`omr-worker/wrangler.jsonc`)
| Biến / Secret | Mặc định | Mục đích |
|---|---|---|
| `AI` (binding) | Workers AI | Gọi mô hình nhận diện thị giác |
| `VISION_MODEL` | `@cf/google/gemma-4-26b-a4b-it` | Mô hình nhận diện bản nhạc |
| `ALLOWED_ORIGIN` | `*` | Chính sách CORS (nên giới hạn tên miền cụ thể khi chạy production thương mại) |
| `RATE_LIMIT_MAX_PER_HOUR` | `20` | Giới hạn lượt quét theo IP mỗi giờ |
| `MAX_IMAGE_BYTES` | `6291456` (6 MB) | Giới hạn dung lượng ảnh tải lên |
| `API_TOKEN` (secret tùy chọn) | *(trống)* | Thiết lập qua `wrangler secret put API_TOKEN` nếu muốn khóa riêng endpoint |

### 7.3. Quy trình CI/CD GitHub Actions
- `.github/workflows/ios-unsigned-prerelease-m1.yml`: Chạy trên `macos-26` (Apple Silicon M1 — khuyến nghị, tốc độ build nhanh).
- `.github/workflows/ios-unsigned-prerelease.yml`: Chạy trên `macos-26-intel` (dự phòng khi hàng đợi ARM bận).
- Cả hai đều gọi workflow dùng chung `_ios-unsigned-build.yml`, thực hiện: `npm ci` → `typecheck & test` → `expo prebuild` → `fetch-ios-ort.sh` → `pod install` → `xcodebuild Release arm64` → đóng gói `.ipa` + tính `SHA-256` → phát hành lên GitHub Releases.

---

## 8. Bảng kiểm Bàn giao Tài sản & Quyền Quản trị (Handover Checklist)

Khi chuyển giao dự án cho đội ngũ vận hành hoặc chủ sở hữu mới, cần xác nhận đầy đủ các hạng mục sau:

- [ ] **Kho mã nguồn GitHub**: Chuyển quyền Admin/Owner cho `nhatdev99/HymnSheet`, xác minh nhánh `main` được bảo vệ và toàn bộ tag phát hành (`v1.0.0`, `v1.1.0`…).
- [ ] **Tài khoản Cloudflare**: Chuyển quyền quản trị Worker `hymnsheet-omr-worker`, kiểm tra hạn mức Workers AI (Neurons/ngày) và thiết lập cảnh báo chi phí nếu nâng lên gói trả phí.
- [ ] **Tài khoản Apple Developer & App Store Connect**: Đăng ký Bundle ID `com.nhatdev99.hymnsheet` (hoặc cập nhật sang Bundle ID của tổ chức nhận bàn giao trong `app.json`), tạo Distribution Certificate và Provisioning Profile.
- [ ] **Tài khoản Google Play Console** *(nếu phát hành Android)*: Đăng ký Package Name, bảo quản Upload Keystore an toàn.
- [ ] **Tên miền & Trang web pháp lý**: Xuất bản `PRIVACY_POLICY.md`, `TERMS_OF_SERVICE.md` và trang hỗ trợ (Support URL) lên tên miền chính thức trước khi nộp duyệt App Store / Google Play.
- [ ] **Hộp thư hỗ trợ & báo lỗi bảo mật**: Thiết lập email thực tế (ví dụ `support@<domain>`, `security@<domain>`) thay cho các placeholder trong tài liệu pháp lý.
