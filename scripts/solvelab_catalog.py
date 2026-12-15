"""按学科分组的纸质题库页面。"""
from html import escape
from urllib.parse import quote


CATALOG_SUBJECTS = {
    "math": "数学", "physics": "物理", "chemistry": "化学", "biology": "生物",
    "computer_science": "编程与算法", "other": "其他",
}


def offline_href(engine_href):
    return lambda key: f"{engine_href}?data={quote(key, safe='')}"


def first_text(*values):
    return next((value.strip() for value in values if isinstance(value, str) and value.strip()), "")


def catalog_sheet(problems, question_href, *, solve_href=None) -> str:
    by_subject = {subject: [] for subject in CATALOG_SUBJECTS}
    for index, (key, data) in enumerate(problems.items(), start=1):
        exam = data.get("exam") or {}
        paper = data.get("paper") or {}
        subject = data.get("subject")
        if subject == "junior_math":
            subject = "math"
        if not isinstance(subject, str) or subject not in by_subject:
            subject = "other"
        title = first_text(data.get("title"), exam.get("title"), paper.get("title")) or f"题目 {index}"
        label = first_text(exam.get("tag"), exam.get("label"), paper.get("subtitle"))
        meta = f'<span class="catalog-item-meta">{escape(label)}</span>' if label else ""
        href = question_href(key)
        anchor = f' id="entry-{escape(key.replace("/", "-"))}"' if solve_href else ""
        by_subject[subject].append(
            f'<li{anchor}><a class="catalog-item" href="{escape(href)}">'
            f'<span><strong class="catalog-item-title">{escape(title)}</strong>{meta}</span>'
            '<span class="catalog-item-arrow" aria-hidden="true">›</span></a></li>'
        )

    tabs = []
    sections = []
    for subject, items in by_subject.items():
        if not items:
            continue
        label = CATALOG_SUBJECTS[subject]
        anchor = f"catalog-{subject}"
        tabs.append(f'<a href="#{anchor}">{label}</a>')
        entries = "\n".join(items)
        sections.append(f'''<section class="catalog-group" id="{anchor}" aria-labelledby="{anchor}-title">
  <h2 id="{anchor}-title">{label}</h2>
  <ul class="catalog-list">{entries}</ul>
</section>''')

    subject_links = "\n".join(tabs)
    subject_index = f'<nav class="catalog-index" aria-label="按学科浏览">{subject_links}</nav>' if tabs else ""
    subject_sections = "\n".join(sections)
    intro = "选择题目，点击试卷，跟着动画分步解题。" if problems else (
        "拍下试题，跟着动画分步解题。" if solve_href else "题库暂无试题。")
    heading = f'''<header class="catalog-heading">
    <h1 id="catalog-title">可视化解题题库</h1>
    <p>{intro}</p>
  </header>
  {subject_index}'''
    if solve_href:
        heading = f'''<div class="catalog-online"><div>{heading}</div>
    <a class="solve-stamp" href="{escape(solve_href)}" aria-label="我要解题"><span>我要<br>解题</span></a>
  </div>'''
    return f'''<main class="catalog-sheet" aria-labelledby="catalog-title">
  <div class="catalog-masthead">
    <a class="catalog-brand" href="https://3dfans.site/" target="_blank" rel="noopener noreferrer">SolveLab</a>
    <span class="catalog-summary">{len(problems)} 道试题</span>
  </div>
  {heading}
  {subject_sections}
</main>'''


def catalog(problems, question_href, css: str, *, icon_href=None, solve_href=None) -> str:
    icon = f'<link rel="icon" href="{escape(icon_href)}"/>' if icon_href else ""
    # A browser can restore the pre-submission list without an HTTP request.
    refresh = """<script>
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
</script>""" if solve_href else ""
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>SolveLab · 题库</title>
{icon}
<style>{css}</style>
</head>
<body class="catalog-page">
{catalog_sheet(problems, question_href, solve_href=solve_href)}
{refresh}
</body>
</html>
"""


