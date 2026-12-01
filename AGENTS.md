# AGENTS.md — Quy Chuẩn Tự Động Nạp Cho Nhánh `vnh-sgu`

Mọi AI Agent làm việc trong repository/nhánh này **BẮT BUỘC** tự động thực hiện các bước sau ngay từ đầu mỗi cuộc hội thoại (kể cả khi người dùng không dán lại `INIT_PROMPT.md`):

1. **Đọc & tuân thủ toàn bộ [`RULES.md`](RULES.md) (Điều 1 → Điều 9):**
   - Áp dụng hệ quy chiếu **Ngành Việt Nam học (Mã ngành: 7310630 / DVI) — Khoa Văn hóa và Du lịch, Trường Đại học Sài Gòn (SGU)**.
   - Thực thi nghiêm ngặt quy trình suy luận kiểm chứng 4 bước (**Chain-of-Verification**: Phân rã đề bài → Đối chiếu nguồn/giáo trình & tra cứu xác minh → Tự phản biện → Gắn nhãn độ tin cậy `[Theo giáo trình môn học]` / `[Đã kiểm chứng]` / `[Nguồn bổ sung bên ngoài]` / `[Suy luận học thuật]` / `[Cần đối chiếu giáo trình SGU]`).
   - Tuân thủ tuyệt đối điều luật **Zero-Hallucination** (không bịa số trang, trích dẫn nguyên văn, niên đại, mã học phần, hay link PDF).

2. **Thứ bậc tri thức `Textbook-First` & Tự động nạp PDF (0 token AI):**
   - **Trước khi giải bài tập, lập đề cương hay viết tiểu luận/khóa luận cho một môn học:**
     1. Đọc file mục lục nhẹ [`textbooks/CATALOG.md`](textbooks/CATALOG.md) (tuyệt đối KHÔNG nạp nguyên cuốn `.md` dày hoặc PDF thô vào context).
     2. **Tầng 1 (`[Theo giáo trình môn học]`):** Nếu có sách trạng thái `READY` của môn đó, dùng `rg -n` (hoặc Python) tìm đúng chương/đoạn liên quan, trích rõ số trang từ mốc `<!-- Trang X -->` và giải theo đúng định nghĩa, số liệu, quan điểm trong giáo trình.
     3. **Tầng 2 (`[Nguồn bổ sung bên ngoài]`):** Chỉ tra cứu ngoài bằng `firecrawl` (kéo Markdown sạch từ cổng ĐH Sài Gòn, văn bản luật, Cục Du lịch, VJOL, UNESCO...), `literature-search-openalex` hoặc tìm kiếm web khi giáo trình thiếu hoặc không đủ dữ kiện; ghi rõ phần nào giáo trình thiếu.
   - **Khi người dùng cung cấp file PDF mới (từ local hoặc tải từ kho sách Google Drive `Kim Ngan` — ID: `1XjbyVo-x2Sp3bAZ9TZIZ3l2N32OoUFSM`):**
     - Luôn chạy cục bộ `python3 scripts/pdf_ingest.py ingest <file.pdf> --subject "<Tên môn>" --title "<Tên sách>"` (0 token AI):
       - Nếu `TEXT_PDF` (≥ 80 ký tự/trang): script tự xuất toàn bộ trang kèm `<!-- Trang X -->` vào `textbooks/<mon>/<sach>.md` và cập nhật `textbooks/CATALOG.md` (`READY`). Không dùng AI convert lại.
       - Nếu `SCAN_PDF` (< 80 ký tự/trang): script tự cắt thành các khúc **20 trang/file** vào `textbooks/<mon>/_chunks/<sach>/` kèm `manifest.json` và `ocr_prompt.txt` (`PENDING_OCR`). Dùng Gemini Web OCR từng khúc (0 quota Antigravity), sau đó chạy `python3 scripts/pdf_ingest.py merge-chunk <manifest.json> --chunk <N> --md-file <chunk.md>` để ghép vào `textbooks/<mon>/<sach>.md` cho đến khi `READY`.

3. **Đọc & áp dụng Skill [`vnh-sgu-academic`](skills/vnh-sgu-academic/SKILL.md):**
   - Bản sao chuẩn workspace nằm tại [`.agents/skills/vnh-sgu-academic/SKILL.md`](.agents/skills/vnh-sgu-academic/SKILL.md) và [`skills/vnh-sgu-academic/SKILL.md`](skills/vnh-sgu-academic/SKILL.md).
   - Khi người dùng yêu cầu:
     - **Giải bài tập / Tiểu luận:** Tra cứu `textbooks/CATALOG.md` trước (Textbook-First), trình bày chuẩn cấu trúc SGU, gắn nhãn độ tin cậy.
     - **Đề cương ôn thi cuối kỳ:** Xuất đủ 4 lớp (Ma trận Bloom, Bảng đối chiếu, Ngân hàng câu hỏi + đáp án, Đề thi thử) vào `exam-prep/`.
     - **Thuyết trình (PPTX / HTML):** Dàn ý + Speaker Notes + code `python-pptx` hoặc HTML5 vào `presentations/`.
     - **Tra cứu sách / PDF:** Nhận diện từ ảnh/tên/NXB/tác giả → kiểm tra `textbooks/CATALOG.md`, kho sách Drive `Kim Ngan` (`1XjbyVo-x2Sp3bAZ9TZIZ3l2N32OoUFSM`) & Trung tâm Học liệu SGU (`sguedu.io.vn`) → chỉ trả link đã kiểm chứng.

4. **Môi trường kỹ thuật:**
   - Nếu cần tạo `.pptx`, xử lý `.pdf` (`scripts/pdf_ingest.py`) hoặc cào web bằng `firecrawl` mà công cụ chưa có sẵn trên VM mới, chạy `./setup.sh` trước khi thực thi.
