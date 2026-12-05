# LX Music iOS

Phiên bản **LX Music** dành cho **iPhone (`.ipa` tự ký / sideload)**, giữ nguyên bộ tính năng cốt lõi của LX Music PC ở v1 **ngoại trừ Lyrics (`Lyrics = OUT_OF_SCOPE_V1`)**.

## Kiến trúc & Stack

- **Runtime & UI:** Expo SDK 58 (CNG `prebuild`) + React Native `0.88` + Expo Router + TypeScript `5.9` (`strict`).
- **Audio & Lock Screen:** `expo-audio` (`AVPlayer`, `AVAudioSession.Category.playback`, `UIBackgroundModes: ["audio"]`) qua port `AudioEnginePort`.
- **Storage & Import/Export:** `expo-sqlite` + `expo-file-system` + `pako` (giải nén `gz_` script từ `user_api.json`) + `crypto-js` + `zustand`.
- **CI Sideload `.ipa`:** GitHub Actions (`macos-latest`) chạy gate `.referee.json` trước khi đóng gói `LXMusic-iOS-unsigned.ipa` (dùng cho AltStore / SideStore / Sideloadly).

## Kiểm định Trọng tài (Referee 3 Lớp)

```bash
npm run referee
```

Xem chi tiết:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/FEATURE_MATRIX_V1.md](docs/FEATURE_MATRIX_V1.md)
- [docs/REFEREE_SPEC.md](docs/REFEREE_SPEC.md)
