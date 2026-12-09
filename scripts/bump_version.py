"""CSS・JavaScript とアプリ画面に、中身に合わせたバージョン番号を付ける。

使い方（プロジェクトのフォルダで）:  python scripts/bump_version.py

- 中身が変わったファイルだけ番号が変わる。
- 直下の push.js と vapid-public.js、および ?v= が付いていない CSS・JavaScript も対象。
- index.html、dm.html、sw.js が変わると、アプリのバージョン番号も変わる。
  また、ブラウザが古いファイルを使い回すのも防げる。
- アプリ画面や読み込む CSS・JavaScript を直したら、commit の前に実行する。
"""
import hashlib
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# dm.html も js/report.js などを読み込むので、一緒に番号を付け直す
PAGES = [os.path.join(ROOT, 'index.html'), os.path.join(ROOT, 'dm.html')]
ASSET = re.compile(
    r'((?:href|src)="\./)((?:css/[\w.-]+\.css|js/[\w.-]+\.js|(?:push|vapid-public)\.js))'
    r'(?:\?v=([\w-]*))?(")'
)
APP_VERSION = re.compile(r'(<meta name="km-app-version" content=")[a-f0-9]+(">)')


def normalize(raw):
    # Git の公開ファイルと同じ改行で計算する。
    return raw.replace(b'\r\n', b'\n')


def file_hash(rel):
    with open(os.path.join(ROOT, rel), 'rb') as f:
        return hashlib.sha1(normalize(f.read())).hexdigest()[:8]


def main():
    changed = []

    def repl(m):
        rel, old = m.group(2), m.group(3)
        new = file_hash(rel)
        if new != old and rel not in changed:
            changed.append(rel)
        return f'{m.group(1)}{rel}?v={new}{m.group(4)}'

    pages = {}
    for page in PAGES:
        with open(page, encoding='utf-8', newline='') as f:
            html = f.read()
        pages[page] = (html, ASSET.sub(repl, html))

    index, dm = PAGES
    original, versioned = pages[index]
    # バージョン番号自身を除いた画面と、通知を管理する Service Worker を照合する。
    unsigned, count = APP_VERSION.subn(r'\g<1>0\2', versioned)
    if count != 1:
        raise ValueError('index.html の km-app-version が1つ必要です')
    with open(os.path.join(ROOT, 'sw.js'), 'rb') as f:
        worker = f.read()
    digest = hashlib.sha256()
    for content in (unsigned.encode('utf-8'), pages[dm][1].encode('utf-8'), worker):
        digest.update(normalize(content))
        digest.update(b'\0')
    version = digest.hexdigest()[:16]
    pages[index] = (original, APP_VERSION.sub(r'\g<1>' + version + r'\2', versioned))

    for page, (html, out) in pages.items():
        if out != html:
            with open(page, 'w', encoding='utf-8', newline='') as f:
                f.write(out)
    print('更新した番号:', ', '.join(changed) if changed else 'なし')


if __name__ == '__main__':
    main()
