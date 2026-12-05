# Kiến trúc LX Music iOS (Giai đoạn 1/4)

## 1. Khảo sát thực tế `LxDatas` trên PC

Nguồn khảo sát (chỉ đọc): `C:\Users\ADMIN\AppData\Roaming\lx-music-desktop\LxDatas`

| Tệp / Bảng | Nội dung thực tế ghi nhận | Tác động thiết kế iOS |
|---|---|---|
| `config_v2.json` | v2.1.0, `common.apiSource = "user_api_061_1796099845363"`, `player.playQuality = "flac24bit"`, `player.togglePlayMethod = "listLoop"`, `player.autoSkipOnError = true`, `player.playbackRate = 1`, kèm nhiều cấu hình `desktopLyric.*` / `playDetail.*Lrc*` | Giữ cài đặt phát nhạc & chất lượng; loại bỏ hoàn toàn cấu hình lyrics ở v1 |
| `data.json` | `lastStartInfo = "2.12.7"`, `searchHistoryList` (15 mục), `searchSetting`, `songListSetting`, `leaderboardSetting`, `playInfo` | Import lịch sử tìm kiếm & trạng thái nguồn mặc định |
| `user_api.json` | `{ userApis: [{ id, name, description, version, author, homepage, allowShowUpdateAlert, script }] }`. Trường `script` thực tế lưu dạng **`gz_` + Base64(zlib deflate UTF-8)** (`gz_eJzl...`) | Cần giải nén `gz_` thuần JS (`pako`) trước khi nạp vào sandbox |
| Script nguồn nhạc thực tế (`星海音乐源 v3.2.22`) | Destructure `const { EVENT_NAMES, request, on, send, env } = globalThis.lx;`, dùng `globalThis.lx.utils.buffer.from/bufToString`, `request(url, opts, cb)`, `on(EVENT_NAMES.request, ...)`, `send(EVENT_NAMES.inited, { status, sources })` (khai báo `wy`, `tx`, `kg`, `kw`, `mg`, `qs`; chất lượng `128k..master`) | Sandbox iOS phải cung cấp đầy đủ `globalThis.lx`, `window.lx`, `lx.utils.buffer`, `lx.utils.crypto`, `request()` qua `fetch` |
| `lx.data.db` (SQLite v2) | `my_list` (1 playlist tuỳ chỉnh `default__1793339778574` "Sad"), `my_list_music_info` (80 bài: `default` 48, `default__1793339778574` 32; nguồn `kg` 36, `kw` 35, `tx` 4, `local` 3, `wy` 2), `my_list_music_info_order` (80 dòng), `lyric` (402 dòng), `music_url` (152 dòng — nhiều link `http://`) | Bật `NSAllowsArbitraryLoads: true` cho URL `http://`; bỏ qua bảng `lyric`; giữ bài `local` nhưng gắn cờ `isLocalUnsupportedOnIos` |

## 2. Stack iOS & Lý do lựa chọn

- **Framework:** **Expo SDK 58 (CNG `expo prebuild --platform ios`) + React Native `0.88` + Expo Router + TypeScript `5.9` (`strict: true`)**
  - Chạy trên iOS không cần jailbreak, build `.ipa` tự động trên GitHub Actions `macos-latest` (`CODE_SIGNING_ALLOWED=NO` -> đóng gói `Payload/*.app` thành `.ipa` cho AltStore/SideStore/Sideloadly).
  - Giao diện quản lý file, playlist, tìm kiếm phát triển nhanh, chia sẻ 100% logic TypeScript với test suite Vitest chạy < 3s trên Windows.
- **Audio Engine:** **`expo-audio` (`AVPlayer` native, MIT)** qua port `AudioEnginePort`
  - Hỗ trợ `AVAudioSession.Category.playback`, `UIBackgroundModes: ["audio"]`, phát lossless `FLAC 24-bit` / `MP3` / `AAC` / `M4A`.
  - Tránh được `react-native-track-player` v4.1.2 (vỡ tương thích React Native New Architecture) và v5 (đổi sang giấy phép thương mại). Nếu cần thêm nút `nextTrack`/`previousTrack` nâng cao trên `MPRemoteCommandCenter` ở Giai đoạn 2, chỉ cần bổ sung một local Expo Swift module mỏng triển khai `AudioEnginePort`.
- **JS Sandbox cho Custom Source `.js`:**
  - Chạy trên Hermes engine của iOS thông qua hàm bọc cô lập (`new Function`) tiêm `globalThis.lx`, `window.lx`, `lx.EVENT_NAMES`, `lx.request` (dùng `fetch` + `AbortController`), `lx.utils.buffer` (`Uint8Array` thuần JS, không dùng Node `Buffer`), `lx.utils.crypto` (`crypto-js` + `expo-crypto`), `lx.utils.zlib` (`pako`).
  - **Không dùng** bất kỳ module Node-only nào (`fs`, `path`, `vm`, `http`, `https`, `crypto`, `zlib`, `buffer`, `sqlite3`) trong `src/` và `app/`.
- **Lưu trữ & Di trú:** `expo-sqlite` + `expo-file-system` + `expo-document-picker` + `expo-sharing` + `zustand`.

## 3. Phân lớp thư mục

```text
src/
  core/
    custom-source/   # Giải nén gz_, parser metadata, sandbox lx.*, validator URL
    queue/           # Máy trạng thái hàng đợi phát (5 chế độ, shuffle cycle, chống NaN/loop)
    importer/        # Parser LxDatas PC (DB + user_api + config + data), backup JSON & export iOS
    audio/           # Port interface AudioEnginePort cho expo-audio + Lock Screen
app/                 # Expo Router shell (Giai đoạn 1 tối giản, không chứa Lyrics UI)
tests/
  truth/             # Bộ luật bất biến đóng băng (*.truth.test.ts)
.github/workflows/   # CI gate + build unsigned .ipa trên macos-latest
```
