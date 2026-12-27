"""هندسة سطور الطبعة لكل صفحة من صور المرجع.

بيقرأ صور /tmp/qcf4-ref/p{n}.png وعدد سطور كل صفحة من بيانات الصفحة، ويطلع
لكل سطر: مركزه الرأسي وطرفيه الأفقيين كنسبة من الصفحة، مع تقييم ثقة:
  - عدد الشرائط لازم يساوي عدد السطور في البيانات
  - كل شريط لازم يكون له حبر بعرض معقول
  - الفراغات بين المراكز لازم تكون منتظمة
الصفحة اللي مش بتعدّي أي شرط بتتساب بره الملف بدل ما تتكتب فيها أرقام غلط،
وبتتطبع في التقرير مع سبب الاستبعاد.

الاستخدام:
  python3 scripts/qcf4-line-geometry.py --out src/shared/content/qcf4/lines.json
"""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image

REF_INSET = 0.03
INK_THRESHOLD = 128
CHROMA_MAX = 40


def text_ink(img):
    rgb = np.asarray(img.convert('RGB')).astype('int16')
    gray = rgb.mean(axis=2)
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    return (gray < INK_THRESHOLD) & (chroma < CHROMA_MAX)


def split_bands(mask, want):
    H, W = mask.shape
    rows = mask.sum(axis=1)
    thresh = max(1, rows.max() * 0.04)
    segs = []
    start = None
    for y, v in enumerate(rows):
        if v > thresh and start is None:
            start = y
        elif v <= thresh and start is not None:
            if y - start >= 3:
                segs.append([start, y])
            start = None
    if start is not None:
        segs.append([start, H])
    if not segs:
        return [], 'no-bands'
    heights = [b[1] - b[0] for b in segs]
    median = sorted(heights)[len(heights) // 2]
    solid = [b for b in segs if (b[1] - b[0]) >= median * 0.35]
    if not solid:
        return [], 'no-solid-bands'
    # شريط عنوان السورة الرفيع فوق أول شريط: بيتقسّم لقطع أصغر من الحد فيتساب،
    # فبيبقى عدد الشرائط أقل من عدد السطور (صفحة ٥٧٢). بنجمّع القطع اللي فوق أول
    # شريط في شريط واحد، زي صفحات تانية بيتجمّع فيها العنوان لوحده.
    if want and len(solid) < want:
        above = [b for b in segs if b[1] <= solid[0][0] and b not in solid]
        if above:
            cluster = [min(b[0] for b in above), max(b[1] for b in above)]
            if solid[0][0] - cluster[1] >= max(1, median * 0.05):
                solid = [cluster] + solid
    merged = [solid[0]]
    for b in solid[1:]:
        if b[0] - merged[-1][1] < max(1, median * 0.05):
            merged[-1][1] = b[1]
        else:
            merged.append(list(b))
    for _ in range(24):
        if want and len(merged) >= want:
            break
        tall = [i for i, b in enumerate(merged) if b[1] - b[0] > median * 1.55]
        if not tall:
            break
        i = max(tall, key=lambda k: merged[k][1] - merged[k][0])
        b = merged[i]
        h = b[1] - b[0]
        lo = b[0] + int(h * 0.28)
        hi = b[1] - int(h * 0.28)
        if hi <= lo:
            break
        seg = rows[lo:hi]
        cut = lo + int(np.argmin(seg))
        if cut <= b[0] or cut >= b[1]:
            break
        peak = max(1, int(rows[b[0]:b[1]].max()))
        if rows[cut] > peak * 0.25:
            break
        merged[i:i + 1] = [[b[0], cut], [cut, b[1]]]
    if want and len(merged) < want <= 10:
        for _ in range(24):
            if len(merged) >= want:
                break
            i = max(range(len(merged)), key=lambda k: merged[k][1] - merged[k][0])
            b = merged[i]
            h = b[1] - b[0]
            lo = b[0] + int(h * 0.3)
            hi = b[1] - int(h * 0.3)
            if hi <= lo:
                break
            cut = lo + int(np.argmin(rows[lo:hi]))
            if cut <= b[0] or cut >= b[1]:
                break
            merged[i:i + 1] = [[b[0], cut], [cut, b[1]]]
    if want and len(merged) != want:
        return merged, 'count-mismatch'
    return merged, 'ok'


def line_extent(mask, band):
    seg = mask[band[0]:band[1]]
    cols = np.where(seg.any(axis=0))[0]
    if not len(cols):
        return None
    return int(cols[0]), int(cols[-1]) + 1


def page_geometry(page, ref_dir, pages_dir):
    path = os.path.join(ref_dir, f'p{page}.png')
    data_path = os.path.join(pages_dir, f'{page:03d}.json')
    if not os.path.exists(path) or not os.path.exists(data_path):
        return None, 'missing-input'
    data = json.load(open(data_path, encoding='utf-8'))
    want = len(data.get('lines') or [])
    img = Image.open(path).convert('RGB')
    img = img.resize((max(1, img.width // 2), max(1, img.height // 2)), Image.LANCZOS)
    mask = text_ink(img)
    H, W = mask.shape
    inset_y = int(H * REF_INSET)
    inset_x = int(W * REF_INSET)
    mask[:inset_y] = False
    mask[H - inset_y:] = False
    mask[:, :inset_x] = False
    mask[:, W - inset_x:] = False
    if not mask.any():
        return None, 'no-ink'
    bands, conf = split_bands(mask, want)
    if conf != 'ok':
        return None, conf
    out = []
    for band in bands:
        ext = line_extent(mask, band)
        if not ext:
            return None, 'band-without-ink'
        l, r = ext
        if (r - l) / W < 0.12:
            return None, 'band-too-narrow'
        out.append([round(((band[0] + band[1]) / 2) / H, 4),
                    round(l / W, 4), round(r / W, 4)])
    ys = [o[0] for o in out]
    gaps = [ys[i + 1] - ys[i] for i in range(len(ys) - 1)]
    if gaps:
        g = sorted(gaps)
        med = g[len(g) // 2]
        if med <= 0 or min(gaps) < med * 0.35 or max(gaps) > med * 2.2:
            return None, 'irregular-gaps'
    return out, 'ok'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ref', default='/tmp/qcf4-ref')
    ap.add_argument('--pages', default='src/shared/content/qcf4/pages')
    ap.add_argument('--out', default='src/shared/content/qcf4/lines.json')
    ap.add_argument('--report', action='store_true')
    args = ap.parse_args()

    result = {}
    skipped = {}
    for page in range(1, 605):
        geom, status = page_geometry(page, args.ref, args.pages)
        if status == 'ok':
            result[str(page)] = geom
        else:
            skipped[str(page)] = status
    json.dump(result, open(args.out, 'w', encoding='utf-8'), separators=(',', ':'))
    print(f'pages with geometry: {len(result)} / 604')
    if skipped:
        by = {}
        for p, why in skipped.items():
            by.setdefault(why, []).append(int(p))
        for why, pages in sorted(by.items(), key=lambda kv: -len(kv[1])):
            print(f'  skipped {why}: {len(pages)} -> {pages[:20]}')
    if args.report:
        for p in list(result)[:3]:
            print(p, result[p])
    return 0


if __name__ == '__main__':
    sys.exit(main())
