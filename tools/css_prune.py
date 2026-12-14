#!/usr/bin/env python3
"""Remove CSS selectors that only style elements that no longer exist.
usage: css_prune.py FILE token [token ...]   (tokens: '#id' or '.class'; a selector is dead if it names any token)
Works inside every <style> block, recursing into @media/@supports; a rule whose selectors are all dead is dropped.
Prints what it removed. Strings and comments are kept as they are."""
import re, sys

def split_top(css):
    """yield (kind, text) chunks: 'comment', 'ws', 'rule' (prelude, body) at this nesting level"""
    i, n = 0, len(css)
    while i < n:
        if css.startswith('/*', i):
            j = css.find('*/', i + 2); j = n if j < 0 else j + 2
            yield ('raw', css[i:j]); i = j; continue
        if css[i].isspace():
            j = i
            while j < n and css[j].isspace(): j += 1
            yield ('raw', css[i:j]); i = j; continue
        # prelude up to '{' or ';' (for @import etc.)
        j, q = i, None
        while j < n:
            c = css[j]
            if q:
                if c == '\\': j += 2; continue
                if c == q: q = None
            elif c in '"\'': q = c
            elif css.startswith('/*', j):
                k = css.find('*/', j + 2); j = n if k < 0 else k + 2; continue
            elif c in '{;': break
            j += 1
        if j >= n: yield ('raw', css[i:]); return
        if css[j] == ';': yield ('raw', css[i:j + 1]); i = j + 1; continue
        pre = css[i:j]
        depth, k, q = 1, j + 1, None
        while k < n and depth:
            c = css[k]
            if q:
                if c == '\\': k += 2; continue
                if c == q: q = None
            elif c in '"\'': q = c
            elif css.startswith('/*', k):
                m = css.find('*/', k + 2); k = n if m < 0 else m + 2; continue
            elif c == '{': depth += 1
            elif c == '}': depth -= 1
            k += 1
        yield ('rule', (pre, css[j + 1:k - 1])); i = k

def split_selectors(pre):
    out, depth, cur = [], 0, ''
    for c in pre:
        if c in '([': depth += 1
        elif c in ')]': depth -= 1
        if c == ',' and depth == 0: out.append(cur); cur = ''
        else: cur += c
    out.append(cur); return out

def prune(css, dead, log):
    res = []
    for kind, t in split_top(css):
        if kind == 'raw': res.append(t); continue
        pre, body = t
        if pre.strip().startswith('@'):
            if re.match(r'\s*@(media|supports|layer|container)', pre):
                inner = prune(body, dead, log)
                if inner.strip(): res.append(pre + '{' + inner + '}')
                else: log.append('(empty block) ' + pre.strip()[:60])
            else: res.append(pre + '{' + body + '}')
            continue
        sels = split_selectors(pre)
        keep = [x for x in sels if not dead.search(x)]
        if len(keep) == len(sels): res.append(pre + '{' + body + '}'); continue
        for x in sels:
            if dead.search(x): log.append(x.strip()[:90])
        if keep:
            lead = re.match(r'\s*', pre).group(0)
            res.append(lead + ','.join(k.strip() if i else k.lstrip() for i, k in enumerate(keep)).rstrip() + ' ' * (pre.endswith(' ')) + '{' + body + '}')
    return ''.join(res)

if __name__ == '__main__':
    f, toks = sys.argv[1], sys.argv[2:]
    dead = re.compile('|'.join(re.escape(t) + r'(?![\w-])' for t in toks))
    src = open(f).read(); log = []
    def fix(m): return m.group(1) + prune(m.group(2), dead, log) + m.group(3)
    out = re.sub(r'(<style[^>]*>)(.*?)(</style>)', fix, src, flags=re.S)
    open(f, 'w').write(out)
    print(f'{len(log)} selectors removed, {len(src) - len(out)} bytes')
    for l in log: print('  -', l)
