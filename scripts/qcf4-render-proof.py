#!/usr/bin/env python3
"""إثبات رسم ٦٠٤ صفحة QCF4 مقابل صور المرجع (مصحف المدينة KFGQPC V4).

بيرسم كل صفحة من نفس التطبيق (build أندرويد/الويب بتاعنا) في Chrome headless،
ويقارنها بصورة المرجع بعد تطبيع واضح، ويكتب نتيجة صفحة-صفحة في JSONL.

الاستخدام:
  python3 scripts/qcf4-render-proof.py --www <www> --from 1 --to 604 --out /tmp/proof.jsonl
  python3 scripts/qcf4-render-proof.py --report /tmp/proof.jsonl

المقاييس لكل صفحة:
  bands_ours / bands_ref : عدد سطور الحبر في كل صورة
  band_match             : نسبة السطور اللي طرفاها (يسار/يمين) ومكانها الرأسي
                           جوه التجاوز المسموح
  iou                    : تقاطع/اتحاد الحبر بعد التطبيع (مقياس مساعد)
  status                 : pass / fail + سبب الفشل
"""
import argparse
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

REF_REPO = 'SakinaDevGroup/mushaf-madani-cdn'
REF_COMMIT = '7679356bc96f468c334f5a7d74fd548fc8e22682'  # مثبّت
REF_URL = f'https://raw.githubusercontent.com/{REF_REPO}/{REF_COMMIT}/light/p{{page}}.png'

CHROME = 'google-chrome'
VIEW_W, VIEW_H = 1080, 2160

# التطبيع (مكتوب صراحةً عشان النتيجة تتكرر):
#  - صورة المرجع فيها إطار/زخرفة مطبعة: بنقصّ ٥٪ من كل حافة قبل أي حساب.
#  - بنحوّل الاتنين لتدرّج رمادي، وبعدين mask حبر عند عتبة 200.
#  - بنقصّ كل صورة على حدود الحبر بتاعها.
#  - بنطبّع صورة تطبيقنا على مقاس قصاصة المرجع (بتحافظ على النسبة).
REF_INSET = 0.05
INK_THRESHOLD = 200
BAND_EDGE_TOL = 0.03   # ٣٪ من عرض الصفحة
BAND_Y_TOL = 0.02      # ٢٪ من ارتفاع الصفحة
IOU_WARN = 0.45


def fetch_ref(page, cache_dir):
    path = os.path.join(cache_dir, f'p{page}.png')
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        return path
    url = REF_URL.format(page=page)
    try:
        with urllib.request.urlopen(url, timeout=60) as res:
            data = res.read()
        if len(data) < 1000:
            return None
        with open(path, 'wb') as fh:
            fh.write(data)
        return path
    except Exception:
        return None


_SERVER = {'proc': None, 'port': None}


def start_server(www):
    if _SERVER['proc'] is not None:
        return _SERVER['port']
    sock = socket.socket()
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
    sock.close()
    proc = subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(port), '--directory', os.path.abspath(www)],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(1.2)
    _SERVER['proc'] = proc
    _SERVER['port'] = port
    return port


def render_ours(page, www, out_dir):
    path = os.path.join(out_dir, f'ours-{page}.png')
    if os.path.exists(path) and os.path.getsize(path) > 2000:
        return path
    port = start_server(www)
    url = f'http://127.0.0.1:{port}/index.html?tab=mushaf&page={page}&full=1&hud=0&paper=white'
    profile = os.path.join('/tmp/chrome-qcf-proof', f'p{page}')
    cmd = [
        CHROME, '--headless', '--disable-gpu', '--no-sandbox',
        f'--user-data-dir={profile}',
        f'--window-size={VIEW_W},{VIEW_H}',
        '--force-device-scale-factor=1',
        f'--screenshot={path}',
        '--virtual-time-budget=45000',
        url,
    ]
    for _ in range(2):
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
        if os.path.exists(path) and os.path.getsize(path) > 2000:
            break
    return path if os.path.exists(path) else None


def metrics(ours_path, ref_path):
    from PIL import Image
    import numpy as np

    ref = Image.open(ref_path).convert('L')
    w, h = ref.size
    ref = ref.crop((int(w * REF_INSET), int(h * REF_INSET), int(w * (1 - REF_INSET)), int(h * (1 - REF_INSET))))
    ours = Image.open(ours_path).convert('L')

    ref_m = np.asarray(ref) < INK_THRESHOLD
    ours_m = np.asarray(ours) < INK_THRESHOLD
    if not ref_m.any() or not ours_m.any():
        return {'error': 'no ink'}

    def bbox(mask):
        rows = np.where(mask.any(axis=1))[0]
        cols = np.where(mask.any(axis=0))[0]
        return rows[0], rows[-1], cols[0], cols[-1]

    r0, r1, c0, c1 = bbox(ref_m)
    ref_c = ref_m[r0:r1 + 1, c0:c1 + 1]
    o0, o1, x0, x1 = bbox(ours_m)
    ours_c = ours_m[o0:o1 + 1, x0:x1 + 1]

    # تطبيع المقاس
    ref_img = Image.fromarray((ref_c * 255).astype('uint8'))
    ours_img = Image.fromarray((ours_c * 255).astype('uint8')).resize(ref_img.size, Image.LANCZOS)
    ref_a = np.asarray(ref_img) > 127
    ours_a = np.asarray(ours_img) > 127
    inter = np.logical_and(ref_a, ours_a).sum()
    union = np.logical_or(ref_a, ours_a).sum()
    iou = float(inter) / float(union) if union else 0.0

    def bands(mask):
        rows = mask.sum(axis=1)
        thresh = max(1, rows.max() * 0.04)
        out = []
        start = None
        for y, v in enumerate(rows):
            if v > thresh and start is None:
                start = y
            elif v <= thresh and start is not None:
                if y - start >= 4:
                    seg = mask[start:y]
                    cols = np.where(seg.any(axis=0))[0]
                    out.append((start, y, cols[0], cols[-1]))
                start = None
        if start is not None and len(rows) - start >= 4:
            seg = mask[start:]
            cols = np.where(seg.any(axis=0))[0]
            out.append((start, len(rows), cols[0], cols[-1]))
        return out

    def merge(bs):
        if not bs:
            return bs
        heights = [b[1] - b[0] for b in bs]
        median = sorted(heights)[len(heights) // 2]
        merged = [list(bs[0])]
        for b in bs[1:]:
            gap = b[0] - merged[-1][1]
            if gap < max(2, median * 0.08):
                merged[-1][1] = b[1]
                merged[-1][2] = min(merged[-1][2], b[2])
                merged[-1][3] = max(merged[-1][3], b[3])
            else:
                merged.append(list(b))
        return [tuple(m) for m in merged]

    rb = merge(bands(ref_a))
    ob = merge(bands(ours_a))
    matched = 0
    problems = []
    if len(rb) != len(ob):
        problems.append(f'عدد السطور {len(ob)} بدل {len(rb)}')
    for i, (a, b) in enumerate(zip(rb, ob)):
        rh, rw = ref_a.shape
        ry = (a[0] + a[1]) / 2 / rh
        oy = (b[0] + b[1]) / 2 / rh
        left_diff = abs(a[2] - b[2]) / rw
        right_diff = abs(a[3] - b[3]) / rw
        if abs(ry - oy) <= BAND_Y_TOL and left_diff <= BAND_EDGE_TOL and right_diff <= BAND_EDGE_TOL:
            matched += 1
        else:
            problems.append(
                f'سطر {i + 1}: مكان {abs(ry - oy):.3f} حرف/يمين {left_diff:.3f}/{right_diff:.3f}'
            )

    band_ratio = matched / len(rb) if rb else 0.0
    status = 'pass'
    if len(rb) != len(ob):
        status = 'fail'
    elif band_ratio < 0.9:
        status = 'fail'
    elif iou < IOU_WARN:
        status = 'warn'
    return {
        'bands_ref': len(rb),
        'bands_ours': len(ob),
        'band_match': round(band_ratio, 4),
        'iou': round(iou, 4),
        'status': status,
        'problems': problems[:6],
    }


def one(page, www, out_dir, cache_dir):
    ref = fetch_ref(page, cache_dir)
    if not ref:
        return {'page': page, 'status': 'fail', 'error': 'المرجع مش موجود'}
    ours = render_ours(page, www, out_dir)
    if not ours:
        return {'page': page, 'status': 'fail', 'error': 'الصفحة مااترسمتش'}
    try:
        m = metrics(ours, ref)
    except Exception as exc:  # noqa: BLE001
        return {'page': page, 'status': 'fail', 'error': f'مقارنة: {exc}'}
    return {'page': page, **m}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--www')
    ap.add_argument('--from', dest='start', type=int, default=1)
    ap.add_argument('--to', dest='end', type=int, default=604)
    ap.add_argument('--out', default='/tmp/qcf4-render-proof.jsonl')
    ap.add_argument('--work', default='/tmp/qcf4-proof')
    ap.add_argument('--cache', default='/tmp/qcf4-ref')
    ap.add_argument('--jobs', type=int, default=4)
    ap.add_argument('--report')
    args = ap.parse_args()

    if args.report:
        rows = [json.loads(line) for line in open(args.report, encoding='utf-8') if line.strip()]
        rows.sort(key=lambda r: r['page'])
        passed = [r for r in rows if r.get('status') == 'pass']
        warned = [r for r in rows if r.get('status') == 'warn']
        failed = [r for r in rows if r.get('status') == 'fail']
        print(f'صفحات اتقارنت: {len(rows)}')
        print(f'سليمة: {len(passed)} · تحذير: {len(warned)} · فاشلة: {len(failed)}')
        for r in failed[:20]:
            print(f"  فشل {r['page']}: {r.get('error') or r.get('problems')}")
        for r in warned[:10]:
            print(f"  تحذير {r['page']}: iou={r.get('iou')} سطور={r.get('bands_ours')}/{r.get('bands_ref')}")
        return 0 if not failed else 1

    if not args.www:
        print('لازم --www', file=sys.stderr)
        return 2
    os.makedirs(args.work, exist_ok=True)
    os.makedirs(args.cache, exist_ok=True)
    pages = list(range(args.start, args.end + 1))
    done = set()
    if os.path.exists(args.out):
        for line in open(args.out, encoding='utf-8'):
            try:
                done.add(json.loads(line)['page'])
            except Exception:
                pass
    todo = [p for p in pages if p not in done]
    print(f'مطلوب {len(todo)} صفحة (خلص {len(done)})', flush=True)
    with open(args.out, 'a', encoding='utf-8') as out, ThreadPoolExecutor(max_workers=args.jobs) as pool:
        for i, result in enumerate(pool.map(lambda p: one(p, args.www, args.work, args.cache), todo), 1):
            out.write(json.dumps(result, ensure_ascii=False) + '\n')
            out.flush()
            if i % 20 == 0:
                print(f'  {i}/{len(todo)}', flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
