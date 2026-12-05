# Bảng Tính Năng v1 — LX Music iOS

> **Quy tắc phạm vi v1:** Giữ nguyên toàn bộ tính năng cốt lõi của LX Music PC **NGOẠI TRỪ tính năng hiển thị lời nhạc (`Lyrics = OUT_OF_SCOPE_V1`)**.

## 1. Danh sách tính năng IN_SCOPE v1

| STT | Tính năng | Trạng thái v1 | Mô tả tương thích bản PC | Module phụ trách |
|---|---|---|---|---|
| 1 | **Tìm kiếm** | `IN_SCOPE_V1` | Tìm bài hát, ca sĩ, album theo từng nguồn (`kw`, `kg`, `tx`, `wy`, `mg`, `qs`) & lưu `searchHistoryList` | `src/core/importer`, Phase 2 UI/API |
| 2 | **Khám phá / BXH** | `IN_SCOPE_V1` | Bảng xếp hạng (Leaderboard) & Song List theo tag/sort (`songListSetting`, `leaderboardSetting`) | Phase 2 Discovery |
| 3 | **Playlist** | `IN_SCOPE_V1` | Danh sách mặc định (`default`), playlist tuỳ chỉnh (`my_list`), giữ đúng thứ tự bài hát (`my_list_music_info_order`) | `src/core/importer`, Phase 2 SQLite |
| 4 | **Yêu thích** | `IN_SCOPE_V1` | Danh sách `love` tương đương mục Yêu thích trên PC, thêm/bỏ nhanh từ player & danh sách | `src/core/importer`, Phase 2 Store |
| 5 | **Hàng đợi phát** | `IN_SCOPE_V1` | 5 chế độ: `listLoop`, `list`, `singleLoop`, `random` (chu kỳ đủ bài + lịch sử `prev`), `none`; `insertNext`, `move`, `remove`, `autoSkipOnError` có giới hạn chống lặp vô hạn | `src/core/queue/queueEngine.ts` |
| 6 | **Nguồn nhạc Custom `.js`** | `IN_SCOPE_V1` | Nạp script thuần JS hoặc `gz_` Base64+zlib từ `user_api.json`; cung cấp `globalThis.lx` (`EVENT_NAMES`, `request`, `on`, `send`, `utils.buffer`, `utils.crypto`, `utils.zlib`) | `src/core/custom-source/` |
| 7 | **Chọn chất lượng nhạc** | `IN_SCOPE_V1` | Hỗ trợ chọn & fallback chất lượng: `128k`, `192k`, `320k`, `flac`, `flac24bit`, `hires`, `atmos`, `atmos_plus`, `master`, `spatial` | `src/core/custom-source/`, `src/core/importer/` |
| 8 | **Cache / Tải offline** | `IN_SCOPE_V1` | Lưu cache file nhạc vào sandbox iOS (`expo-file-system`), ưu tiên phát offline khi mất mạng | Phase 2 Cache Manager |
| 9 | **Import / Export PC → iPhone** | `IN_SCOPE_V1` | Import `LxDatas` (`lx.data.db` + `user_api.json` + `config_v2.json` + `data.json`), file backup `allData` / `playListPart_v2`, và export `lx-music-ios-v1` qua Files app | `src/core/importer/lxDataImporter.ts` |
| 10 | **Audio nền + Lock Screen** | `IN_SCOPE_V1` | Phát nền (`UIBackgroundModes: ["audio"]`, `AVAudioSession`), điều khiển Play/Pause/Next/Prev/Seek & hiển thị bìa/tên bài trên Lock Screen / Control Center | `src/core/audio/types.ts`, Phase 2 Native Audio |

## 2. Hạng mục ngoài phạm vi v1 (`Lyrics = OUT_OF_SCOPE_V1`)

- **Lyrics = `OUT_OF_SCOPE_V1`**:
  - Không dựng màn hình hiển thị lời nhạc, không đồng bộ karaoke/LRC, không dịch lời (`tlyric`), không phiên âm (`rlyric`), không desktop/lock-screen lyric overlay.
  - Khi Custom Source khai báo `actions: ['musicUrl', 'lyric', 'pic']`, runtime vẫn cho phép khởi tạo script bình thường để không làm gãy nguồn PC, nhưng **lọc bỏ `'lyric'`** khỏi danh sách action hoạt động ở v1.
  - Khi Import dữ liệu từ PC (`LxDatas` / `allData`), trình parser **bỏ qua hoàn toàn** bảng `lyric`, các trường `lyric`/`tlyric`/`rlyric`/`lxlyric` trên track, và toàn bộ cấu hình `*Lyric*` / `desktopLyric.*` để giảm dung lượng và giữ sạch dữ liệu iOS.
