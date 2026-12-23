"""md 파일을 같은 이름의 PDF로 만든다.

python daily/make_pdf.py                 오늘 날짜(YYMMDD)로 시작하는 md 모두
python daily/make_pdf.py 파일.md [...]   지정한 파일만

md 안에 한 줄로 적으면 GitHub 화면에는 보이지 않고 PDF에만 적용된다.
<!-- pdf: 가로 -->    문서 전체를 가로 방향으로
<!-- pdf: 촘촘하게 --> 글자 크기는 두고 간격만 줄이기
<!-- pdf: 새 쪽 -->   이 자리에서 새 쪽 시작
"""

import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from html import escape
from pathlib import Path

try:
    from markdown_it import MarkdownIt
except ImportError:
    sys.exit("먼저 설치해 주세요: pip install markdown-it-py")

BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
]

CSS = """
@page { size: A4 ORIENTATION; margin: 18mm 17mm 20mm;
  @bottom-left { content: "FOOTER"; FOOTFONT }
  @bottom-right { content: counter(page) " / " counter(pages); FOOTFONT } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: FONTS; font-size: 10.5pt; line-height: 1.65; color: #1b2333;
       margin: 0; word-break: keep-all; overflow-wrap: anywhere; }
h1 { font-size: 22pt; font-weight: 800; line-height: 1.3; margin: 0 0 14pt;
     padding-bottom: 10pt; border-bottom: 1px solid #2f5bea; }
h2 { font-size: 14pt; font-weight: 700; line-height: 1.4; color: #2f5bea;
     margin: 22pt 0 8pt; }
h3, h4, h5, h6 { font-size: 10.5pt; font-weight: 700; margin: 14pt 0 5pt; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; }
p, ul, ol { margin: 0 0 8pt; orphans: 2; widows: 2; }
ul { padding-left: 16pt; }
ol { padding-left: 22pt; }
li { margin-bottom: 2pt; }
li > ul, li > ol { margin: 2pt 0 0; }
table { width: calc(100% - 1px); border-collapse: collapse; margin: 4pt 0 12pt; line-height: 1.5; }
thead { display: table-header-group; }
th, td { border: 1px solid #d5dae3; padding: 6pt 8pt; text-align: left;
         vertical-align: top; overflow-wrap: break-word; }
td a, td code, .long { overflow-wrap: anywhere; }
td:empty::after { content: "\\00a0"; }
th { background: #eaeffd; font-weight: 700; }
tr, img, blockquote { break-inside: avoid; }
a { color: #2f5bea; text-decoration: none; }
img { display: block; max-width: 100%; max-height: 200mm; margin: 6pt 0 10pt; }
pre { background: #f5f6f8; padding: 8pt 10pt; margin: 0 0 10pt; white-space: pre-wrap; }
code { font-family: Consolas, Menlo, "Malgun Gothic", monospace; font-size: 9.5pt; }
blockquote { background: #f3f6fe; border: 1px solid #d5dae3; margin: 0 0 12pt;
             padding: 9pt 12pt; }
blockquote > :last-child { margin-bottom: 0; }
hr { border: 0; border-top: 1px solid #d5dae3; margin: 16pt 0; }
.page-break { break-before: page; }
"""

# 글자 크기는 그대로 두고 간격만 줄인다.
COMPACT_CSS = """
@page { margin: 15mm 17mm 16mm; }
body { line-height: 1.5; }
h2 { margin-top: 16pt; }
th, td { padding: 4pt 7pt; }
li { margin-bottom: 0; }
"""

FONTS = (
    'Pretendard, "PretendardFile", "Noto Sans KR", "Malgun Gothic", '
    '"Apple SD Gothic Neo", sans-serif'
)
LANDSCAPE = re.compile(r"^<!--\s*pdf:\s*가로\s*-->[ \t]*$", re.M)
COMPACT = re.compile(r"^<!--\s*pdf:\s*촘촘하게\s*-->[ \t]*$", re.M)
PAGE_BREAK = re.compile(r"^<!--\s*pdf:\s*새 쪽\s*-->[ \t]*$", re.M)


def wrap_long_words(body):
    """긴 주소가 표 밖으로 나가 잘리지 않게, 줄을 바꿀 수 있다고 표시한다."""
    return re.sub(
        r">[^<]+<",
        lambda text: re.sub(
            r"[!-;=?-~]{25,}", r'<span class="long">\g<0></span>', text.group()[1:-1]
        ).join("><"),
        body,
    )


def page_css(name, landscape):
    foot = f"font-family: {FONTS}; font-size: 8pt; color: #7a8394;"
    label = name.replace("\\", "\\\\").replace('"', '\\"')
    return (
        CSS.replace("ORIENTATION", "landscape" if landscape else "portrait")
        .replace("FOOTFONT", foot)
        .replace("FONTS", FONTS)
        .replace("FOOTER", label)
    )


def find_browser():
    for path in BROWSERS:
        if Path(path).exists():
            return path
    for name in ("google-chrome", "chromium", "microsoft-edge"):
        if shutil.which(name):
            return shutil.which(name)
    sys.exit("Edge나 Chrome을 찾지 못했습니다. 둘 중 하나를 설치해 주세요.")


def font_css():
    """설치하지 않고 ~/.claude/fonts에만 둔 Pretendard도 쓸 수 있게 한다."""
    fonts = Path.home() / ".claude" / "fonts"
    for font in fonts.glob("Pretendard*/**/PretendardVariable.ttf"):
        return (
            f'@font-face {{ font-family: "PretendardFile"; font-weight: 45 920; '
            f'src: url("{font.as_uri()}"); }}'
        )
    return ""


def convert(md_path, browser):
    pdf_path = md_path.with_suffix(".pdf")
    parser = MarkdownIt("commonmark").enable(["table", "strikethrough"])
    text = md_path.read_text(encoding="utf-8-sig")
    css = font_css() + page_css(md_path.stem, bool(LANDSCAPE.search(text)))
    if COMPACT.search(text):
        css += COMPACT_CSS
    body = parser.render(PAGE_BREAK.sub('\n<div class="page-break"></div>\n', text))
    body = wrap_long_words(body)
    html = (
        f'<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">'
        f'<base href="{md_path.parent.as_uri()}/">'
        f"<title>{escape(md_path.stem)}</title>"
        f"<style>{css}</style></head><body>{body}</body></html>"
    )
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        html_path = Path(tmp) / "page.html"
        made = Path(tmp) / "page.pdf"
        html_path.write_text(html, encoding="utf-8")
        subprocess.run(
            [
                browser,
                "--headless=new",
                "--disable-gpu",
                "--no-first-run",
                "--no-pdf-header-footer",
                f"--user-data-dir={Path(tmp) / 'profile'}",
                f"--print-to-pdf={made}",
                html_path.as_uri(),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=90,
        )
        if not made.exists():
            sys.exit(f"PDF를 만들지 못했습니다: {md_path.name}")
        try:
            shutil.copyfile(made, pdf_path)
        except PermissionError:
            sys.exit(f"{pdf_path.name}이 열려 있습니다. 닫고 다시 실행해 주세요.")
    print(f"만들었습니다: {pdf_path}")


def main():
    if len(sys.argv) > 1:
        files = [Path(arg).resolve() for arg in sys.argv[1:]]
    else:
        today = date.today().strftime("%y%m%d")
        files = sorted(Path(__file__).resolve().parent.glob(f"{today}_*.md"))
        if not files:
            sys.exit(f"daily 폴더에 {today}_로 시작하는 md 파일이 없습니다.")
    for path in files:
        if path.suffix.lower() != ".md" or not path.is_file():
            sys.exit(f"md 파일이 아니거나 찾을 수 없습니다: {path}")
    browser = find_browser()
    for path in files:
        convert(path, browser)


if __name__ == "__main__":
    main()
