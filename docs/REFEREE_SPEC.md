# Đặc tả Trọng tài 3 Lớp (`referee-architect`)

Dự án áp dụng **Global Harness Trọng tài** (`~/.gemini/config/hooks.json` -> `referee_hook.py`) ngay từ bước khởi tạo trước khi viết bất kỳ màn hình tính năng nào.

## Lớp 1: Gate Checks (Kiểm tra tĩnh & Cú pháp)

1. **`requiredFiles`** trong `.referee.json`: bảo đảm cấu hình Expo/TypeScript/CI, tài liệu kiến trúc, 3 module lõi (`custom-source`, `queue`, `importer`) và 3 bộ test bất biến luôn tồn tại và không rỗng.
2. **`forbiddenRegex`** trong `.referee.json`:
   - Cấm tuyệt đối import module chỉ chạy trên Node (`fs`, `path`, `os`, `child_process`, `http`, `https`, `net`, `tls`, `dgram`, `vm`, `worker_threads`, `cluster`, `readline`, `electron`, `sqlite3`, `better-sqlite3`, `crypto`, `zlib`, `stream`, `buffer`) trong `src/**` và `app/**` (bảo đảm 100% tương thích Hermes iOS).
   - Cấm code giả/mock/placeholder (`TODO_MOCK`, `MOCK_MUSIC_URL`, `FAKE_AUDIO_URL`, `example.com`, `mock.local`, `fake.music`) trong `src/**` và `app/**`.
   - Cấm đưa thành phần UI Lyrics (`LyricView`, `LyricsScreen`, `DesktopLyric`, `LyricOverlay`, `showLyric`) vào `app/**` ở v1.
   - Cấm `@ts-ignore` / `@ts-nocheck` trong `src/**` và `app/**`.
3. **Commands**:
   - `npm run typecheck` (`tsc --noEmit`)
   - `npm run lint` (`eslint src app tests`)

## Lớp 2: Luật bất biến đóng băng (`tests/truth/*.truth.test.ts`)

1. **`tests/truth/customSource.truth.test.ts`**:
   - Giải mã `gz_` Base64+zlib của `user_api.json` và từ chối payload lỗi có kiểm soát.
   - Tương thích API `globalThis.lx` & `window.lx` (`EVENT_NAMES`, `request`, `on`, `send`, `utils.buffer`, `utils.crypto`, `utils.zlib`) theo đúng mẫu script thực tế (`星海音乐源`).
   - Cho phép script khai báo `'lyric'` trong `actions` nhưng loại bỏ `'lyric'` ở v1.
   - Kiểm tra URL trả về bắt buộc là `http:`/`https:` hợp lệ; từ chối chuỗi rỗng, `javascript:`, `file:`, đường dẫn tương đối; xử lý timeout `inited` và lỗi mạng sạch sẽ.
2. **`tests/truth/queueEngine.truth.test.ts`**:
   - Hàng đợi rỗng không bao giờ phát sinh `NaN` hoặc crash ở bất kỳ thao tác nào (`next`, `prev`, `jumpTo`, `removeTrack`, `moveTrack`, `handlePlaybackError`).
   - Đúng máy trạng thái cho cả 5 chế độ (`listLoop`, `list`, `singleLoop`, `random`, `none`), chu kỳ shuffle đủ bài trước khi lặp lại, `prev()` đi ngược lịch sử.
   - Khi URL lỗi liên tiếp với `autoSkipOnError: true`, chỉ nhảy tối đa `tracks.length` lần rồi dừng ở trạng thái `error` (chống lặp vô hạn).
   - `computeProgress` luôn trả về số hữu hạn và `ratio` nằm trong `[0, 1]`.
3. **`tests/truth/lxDataImporter.truth.test.ts`**:
   - Đọc chuẩn xác snapshot `LxDatas` thực tế (`my_list`, `my_list_music_info`, `my_list_music_info_order`, `user_api.json`, `config_v2.json`, `data.json`) và các bản backup `allData` / `playListPart_v2`.
   - Bảo toàn 100% bài hát và thứ tự playlist, giữ metadata đặc thù từng nền tảng (`kw`, `kg`, `tx`, `wy`, `local`).
   - Bỏ qua hoàn toàn dữ liệu lyrics (`lyric` table, trường `lyric`/`tlyric`/`rlyric`/`lxlyric`, config `*Lyric*`) không sót trong output JSON.
   - Chịu lỗi `meta` JSON hỏng hoặc script `gz_` lỗi mà không mất dữ liệu hợp lệ; hỗ trợ round-trip `exportIosPortableData` -> `importLxData`.

## Lớp 3: Đóng băng chống sửa lách luật (Anti-Tampering)

`referee_hook.py` tự động khóa `.referee.json` và mọi tệp `*.truth.test.ts`. Mọi chỉnh sửa trái phép lên các tệp này khi không có yêu cầu cập nhật Trọng tài từ người dùng sẽ bị Stop Hook chặn lại.

## Checksum SHA-256 Baseline Đóng Băng

| Tệp đóng băng | SHA-256 |
|---|---|
| `.referee.json` | `55550994E40945E53C5BE23EBB5A6944076BEF8B7985FD8C6EC9FFFF84DD8F0A` |
| `tests/truth/customSource.truth.test.ts` | `9F4B5126F9F406A69A9B608C4C2559627C4F000EFE5B9C4706A18E18F8241EE7` |
| `tests/truth/queueEngine.truth.test.ts` | `857B322FACF5559021889336CBE696344A1BB7E7ACE6135564B97152A05DD29E` |
| `tests/truth/lxDataImporter.truth.test.ts` | `FAAAE0B6BF101037324643FB342D63AD435FA39A9804569633998AF73F2A9E6D` |
