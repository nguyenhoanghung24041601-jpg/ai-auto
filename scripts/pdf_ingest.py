import argparse
import json
import pathlib
import re
import sys
import unicodedata
import pymupdf


OCR_PROMPT_TEMPLATE = """Hãy chuyển TOÀN BỘ nội dung trong file PDF đính kèm sang định dạng Markdown (`.md`) nguyên văn 100% để lưu làm tư liệu học thuật.

Ràng buộc bắt buộc:
1. KHÔNG tóm tắt, KHÔNG viết lại bằng văn phong của bạn, KHÔNG lược bỏ ví dụ, chú thích chân trang (footnote) hay tài liệu tham khảo.
2. Giữ nguyên chính tả và dấu tiếng Việt gốc (đặc biệt tên riêng, địa danh, niên đại, thuật ngữ Hán-Việt).
3. Chèn đánh dấu số trang theo format `<!-- Trang X -->` ở đầu mỗi trang (theo số trang in trên sách nếu thấy, hoặc thứ tự trang PDF gốc) để tiện trích dẫn khóa luận.
4. Bảng biểu chuyển thành Markdown Table chuẩn; sơ đồ/hình ảnh mô tả ngắn nội dung chữ bên trong bằng `[Hình/Sơ đồ: ...]`.
5. Nếu có dòng nào bị mờ/nhòe không chắc chắn, ghi `[MỜ: chữ đoán được]` thay vì tự bịa.
6. Xuất toàn bộ kết quả vào MỘT khối code Markdown (hoặc Canvas) để copy nguyên vẹn thành file `.md`.
"""


def slugify(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    norm = unicodedata.normalize("NFKD", text)
    ascii_str = norm.encode("ascii", "ignore").decode("ascii").lower()
    cleaned = re.sub(r"[^a-z0-9]+", "-", ascii_str).strip("-")
    return cleaned or "untitled"


def classify_pdf(doc: pymupdf.Document, min_avg_chars: int = 80) -> tuple[str, float]:
    total = len(doc)
    if total == 0:
        return "EMPTY", 0.0
    sample_count = min(10, total)
    step = max(1, total // sample_count)
    indices = list(range(0, total, step))[:sample_count]
    chars = sum(len(doc[i].get_text("text").strip()) for i in indices)
    avg = chars / len(indices)
    return ("TEXT_PDF" if avg >= min_avg_chars else "SCAN_PDF"), avg


def ensure_catalog_header(catalog_path: pathlib.Path) -> None:
    if not catalog_path.exists():
        catalog_path.parent.mkdir(parents=True, exist_ok=True)
        catalog_path.write_text(
            "# Mục Lục Giáo Trình & Tài Liệu Học Tập (`textbooks/`)\n\n"
            "> Hệ thống ưu tiên tra cứu kiến thức trong các file `.md` trạng thái `READY` tại đây trước khi tìm nguồn bên ngoài.\n\n"
            "| Môn học | Tên tài liệu | Loại PDF | File Markdown | Số trang | Trạng thái |\n"
            "| :--- | :--- | :---: | :--- | :---: | :---: |\n",
            encoding="utf-8",
        )


def upsert_catalog_entry(
    catalog_path: pathlib.Path,
    subject: str,
    title: str,
    pdf_kind: str,
    rel_md_path: str,
    total_pages: int,
    status: str,
) -> None:
    ensure_catalog_header(catalog_path)
    lines = catalog_path.read_text(encoding="utf-8").splitlines()
    new_row = f"| {subject} | {title} | {pdf_kind} | `{rel_md_path}` | {total_pages} | `{status}` |"
    replaced = False
    for idx, line in enumerate(lines):
        if f"`{rel_md_path}`" in line:
            lines[idx] = new_row
            replaced = True
            break
    if not replaced:
        lines.append(new_row)
    catalog_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def append_chunk_md(manifest_path: pathlib.Path, chunk_index: int, md_file: pathlib.Path) -> None:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    target_md = pathlib.Path(manifest["target_md"])
    chunk_text = md_file.read_text(encoding="utf-8").strip()
    if chunk_text:
        existing = target_md.read_text(encoding="utf-8") if target_md.exists() else ""
        sep = "\n\n---\n\n" if existing.strip() else ""
        target_md.write_text(existing + sep + chunk_text + "\n", encoding="utf-8")

    for ch in manifest["chunks"]:
        if ch["index"] == chunk_index:
            ch["status"] = "DONE"
    done_all = all(ch["status"] == "DONE" for ch in manifest["chunks"])
    manifest["status"] = "READY" if done_all else "PARTIAL_OCR"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    catalog_path = pathlib.Path(manifest["catalog_path"])
    upsert_catalog_entry(
        catalog_path=catalog_path,
        subject=manifest["subject"],
        title=manifest["title"],
        pdf_kind="SCAN_PDF",
        rel_md_path=manifest["rel_md_path"],
        total_pages=manifest["total_pages"],
        status=manifest["status"],
    )
    print(f"MERGED chunk {chunk_index} -> {target_md} (status={manifest['status']})")


def ingest_pdf(
    pdf_path: pathlib.Path,
    subject: str,
    title: str | None,
    out_dir: pathlib.Path,
    chunk_size: int,
    min_avg_chars: int,
) -> dict:
    if not pdf_path.exists():
        raise FileNotFoundError(f"PDF not found: {pdf_path}")

    doc = pymupdf.open(pdf_path)
    total_pages = len(doc)
    kind, avg_chars = classify_pdf(doc, min_avg_chars=min_avg_chars)

    subject_slug = slugify(subject)
    book_title = title or pdf_path.stem
    book_slug = slugify(book_title)

    subject_dir = out_dir / subject_slug
    subject_dir.mkdir(parents=True, exist_ok=True)
    target_md = subject_dir / f"{book_slug}.md"
    rel_md_path = f"{subject_slug}/{book_slug}.md"
    catalog_path = out_dir / "CATALOG.md"

    if kind == "TEXT_PDF":
        pages = []
        for idx, page in enumerate(doc, 1):
            text = page.get_text("text").strip()
            pages.append(f"<!-- Trang {idx} -->\n{text}")
        header = f"# {book_title}\n\n- **Môn học:** {subject}\n- **Nguồn gốc:** `{pdf_path.name}` (PDF dạng chữ — trích xuất cục bộ 0 token)\n- **Tổng số trang:** {total_pages}\n\n---\n\n"
        target_md.write_text(header + "\n\n---\n\n".join(pages) + "\n", encoding="utf-8")
        upsert_catalog_entry(catalog_path, subject, book_title, "TEXT_PDF", rel_md_path, total_pages, "READY")
        result = {
            "kind": "TEXT_PDF",
            "avg_chars_per_page": round(avg_chars, 1),
            "total_pages": total_pages,
            "target_md": str(target_md),
            "catalog_path": str(catalog_path),
            "status": "READY",
        }
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return result

    chunks_dir = subject_dir / "_chunks" / book_slug
    chunks_dir.mkdir(parents=True, exist_ok=True)
    header = f"# {book_title}\n\n- **Môn học:** {subject}\n- **Nguồn gốc:** `{pdf_path.name}` (PDF scan — OCR via Gemini Web)\n- **Tổng số trang:** {total_pages}\n\n---\n\n"
    if not target_md.exists():
        target_md.write_text(header, encoding="utf-8")

    chunks = []
    for start in range(0, total_pages, chunk_size):
        end = min(start + chunk_size, total_pages)
        idx = start // chunk_size + 1
        chunk_pdf = chunks_dir / f"{book_slug}_part{idx:02d}_p{start+1}-{end}.pdf"
        part_doc = pymupdf.open()
        part_doc.insert_pdf(doc, from_page=start, to_page=end - 1)
        part_doc.save(chunk_pdf)
        part_doc.close()
        chunks.append(
            {
                "index": idx,
                "pages": f"{start+1}-{end}",
                "pdf_path": str(chunk_pdf.resolve()),
                "status": "PENDING",
            }
        )

    prompt_path = chunks_dir / "ocr_prompt.txt"
    prompt_path.write_text(OCR_PROMPT_TEMPLATE, encoding="utf-8")

    manifest = {
        "kind": "SCAN_PDF",
        "avg_chars_per_page": round(avg_chars, 1),
        "subject": subject,
        "title": book_title,
        "source_pdf": str(pdf_path.resolve()),
        "total_pages": total_pages,
        "chunk_size": chunk_size,
        "target_md": str(target_md.resolve()),
        "rel_md_path": rel_md_path,
        "catalog_path": str(catalog_path.resolve()),
        "prompt_path": str(prompt_path.resolve()),
        "status": "PENDING_OCR",
        "chunks": chunks,
    }
    manifest_path = chunks_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    upsert_catalog_entry(catalog_path, subject, book_title, "SCAN_PDF", rel_md_path, total_pages, "PENDING_OCR")
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Auto-classify PDF (text vs scan) and prepare Markdown for study.")
    sub = parser.add_subparsers(dest="cmd")

    p_ingest = sub.add_parser("ingest", help="Classify and ingest a PDF file")
    p_ingest.add_argument("pdf_path", help="Path to the PDF file")
    p_ingest.add_argument("--subject", default="chung", help="Course/subject name (e.g. 'Lịch sử Việt Nam')")
    p_ingest.add_argument("--title", default=None, help="Display title of the book/document")
    p_ingest.add_argument("--out-dir", default="textbooks", help="Output textbooks directory")
    p_ingest.add_argument("--chunk-size", type=int, default=20, help="Pages per chunk for scanned PDFs")
    p_ingest.add_argument("--min-avg-chars", type=int, default=80, help="Threshold for text vs scan PDF")

    p_merge = sub.add_parser("merge-chunk", help="Append OCR Markdown from a chunk into target book .md")
    p_merge.add_argument("manifest_path", help="Path to manifest.json")
    p_merge.add_argument("--chunk", type=int, required=True, help="1-based chunk index")
    p_merge.add_argument("--md-file", required=True, help="Path to temporary OCR markdown file")

    if len(sys.argv) > 1 and sys.argv[1] not in {"ingest", "merge-chunk", "-h", "--help"}:
        sys.argv.insert(1, "ingest")

    args = parser.parse_args()
    if args.cmd == "ingest":
        ingest_pdf(
            pdf_path=pathlib.Path(args.pdf_path),
            subject=args.subject,
            title=args.title,
            out_dir=pathlib.Path(args.out_dir),
            chunk_size=args.chunk_size,
            min_avg_chars=args.min_avg_chars,
        )
        return 0
    if args.cmd == "merge-chunk":
        append_chunk_md(pathlib.Path(args.manifest_path), args.chunk, pathlib.Path(args.md_file))
        return 0
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
