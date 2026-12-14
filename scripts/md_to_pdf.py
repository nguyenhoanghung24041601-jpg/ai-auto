#!/usr/bin/env python3
"""Convert a Markdown study guide into a clean, print-ready A4 PDF via headless Chrome."""
import argparse
import pathlib
import subprocess
import tempfile
import markdown


HTML_TEMPLATE = """<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<base href="{base_href}">
<title>{title}</title>
<style>
  @page {{
    size: A4;
    margin: 15mm 14mm 16mm 14mm;
    @top-left {{
      content: "{header_title}";
      font-family: "DejaVu Sans", "Liberation Sans", sans-serif;
      font-size: 7.5pt;
      color: #64748b;
    }}
    @bottom-right {{
      content: "Trang " counter(page) " / " counter(pages);
      font-family: "DejaVu Sans", "Liberation Sans", sans-serif;
      font-size: 8pt;
      font-weight: 600;
      color: #334155;
    }}
    @bottom-left {{
      content: "{footer_note}";
      font-family: "DejaVu Sans", "Liberation Sans", sans-serif;
      font-size: 7.5pt;
      color: #64748b;
    }}
  }}
  @page :first {{
    @top-left {{ content: none; }}
  }}
  * {{ box-sizing: border-box; }}
  body {{
    font-family: "DejaVu Sans", "Liberation Sans", Arial, sans-serif;
    font-size: 9.4pt;
    line-height: 1.48;
    color: #1e293b;
    margin: 0;
    padding: 0;
  }}
  h1 {{
    font-size: 16pt;
    color: #7c2d12;
    border-bottom: 2.5px solid #9a3412;
    padding-bottom: 6px;
    margin: 0 0 10px 0;
    letter-spacing: -0.2px;
  }}
  h2 {{
    font-size: 12.2pt;
    color: #ffffff;
    background: #9a3412;
    padding: 5px 10px;
    border-radius: 4px;
    margin: 16px 0 8px 0;
    page-break-inside: avoid;
    break-inside: avoid;
    page-break-after: avoid;
    break-after: avoid;
  }}
  h3 {{
    font-size: 10.6pt;
    color: #7c2d12;
    border-left: 3.5px solid #c2410c;
    padding-left: 8px;
    margin: 12px 0 6px 0;
    page-break-inside: avoid;
    break-inside: avoid;
    page-break-after: avoid;
    break-after: avoid;
  }}
  h4 {{
    font-size: 9.8pt;
    color: #0f172a;
    background: #fff7ed;
    border: 1px solid #fed7aa;
    border-left: 4px solid #ea580c;
    padding: 4px 8px;
    border-radius: 3px;
    margin: 10px 0 5px 0;
    page-break-inside: avoid;
    break-inside: avoid;
    page-break-after: avoid;
    break-after: avoid;
  }}
  blockquote {{
    margin: 6px 0 10px 0;
    padding: 8px 12px;
    background: #f8fafc;
    border-left: 3.5px solid #0369a1;
    border-radius: 0 4px 4px 0;
    font-size: 8.8pt;
    color: #334155;
  }}
  blockquote p {{ margin: 2px 0; }}
  p {{ margin: 4px 0 6px 0; }}
  body > p {{ text-align: justify; }}
  ul, ol {{
    margin: 3px 0 6px 0;
    padding-left: 18px;
  }}
  li {{
    margin: 2px 0;
  }}
  strong {{ color: #0f172a; }}
  code {{
    font-family: "DejaVu Sans Mono", monospace;
    font-size: 8.2pt;
    background: #f1f5f9;
    padding: 1px 4px;
    border-radius: 3px;
    color: #9a3412;
  }}
  th code {{
    background: rgba(255, 255, 255, 0.16);
    color: #fed7aa;
  }}
  hr {{
    border: none;
    border-top: 1px solid #cbd5e1;
    margin: 10px 0;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    margin: 6px 0 10px 0;
    font-size: 8.5pt;
    line-height: 1.38;
  }}
  thead {{ display: table-header-group; }}
  tr {{
    page-break-inside: avoid;
    break-inside: avoid;
  }}
  th {{
    background: #1e293b;
    color: #ffffff;
    font-weight: 600;
    text-align: left;
    padding: 5px 7px;
    border: 1px solid #334155;
  }}
  td {{
    padding: 4.5px 7px;
    border: 1px solid #cbd5e1;
    vertical-align: top;
  }}
  tbody tr:nth-child(even) {{
    background: #f8fafc;
  }}
  img {{
    display: block;
    max-width: 96%;
    max-height: 118mm;
    width: auto;
    height: auto;
    margin: 6px auto 10px auto;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    padding: 3px;
    background: #ffffff;
    page-break-inside: avoid;
    break-inside: avoid;
  }}
</style>
</head>
<body>
{body}
</body>
</html>
"""


def convert_md_to_pdf(
    md_path: pathlib.Path,
    pdf_path: pathlib.Path,
    header_title: str | None = None,
    footer_note: str = "SGU — Việt Nam học (7310630) | Đề cương Đề mở — Bám sát Giáo trình gốc",
) -> None:
    md_text = md_path.read_text(encoding="utf-8")
    if not header_title:
        first_h1 = next(
            (line.lstrip("# ").strip() for line in md_text.splitlines() if line.startswith("# ")),
            md_path.stem,
        )
        header_title = first_h1.replace('"', "'").replace("`", "")
    body = markdown.markdown(
        md_text,
        extensions=["tables", "fenced_code", "sane_lists", "nl2br"],
    )
    base_href = md_path.resolve().parent.as_uri() + "/"
    html = HTML_TEMPLATE.format(
        base_href=base_href,
        title=md_path.stem,
        header_title=header_title,
        footer_note=footer_note.replace('"', "'"),
        body=body,
    )
    pdf_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as tmp:
        tmp.write(html)
        tmp_html = pathlib.Path(tmp.name)

    try:
        cmd = [
            "google-chrome",
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--no-pdf-header-footer",
            f"--print-to-pdf={pdf_path.resolve()}",
            tmp_html.resolve().as_uri(),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    finally:
        tmp_html.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert Markdown file to print-ready A4 PDF.")
    parser.add_argument("md_file", type=pathlib.Path)
    parser.add_argument("-o", "--output", type=pathlib.Path, default=None)
    parser.add_argument("--header", type=str, default=None)
    parser.add_argument("--footer", type=str, default="SGU — Việt Nam học (7310630) | Đề cương Đề mở — Bám sát Giáo trình gốc")
    args = parser.parse_args()
    out = args.output or args.md_file.with_suffix(".pdf")
    convert_md_to_pdf(args.md_file, out, header_title=args.header, footer_note=args.footer)
    print(f"Generated PDF: {out}")


if __name__ == "__main__":
    main()
