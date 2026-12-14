#!/usr/bin/env python3
"""Fold repeated top-level CSS rules for the same selector list into one (the later "TRACE … override" blocks).
usage: css_merge.py FILE
For a selector list written as several top-level rules, every declaration moves to the rule's LAST occurrence,
but only when no rule in between (any selector, @media included) sets the same property, so the cascade is unchanged:
a property's winner is decided by the same rules in the same order. Earlier rules left empty are dropped.
Prints what it merged."""
import re, sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from css_prune import split_top

def decls(body):
    out, cur, depth, q = [], '', 0, None
    for c in body:
        if q:
            cur += c
            if c == q: q = None
            continue
        if c in '"\'': q = c
        if c == '(': depth += 1
        if c == ')': depth -= 1
        if c == ';' and depth == 0: out.append(cur); cur = ''
        else: cur += c
    if cur.strip(): out.append(cur)
    res = []
    for d in out:
        if ':' not in d or d.strip().startswith('/*'): res.append((None, d)); continue
        k, v = d.split(':', 1); res.append((k.strip().lower(), d.strip()))
    return res

def props_in(body):
    """every property set anywhere inside body (nested blocks included)"""
    return set(m.group(1).lower() for m in re.finditer(r'(?:^|[;{])\s*([-a-zA-Z]+)\s*:', body))

def norm(pre): return ','.join(x.strip() for x in pre.split(','))

def fam(p):
    """a property's family: shorthands and their longhands share one (padding/padding-left, inset/top, gap/row-gap ...)"""
    if p.startswith('--'): return p
    p = re.sub(r'^-(webkit|moz|ms)-', '', p)
    if p in ('top', 'right', 'bottom', 'left') or p.startswith('inset'): return 'inset'
    if p in ('gap', 'row-gap', 'column-gap', 'grid-gap', 'grid-row-gap', 'grid-column-gap'): return 'gap'
    if p.startswith(('align-', 'justify-', 'place-')): return 'align'
    return p.split('-')[0]

def merge(css, log):
    items = list(split_top(css))
    rules = []
    for i, (kind, t) in enumerate(items):
        if kind == 'rule' and not t[0].strip().startswith('@'):
            rules.append(i)
    by = {}
    for i in rules: by.setdefault(norm(items[i][1][0]), []).append(i)
    # properties set by each item (for the "in between" test)
    setp = {i: (props_in(items[i][1][1]) if items[i][0] == 'rule' else set()) for i in range(len(items))}
    moved_total = 0
    for sel, idx in by.items():
        if len(idx) < 2: continue
        last = idx[-1]
        lpre, lbody = items[last][1]
        tail = decls(lbody)
        for i in reversed(idx[:-1]):
            pre, body = items[i][1]
            keep, move = [], []
            between = {fam(x) for j in range(i + 1, last) for x in setp[j]}
            for k, d in decls(body):
                if k is None: keep.append(d); continue
                if fam(k) in between: keep.append(d)
                else: move.append((k, d))
            if not move: continue
            # a moved declaration goes in front of the last rule's own (later ones win, as before)
            have = {k for k, _ in tail if k}
            front = []
            for k, d in move:
                imp_old = '!important' in d
                later = [dd for kk, dd in tail if kk == k]
                if later and not imp_old: continue                     # the later rule already wins this property
                if later and imp_old and all('!important' in dd for dd in later): continue
                front.append((k, d))
            tail = front + tail
            items[i] = ('rule', (pre, ';'.join(keep).strip() + (';' if keep else '')))
            moved_total += len(move)
            log.append(f'{sel[:70]} : {len(move)} declaration(s) moved forward')
        items[last] = ('rule', (lpre, ';'.join(d for _, d in tail) + ';'))
    out = []
    for kind, t in items:
        if kind == 'raw': out.append(t); continue
        pre, body = t
        if pre.strip().startswith('@'):
            if re.match(r'\s*@(media|supports)', pre): body = merge(body, log)
            out.append(pre + '{' + body + '}'); continue
        if not body.strip().strip(';').strip(): log.append(f'  dropped empty {norm(pre)[:60]}'); continue
        out.append(pre + '{' + body + '}')
    return ''.join(out)

if __name__ == '__main__':
    f = sys.argv[1]; src = open(f).read(); log = []
    out = re.sub(r'(<style[^>]*>)(.*?)(</style>)', lambda m: m.group(1) + merge(m.group(2), log) + m.group(3), src, flags=re.S)
    open(f, 'w').write(out)
    print(f'{sum(1 for l in log if "moved" in l)} merges, {sum(1 for l in log if "dropped" in l)} rules folded away, {len(src) - len(out)} bytes')
    for l in log[:400]: print('  -', l)
