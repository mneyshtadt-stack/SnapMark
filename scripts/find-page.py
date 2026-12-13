"""Builds docs/find.html (the website's "Find a feature" search) from the wiki's Find-a-feature.md tables.

usage: python scripts/find-page.py <path to the wiki's Find-a-feature.md>
Rerun it after editing that wiki page, then commit docs/find.html.
"""
import html, json, re, sys
from pathlib import Path

src = Path(sys.argv[1]).read_text(encoding='utf-8')
rows, section = [], ''
for line in src.splitlines():
    if line.startswith('## '):
        section = line[3:].strip()
    elif line.startswith('| ') and not line.startswith('| I want') and not line.startswith('|---'):
        cells = [c.strip() for c in re.split(r'(?<!\\)\|', line.strip().strip('|'))]
        if len(cells) == 3:
            rows.append({'s': section, 't': cells[0], 'w': cells[1], 'k': cells[2]})
assert len(rows) > 50, f'only {len(rows)} rows: is this the Find-a-feature page?'

def md(t: str) -> str:
    t = html.escape(t)
    t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)
    t = re.sub(r'`(.+?)`', r'<code>\1</code>', t)
    return t
for r in rows:
    r.update(t=md(r['t']), w=md(r['w']), k=md(r['k']))

page = Path(__file__).with_name('find-page.html').read_text(encoding='utf-8')
out = page.replace('/*ROWS*/[]', json.dumps(rows, ensure_ascii=False)).replace('{{COUNT}}', str(len(rows)))
Path(__file__).parent.parent.joinpath('docs', 'find.html').write_text(out, encoding='utf-8')
print(f'docs/find.html: {len(rows)} features')
