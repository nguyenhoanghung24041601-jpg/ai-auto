# Hướng dẫn Cài đặt LX Music iOS (`.ipa` tự ký) & Chuyển dữ liệu từ PC

> **Phạm vi v1:** Đầy đủ tính năng nghe nhạc, khám phá, tìm kiếm, playlist, yêu thích, tải offline, phát nền Lock Screen và nguồn nhạc Custom `.js`. **Không bao gồm hiển thị lời nhạc (`Lyrics = OUT_OF_SCOPE_V1`).**

---

## 1. Tải file `.ipa` từ GitHub Actions

1. Mở repo trên GitHub → chọn tab **Actions** → workflow **Build LX Music iOS IPA** (`.github/workflows/build-ipa.yml`).
2. Chọn lần chạy thành công gần nhất (hoặc bấm **Run workflow** để build thủ công).
3. Kéo xuống mục **Artifacts** → tải về **`LXMusic-iOS-unsigned.ipa`** và giải nén nếu trình duyệt bọc thêm lớp `.zip`.

---

## 2. Ký & Cài lên iPhone (Không cần Jailbreak)

Chọn **1 trong 3 công cụ** phổ biến sau:

### Cách A — SideStore / AltStore (Khuyên dùng, tự gia hạn qua Wi-Fi)
1. Cài **AltServer** hoặc **SideStore** lên iPhone theo hướng dẫn chính thức (chỉ cần cắm cáp PC lần đầu).
2. Chép `LXMusic-iOS-unsigned.ipa` vào ứng dụng **Files (Tệp)** trên iPhone.
3. Mở **SideStore / AltStore** → tab **My Apps** → bấm **`+`** → chọn `LXMusic-iOS-unsigned.ipa` và đăng nhập Apple ID miễn phí để ký cài đặt (hiệu lực 7 ngày, tự refresh qua Wi-Fi).

### Cách B — Sideloadly (Cài nhanh từ Windows/macOS)
1. Mở **Sideloadly**, cắm iPhone vào PC và chọn **Trust This Computer**.
2. Kéo thả `LXMusic-iOS-unsigned.ipa` vào Sideloadly, nhập Apple ID → bấm **Start**.
3. Sau khi cài xong, trên iPhone vào **Cài đặt → Cài đặt chung → Quản lý VPN & Thiết bị** → chọn tài khoản Apple ID vừa ký → bấm **Tin cậy (Trust)**.

### Cách C — ESign / TrollStore (Nếu dùng chứng chỉ doanh nghiệp hoặc iOS hỗ trợ TrollStore)
- Mở `LXMusic-iOS-unsigned.ipa` bằng **TrollStore** (cài vĩnh viễn không hết hạn) hoặc **ESign** (ký bằng chứng chỉ `.p12` + `.mobileprovision`).

---

## 3. Chuyển dữ liệu `LxDatas` & Nguồn nhạc `.js` từ PC sang iPhone

### Bước 1: Xuất dữ liệu từ LX Music PC
- **Cách nhanh nhất (Khuyên dùng):** Trên LX Music PC vào **Cài đặt → Sao lưu & Khôi phục (Backup & Restore)** → bấm **Xuất tất cả dữ liệu (Export All Data)** để lưu file `.lxmc` (hoặc file danh sách phát `.lxmc`/`.json`).
- **Nguồn nhạc Custom `.js`:** Chuẩn bị file `.js` nguồn nhạc bạn đang dùng trên PC (hoặc lấy trực tiếp link URL tải script `.js`). Nếu bạn xuất *All Data* từ PC, file `.lxmc` thường đã gói sẵn cấu hình `userApis` (`gz_...`).

### Bước 2: Chép file sang iPhone
- Gửi file `.lxmc` / `.json` và file nguồn nhạc `.js` sang iPhone qua **AirDrop**, **iCloud Drive**, **Telegram/Zalo (Save to Files)** hoặc chép qua **Finder / iTunes File Sharing** (app đã bật `UIFileSharingEnabled: true`).

### Bước 3: Import vào LX Music iOS
1. Mở **LX Music iOS** → chuyển sang tab **Cài đặt**.
2. Tại mục **Chuyển dữ liệu PC → iPhone**, bấm **Import .lxmc / JSON** → chọn file vừa chép từ PC.
   - Toàn bộ danh sách mặc định, bài **Yêu thích**, các **Playlist tự tạo**, lịch sử tìm kiếm và nguồn nhạc đi kèm sẽ được khôi phục nguyên vẹn (dữ liệu lyrics được tự động bỏ qua an toàn).
3. Nếu chưa có nguồn nhạc trong `.lxmc`, tại mục **Nguồn nhạc Custom (.js)** bấm **+ Thêm file nguồn nhạc (.js)** hoặc dán **URL file `.js`** rồi bấm **Tải** → đảm bảo nguồn hiển thị trạng thái **Sẵn sàng** và có dấu sao `★` mặc định.
4. Chọn chất lượng mặc định (`320K` / `FLAC` / `FLAC24BIT`) và thưởng thức (hỗ trợ phát nền khi khóa màn hình và điều khiển từ Control Center).
