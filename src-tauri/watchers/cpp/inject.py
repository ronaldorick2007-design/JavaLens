#!/usr/bin/env python3
"""Type heap allocations in `g++ -E -include payload.hpp` output:
STL allocator sites (all headers) + `new` expressions (user code only)."""
import argparse, re
from pathlib import Path

CLOSER = {'(': ')', '[': ']', '{': '}', '<': '>'}

def close(s, i):
    """Index just past the bracket matching s[i], or None."""
    o, c, depth, q = s[i], CLOSER[s[i]], 0, None
    while i < len(s):
        ch = s[i]
        if q:
            if ch == '\\': i += 1
            elif ch == q: q = None
        elif ch in '"\'': q = ch
        elif ch == o: depth += 1
        elif ch == c:
            depth -= 1
            if depth == 0: return i + 1
        i += 1

def first_arg(a):
    d = 0
    for i, c in enumerate(a):
        d += c in '([{' ; d -= c in ')]}'
        if c == ',' and d == 0: return a[:i]
    return a

ALLOC = re.compile(r'return\s+static_cast\s*<\s*_Tp\s*\*>\s*\(\s*((?:__builtin_operator_new|::operator\s+new)\s*)\(')

def alloc_sites(s):
    """return static_cast<_Tp*>(operator new(N)); -> return __typed_stl_payload<_Tp>(operator new(N), N);"""
    out, pos, n = [], 0, 0
    for m in ALLOC.finditer(s):
        e = close(s, m.end() - 1)
        tail = e and re.compile(r'\s*\)\s*;').match(s, e)
        if not tail: continue
        size = first_arg(s[m.end():e - 1]).strip()
        out += [s[pos:m.start()],
                f'return __typed_stl_payload<_Tp>({s[m.start(1):e]}, static_cast<std::size_t>({size}));']
        pos, n = tail.end(), n + 1
    return ''.join(out) + s[pos:], n

def type_end(s, j):
    while j < len(s):
        if s[j] == '<':
            j = close(s, j)
            if j is None: return None
        elif s[j].isalnum() or s[j] in '_:*' or s[j].isspace(): j += 1
        else: break
    return j

def user_news(s):
    """new T(..) / new T{..} / new T / new T[n]  ->  __typed_new((new ...), bytes)"""
    out, pos, n = [], 0, 0
    for m in re.finditer(r'(?<!\w)new(?=[\s(\[])', s):
        if m.start() < pos or re.search(r'operator\s*$', s[max(0, m.start() - 12):m.start()]): continue
        t0 = m.end(); t1 = type_end(s, t0)
        typ = t1 and s[t0:t1].strip()
        if not typ: continue                                  # placement new / new (nothrow) T
        end, size = t0 + len(s[t0:t1].rstrip()), f'sizeof({typ})'
        if t1 < len(s) and s[t1] in '({[':
            end = close(s, t1)
            if end is None: continue
            if s[t1] == '[':                                  # array: bytes = sizeof(T) * n
                size = f'sizeof({typ}) * ({s[t1 + 1:end - 1]})'
                k = re.compile(r'\s*').match(s, end).end()
                if s[k:k + 1] == '[': continue                # multi-dimensional: skip
                if s[k:k + 1] == '{':                         # new T[n]{...}
                    end = close(s, k)
                    if end is None: continue
        out += [s[pos:m.start()], f'__typed_new(({s[m.start():end]}), static_cast<std::size_t>({size}))']
        pos, n = end, n + 1
    return ''.join(out) + s[pos:], n

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('input', type=Path)
    ap.add_argument('-o', '--output', type=Path, required=True)
    a = ap.parse_args()

    src, n_alloc = alloc_sites(a.input.read_text(errors='replace'))

    parts, user, n_new = re.split(r'(?m)^(#\s+\d+\s+"[^"]*".*\n)', src), False, 0
    for i, p in enumerate(parts):                             # odd items are linemarkers
        if i % 2:
            name, flags = re.match(r'#\s+\d+\s+"([^"]*)"(.*)', p).groups()
            user = not name.startswith('<') and ' 3' not in flags and 'payload.hpp' not in name
        elif user:
            parts[i], k = user_news(p); n_new += k

    a.output.parent.mkdir(parents=True, exist_ok=True)
    a.output.write_text(''.join(parts))
    print(f'Injected {n_alloc} allocator site(s) and {n_new} user new-expression(s): {a.output}')

if __name__ == '__main__':
    main()
