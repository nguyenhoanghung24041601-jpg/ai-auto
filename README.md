# Hệ Thống Tự Động Đa Worktree (Zero-API-Key)

Kiến trúc tách biệt 2 worktree trên Antigravity — **không dùng extension, không tốn Gemini API key**:

## 1. Cấu trúc Worktree

| Worktree / Cửa sổ | Thư mục | Nhánh | Vai trò | Skills chính |
|---|---|---|---|---|
| **Worktree 1: Architect** | `worktrees/architect` | `architect` | Phân tích yêu cầu, quét Skills + MCP + Plugins, tìm & cài skill từ `skills.sh`, tối ưu số lượng skill (2–4 skill), phân vai kiểu Swarm, tạo **Prompt chuyên gia** và chọn Route (`GEMINI_WEB` / `ANTIGRAVITY_LOCAL` / `HYBRID_SWARM`). | `skill-architect`, `find-skills`, `expert-prompt-writer` |
| **Worktree 2: Executor** | `worktrees/executor` | `executor` | Nhận Prompt từ Worktree 1 để thực thi:<br>- Nếu `GEMINI_WEB`: dùng `browser` subagent mở `gemini.google.com/app` (đã đăng nhập sẵn), gửi prompt và lấy đáp án (**0đ API key**).<br>- Nếu `ANTIGRAVITY_LOCAL`: code, sửa file, chạy test và dùng MCP tools trực tiếp trên Antigravity. | `gemini-web-runner`, các skill/MCP được chỉ định |

## 2. Cách vận hành nhanh

1. **Mở Cửa sổ 1** tại `worktrees/architect`: nhập yêu cầu công việc của bạn.
2. Copy **Prompt chuyên gia** (kèm nhãn `ROUTE`) do Cửa sổ 1 tạo ra.
3. **Mở Cửa sổ 2** tại `worktrees/executor`: dán prompt vào để tự động chạy trên **Gemini Web** hoặc **Antigravity Local** và thu kết quả.

> Toàn bộ 4 skill (`skill-architect`, `find-skills`, `expert-prompt-writer`, `gemini-web-runner`) đã được cài ở cấp global (`~/.gemini/config/skills/`), nên cả 2 worktree đều tự động nhận diện.
