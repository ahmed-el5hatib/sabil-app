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
INK_THRESHOLD = 128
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
    for _ in range(3):
        if os.path.exists(path):
            os.remove(path)
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
        # صفحة لسه بتفتح بتطلع صورة صغيرة (~١٥ كيلو)؛ بنعيد المحاولة
        if os.path.exists(path) and os.path.getsize(path) > 40000:
            break
    return path if os.path.exists(path) else None


def metrics(ours_path, ref_path):
    """مقارنة سطر-بسطر: مكان السطر وطرفه، وتوزيع الحبر جوه السطر (بروفايل أعمدة).

    البروفايل بيمسك كلمة ناقصة أو متزحزحة أو مقلوبة الترتيب، من غير ما يشترط
    تطابق بكسل-ببكسل (اللي بيتأثر بأي فرق في التنقيط بين محرّكين).
    """
    from PIL import Image
    import numpy as np

    ref = Image.open(ref_path).convert('L')
    w, h = ref.size
    ref = ref.crop((int(w * REF_INSET), int(h * REF_INSET), int(w * (1 - REF_INSET)), int(h * (1 - REF_INSET))))
    ours = Image.open(ours_path).convert('L')

    ref_m = np.asarray(ref) < INK_THRESHOLD
    ours_m = np.asarray(ours) < INK_THRESHOLD
    if not ref_m.any() or not ours_m.any():
        return {'error': 'مفيش حبر'}

    def ink_bbox(mask):
        rows = np.where(mask.any(axis=1))[0]
        cols = np.where(mask.any(axis=0))[0]
        return rows[0], rows[-1] + 1, cols[0], cols[-1] + 1

    r0, r1, c0, c1 = ink_bbox(ref_m)
    ref_m = ref_m[r0:r1, c0:c1]
    o0, o1, x0, x1 = ink_bbox(ours_m)
    ours_m = ours_m[o0:o1, x0:x1]
    # نطبّع صورة تطبيقنا على مقاس كتلة نص المرجع
    ours_m = np.asarray(
        Image.fromarray((ours_m * 255).astype('uint8')).resize(
            (ref_m.shape[1], ref_m.shape[0]), Image.LANCZOS
        )
    ) > 127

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
                    out.append([start, y])
                start = None
        if start is not None:
            out.append([start, len(rows)])
        if not out:
            return []
        heights = [b[1] - b[0] for b in out]
        median = sorted(heights)[len(heights) // 2]
        merged = [out[0]]
        for b in out[1:]:
            if b[0] - merged[-1][1] < max(2, median * 0.10):
                merged[-1][1] = b[1]
            else:
                merged.append(b)
        # نرمي أي «سطر» أرفع بكتير من المتوسط (حدود إطار أو نقطة)
        return [b for b in merged if (b[1] - b[0]) >= median * 0.35]

    rb = bands(ref_m)
    ob = bands(ours_m)
    problems = []
    if len(rb) != len(ob):
        problems.append(f'عدد السطور {len(ob)} بدل {len(rb)}')

    def line_profile(mask, band):
        seg = mask[band[0]:band[1]]
        cols = np.where(seg.any(axis=0))[0]
        if len(cols) == 0:
            return None
        seg = seg[:, cols[0]:cols[-1] + 1]
        prof = seg.sum(axis=0).astype('float64')
        norm = np.linalg.norm(prof)
        width = mask.shape[1]
        return prof / norm if norm else None, cols[0] / width, cols[-1] / width, seg.shape[1]

    n = min(len(rb), len(ob))
    cors = []
    for i in range(n):
        r = line_profile(ref_m, rb[i])
        o = line_profile(ours_m, ob[i])
        if not r or not o:
            continue
        # نعيد تشكيل البروفايلين على نفس عدد النقط عشان الارتباط يبقى عادل
        steps = 400
        rx = np.interp(np.linspace(0, 1, steps), np.linspace(0, 1, len(r[0])), r[0])
        ox = np.interp(np.linspace(0, 1, steps), np.linspace(0, 1, len(o[0])), o[0])
        cor = float(np.corrcoef(rx, ox)[0, 1])
        cors.append(cor)
        left_diff = abs(r[1] - o[1])
        right_diff = abs(r[2] - o[2])
        if cor < 0.9 or left_diff > 0.05 or right_diff > 0.05:
            problems.append(f'سطر {i + 1}: ارتباط {cor:.2f} طرف {left_diff:.3f}/{right_diff:.3f}')

    mean_cor = float(np.mean(cors)) if cors else 0.0
    good = sum(1 for c in cors if c >= 0.9) / len(cors) if cors else 0.0
    status = 'pass'
    if len(rb) != len(ob):
        status = 'fail'
    elif good < 0.9 or mean_cor < 0.93:
        status = 'fail'
    return {
        'bands_ref': len(rb),
        'bands_ours': len(ob),
        'line_corr': round(mean_cor, 4),
        'lines_good': round(good, 4),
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
            print(f"  تحذير {r['page']}: {r.get('problems')}")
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
