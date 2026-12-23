"""md 또는 배치용 html을 PDF로 만든다.

python daily/make_pdf.py                       오늘 날짜(YYMMDD)로 시작하는 md 모두
python daily/make_pdf.py daily/이름.md           md 순서 그대로 (A4 세로)
python daily/make_pdf.py daily/.build/이름.html  daily-pdf 스킬이 짠 배치 (A4 가로)

파일 안에 한 줄로 적으면 GitHub 화면에는 보이지 않고 PDF에만 적용된다.
<!-- pdf: 가로 -->  <!-- pdf: 세로 -->  용지 방향
<!-- pdf: 촘촘하게 -->   글자 크기는 두고 간격만 줄이기
<!-- pdf: 새 쪽 -->      이 자리에서 새 쪽 시작
"""

import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from html import escape
from pathlib import Path

DAILY = Path(__file__).resolve().parent
STYLE = DAILY.parent / ".claude" / "skills" / "daily-pdf" / "assets" / "style.css"

BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
]
FONTS = (
    'Pretendard, "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
)
WEIGHTS = {"Light": 300, "Regular": 400, "Medium": 500, "Bold": 700, "Black": 900}
COMPACT_CSS = """
body { line-height: 1.3; }
h2 { margin-top: 14pt; }
th, td { padding: 3.5pt 6pt; }
li { margin-bottom: 0; }
"""


def has_mark(text, name):
    return re.search(rf"^<!--\s*pdf:\s*{name}\s*-->[ \t]*$", text, re.M) is not None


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
    rules = []
    for name, weight in WEIGHTS.items():
        for font in fonts.glob(f"Pretendard*/public/static/alternative/Pretendard-{name}.ttf"):
            rules.append(
                f'@font-face {{ font-family: Pretendard; font-weight: {weight}; '
                f'src: url("{font.as_uri()}"); }}'
            )
            break
    return "\n".join(rules)


def page_css(name, landscape, numbered):
    css = f"body {{ font-family: {FONTS}; }}\n"
    if not numbered:
        return css + "@page { size: A4 landscape; margin: 10mm 12mm; }"
    size = "landscape" if landscape else "portrait"
    foot = f"font-family: {FONTS}; font-size: 8pt; color: #5d667e;"
    label = name.replace("\\", "\\\\").replace('"', '\\"')
    return css + (
        f"@page {{ size: A4 {size}; margin: 14mm 14mm 16mm; "
        f'@bottom-left {{ content: "{label}"; {foot} }} '
        f'@bottom-right {{ content: counter(page) " / " counter(pages); {foot} }} }}'
    )


def md_to_html(text):
    try:
        from markdown_it import MarkdownIt
    except ImportError:
        sys.exit("먼저 설치해 주세요: pip install markdown-it-py")
    return MarkdownIt("commonmark").enable(["table", "strikethrough"]).render(text)


def wrap_long_words(body):
    """긴 주소가 표 밖으로 나가 잘리지 않게, 줄을 바꿀 수 있다고 표시한다."""
    return re.sub(
        r">[^<]+<",
        lambda text: re.sub(
            r"[!-;=?-~]{25,}", r'<span class="long">\g<0></span>', text.group()[1:-1]
        ).join("><"),
        body,
    )


def build_page(path, home):
    text = path.read_text(encoding="utf-8-sig")
    is_md = path.suffix.lower() == ".md"
    landscape = has_mark(text, "가로") if is_md else not has_mark(text, "세로")
    css = [font_css(), STYLE.read_text(encoding="utf-8")]
    css.append(page_css(path.stem, landscape, numbered=is_md or not landscape))
    if has_mark(text, "촘촘하게"):
        css.append(COMPACT_CSS)
    text = re.sub(
        r"^<!--\s*pdf:\s*새 쪽\s*-->[ \t]*$",
        '\n<div class="page-break"></div>\n',
        text,
        flags=re.M,
    )
    body = wrap_long_words(md_to_html(text) if is_md else text)
    return (
        f'<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">'
        f'<base href="{home.as_uri()}/"><title>{escape(path.stem)}</title>'
        f"<style>{chr(10).join(css)}</style></head><body>{body}</body></html>"
    )


def convert(path, browser):
    # 배치용 html은 daily/.build에 두고 PDF는 그 위 daily에 만든다.
    home = path.parent.parent if path.parent.name == ".build" else path.parent
    pdf_path = home / f"{path.stem}.pdf"
    page = build_page(path, home)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        html_path = Path(tmp) / "page.html"
        made = Path(tmp) / "page.pdf"
        html_path.write_text(page, encoding="utf-8")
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
            sys.exit(f"PDF를 만들지 못했습니다: {path.name}")
        data = made.read_bytes()
        pages = len(re.findall(rb"/Type\s*/Page\b", data))
        try:
            shutil.copyfile(made, pdf_path)
        except PermissionError:
            sys.exit(f"{pdf_path.name}이 열려 있습니다. 닫고 다시 실행해 주세요.")
    print(f"만들었습니다: {pdf_path} ({pages}쪽)")
    sheets = re.sub(r"<!--.*?-->", "", page, flags=re.S).count('class="sheet"')
    if sheets and pages != sheets:
        print(f"  주의: {sheets}장으로 짰는데 {pages}쪽이 나왔습니다. 내용이 넘쳤습니다.")
    if b"Pretendard-Regular" not in data:
        print("  주의: Pretendard가 없어 다른 글꼴로 만들었습니다.")


def main():
    if len(sys.argv) > 1:
        files = [Path(arg).resolve() for arg in sys.argv[1:]]
    else:
        today = date.today().strftime("%y%m%d")
        files = sorted(DAILY.glob(f"{today}_*.md"))
        if not files:
            sys.exit(f"daily 폴더에 {today}_로 시작하는 md 파일이 없습니다.")
    for path in files:
        if path.suffix.lower() not in (".md", ".html") or not path.is_file():
            sys.exit(f"md나 html 파일이 아니거나 찾을 수 없습니다: {path}")
    if not STYLE.is_file():
        sys.exit(f"스타일 파일이 없습니다: {STYLE}")
    browser = find_browser()
    for path in files:
        convert(path, browser)


if __name__ == "__main__":
    main()
