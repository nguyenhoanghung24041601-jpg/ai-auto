# 🧠 ÁP DỤNG SKILL SUY LUẬN, FIRECRAWL & ĐÁNH GIÁ MCP SCIENCE CHO NGÀNH VIỆT NAM HỌC (SGU)

Tài liệu này giúp bạn chọn đúng **Skill suy luận học thuật**, tích hợp **Firecrawl + PDF Auto-Ingest** và biết **MCP nào thực sự có ích** cho ngành **Việt Nam học (KHXH&NV — Văn hóa & Du lịch)**, tránh cài đặt thừa các công cụ không phù hợp chuyên ngành.

---

## 1. Đánh giá thẳng thắn về "MCP Science" & Bộ Skill Mở Rộng cho Việt Nam học

| Nhóm công cụ / Skill / MCP | Ví dụ phổ biến | Có tác dụng cho Việt Nam học không? | Lý do & Khi nào nên dùng |
| :--- | :--- | :---: | :--- |
| **Firecrawl CLI (`firecrawl`)** | `firecrawl scrape`, `search`, `crawl`, `map` | ✅ **Rất hữu ích — ĐÃ TÍCH HỢP** | Cào web JS & PDF online thành Markdown sạch để kiểm chứng CoV chính xác: cổng ĐH Sài Gòn (`sguedu.io.vn`, `fir.sgu.edu.vn`), văn bản luật, tạp chí khoa học Việt Nam (VJOL), Cục Du lịch Quốc gia, UNESCO. Hỗ trợ **Keyless tier** và **Free API key 1,000 credits/tháng** (không cần thẻ). |
| **PDF Auto-Ingest cục bộ (0 token AI)** | `scripts/pdf_ingest.py` (`pymupdf`) | ✅ **Cốt lõi — ĐÃ TÍCH HỢP** | Tự phân loại `TEXT_PDF` (trích xuất `.md` 0 token kèm `<!-- Trang X -->`) vs. `SCAN_PDF` (cắt 20 trang/khúc + `ocr_prompt.txt` đưa lên Gemini Web, ghép lại bằng `merge-chunk`) để tiết kiệm tối đa quota token. |
| **Công cụ & Skill tích hợp sẵn Antigravity** | `google_search`, `google:browse`, `gdrive`, `generative_ui`, `web-app-development` | ✅ **Cốt lõi — Dùng hằng ngày** | Tra cứu nhanh tiếng Việt, đọc PDF/ảnh trên Drive `Kim Ngan` (`1XjbyVo-x2Sp3bAZ9TZIZ3l2N32OoUFSM`), và dựng Slide HTML / sơ đồ tư duy tương tác. |
| **MCP Suy luận & Quản lý Tri thức** | `Sequential Thinking`, `Zotero MCP`, `Context7 / Memory` | ✅ **Rất hữu ích** | `Sequential Thinking` ép AI phân tích từng bước khi giải câu hỏi tự luận phức tạp / so sánh trường phái văn hóa; `Zotero MCP` giúp quản lý danh mục tài liệu tham khảo chuẩn cho khóa luận/tiểu luận SGU. |
| **MCP Học thuật Đa ngành (Academic Search)** | `OpenAlex`, `Crossref`, `Semantic Scholar`, `CORE` | ⚠️ **Có ích khi làm NCKH / Khóa luận** | Hữu ích khi cần bài báo quốc tế (Scopus/WoS) về *Heritage Tourism (Du lịch di sản)*, *Southeast Asian Studies*, *Cultural Anthropology*, *Vietnam Studies*, hoặc kiểm chứng DOI/trích dẫn chuẩn. |
| **MCP Science (STEM / Y-Sinh) & Skill lệch ngành** | `arXiv`, `PubMed`, `BioMCP`, `computer-use`, `chatcut`, `composio` | ❌ **Không — Bỏ qua** | Tài liệu STEM/Y-Sinh tiếng Anh không phủ KHXH&NV Việt Nam; `computer-use`/`chatcut`/`composio` đốt token hoặc không phục vụ tra cứu học thuật VNH. |

> **Kết luận thực tế:** Nhánh `vnh-sgu` sử dụng bộ lõi **4 thành phần thực chiến**: Skill `vnh-sgu-academic` + `scripts/pdf_ingest.py` (Textbook-First 0 token) + `firecrawl` (cào nguồn tiếng Việt sạch cho CoV & khóa luận) + công cụ gốc Antigravity (`google_search`, `gdrive`, `generative_ui`, `python-pptx`).

---

## 2. Bộ Kỹ Thuật Suy Luận Chuẩn Áp Dụng Vào Học Tập

Trong nhánh `vnh-sgu`, mọi tác vụ đều áp dụng 5 phương pháp chuẩn sau:

1. **Textbook-First Knowledge Hierarchy (Ưu tiên giáo trình môn học):**
   - *Nguyên lý:* Đọc mục lục nhẹ `textbooks/CATALOG.md` → tìm đúng đoạn trong file `.md` trạng thái `READY` bằng `rg -n` → trả lời theo đúng định nghĩa/quan điểm giáo trình kèm số trang (`[Theo giáo trình môn học]`). Chỉ tra nguồn ngoài (`[Nguồn bổ sung bên ngoài]`) bằng `firecrawl` / OpenAlex / web khi sách thiếu dữ kiện.
2. **Chain-of-Verification (CoV — Chuỗi suy luận kiểm chứng):**
   - *Nguyên lý:* Không xuất câu trả lời ngay ở lần nghĩ đầu tiên. Tự đặt câu hỏi kiểm chứng cho từng mốc năm, tên tác giả, văn bản luật, danh hiệu UNESCO rồi đối chiếu qua `textbooks/`, `firecrawl` hoặc `google_search` trước khi trả lời.
3. **Multi-Perspective Triangulation (Tam giác hóa nguồn tư liệu):**
   - *Nguyên lý:* Với các vấn đề KHXH&NV có tính tranh luận (phân vùng văn hóa, nguồn gốc chữ Quốc ngữ, khai phá Nam Bộ, triều Nguyễn...), luôn đối chiếu ít nhất 2 nguồn học thuật uy tín và trình bày rõ quan điểm theo từng học giả.
4. **Bloom's Taxonomy & Rubric Mapping (Ánh xạ thang tư duy Bloom vào đề thi SGU):**
   - *Nguyên lý:* Chia kiến thức đề cương cuối kỳ theo 3 cấp: *Nhận biết → Thông hiểu → Vận dụng & Phân tích*.
5. **Dual-Coding Output (Mã hóa kép Văn bản + Trực quan):**
   - *Nguyên lý:* Kết hợp văn bản học thuật chuẩn với bảng so sánh, sơ đồ niên biểu (`mermaid`), hoặc giao diện HTML tương tác (`generative_ui` / slide HTML5).

---

## 3. Bản Đồ Ánh Xạ Tác Vụ → Skill & Công Cụ Sử Dụng

| Tác vụ của bạn | Skill / Công cụ sử dụng | Đầu ra chuẩn |
| :--- | :--- | :--- |
| **Nạp giáo trình / tài liệu PDF** | `scripts/pdf_ingest.py` (`pymupdf`) + Gemini Web (nếu `SCAN_PDF`) | File Markdown có `<!-- Trang X -->` trong `textbooks/<mon>/` + cập nhật `textbooks/CATALOG.md` (`READY`) |
| **Giải bài tập / Tiểu luận / Khóa luận** | `vnh-sgu-academic` + `textbooks/CATALOG.md` (`rg -n`) + `firecrawl` + `google_search` + `gdrive` | Bài giải ưu tiên giáo trình (`[Theo giáo trình môn học]`), nguồn bổ sung kiểm chứng sạch (`[Nguồn bổ sung bên ngoài]`) |
| **Đề cương ôn thi cuối kỳ** | `vnh-sgu-academic` + `textbooks/` + `gdrive` + `generative_ui` | File Markdown 4 lớp trong `exam-prep/` (+ flashcard/timeline HTML nếu cần) |
| **Dàn ý & Code PPT / HTML** | `vnh-sgu-academic` + `python-pptx` / `web-app-development` | Dàn ý chi tiết + Script Python xuất `.pptx` hoặc file `.html` trình chiếu + Speaker Notes |
| **Tìm sách / PDF từ ảnh, NXB, tác giả** | `vnh-sgu-academic` + OCR ảnh + `gdrive` + `firecrawl` + `google_search` (`sguedu.io.vn`, OER) | Thông tin thư mục đầy đủ + Link nguồn PDF hợp pháp đã kiểm chứng |
