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
LINE_EDGE_TOL = 0.03   # طرف السطر: ٣٪ من عرض كتلة النص
BLOCK_W_TOL = 0.012    # عرض كتلة النص مقابل الطبعة: ١٫٢٪ من عرض الصفحة
LINE_Y_TOL = 0.02      # مكان السطر: ٢٪ من ارتفاع كتلة النص
BAND_Y_TOL = 0.02      # ٢٪ من ارتفاع الصفحة
IOU_WARN = 0.45
# فحص عرض الحبر المطلق: حبرنا مقابل حبر الطبعة على نفس الصفحة، نسبةً من عرض
# الصفحة، من غير أي تطبيع. التطبيع بيخفي فرق المقاس العام (٦٫٧٪ كان بيعدّي
# و٥٨٦ صفحة سليمة والنص طالع بره كتلة الطبعة)، وده الفحص اللي بيمسكه.
ABS_EXTENT_TOL = 0.01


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
    # سيرفر متعدد الخيوط: الافتراضي بيخدم طلب واحد في المرة، والتطبيق بيطلب
    # خطوط + بيانات الصفحة مع بعض، فالصفحات كانت بتستنى بعضها ثواني.
    serve = (
        'import functools, http.server, socketserver, sys\n'
        'handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[2])\n'
        'class S(socketserver.ThreadingTCPServer):\n'
        '    allow_reuse_address = True\n'
        '    daemon_threads = True\n'
        'S(("127.0.0.1", int(sys.argv[1])), handler).serve_forever()\n'
    )
    proc = subprocess.Popen(
        [sys.executable, '-c', serve, str(port), os.path.abspath(www)],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    # نستنى لحد ما السيرفر يرد فعلاً بدل تأخير ثابت.
    for _ in range(50):
        try:
            with socket.create_connection(('127.0.0.1', port), timeout=0.2):
                break
        except OSError:
            time.sleep(0.1)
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


def page_meta(page, www):
    import json
    path = os.path.join(www, 'qcf4', 'pages', f'{page:03d}.json')
    try:
        with open(path, encoding='utf-8') as fh:
            lines = json.load(fh)['lines']
    except Exception:
        return None, False, None
    # عدد رؤوس السور في الصفحة، مش True/False: في صفحات فيها سورتين أو تلاتة
    # (٥٨٧، ٥٩٥–٦٠٤) الطبعة بترسم شريط لكل سورة، والبوابة كانت بتشيل شريط واحد
    # بس فكانت بتقارن سطر نص بشريط.
    model = [len(l['words']) == 1 and l['words'][0].get('type') == 'surah_header' for l in lines]
    headers = sum(1 for m in model if m)
    text = len(model) - headers
    return text, headers, model


def data_lines(page, www):
    """عدد السطور المتوقَّع من بيانات الصفحة نفسها (المصدر اللي بنرسم منه)."""
    import json
    path = os.path.join(www, 'qcf4', 'pages', f'{page:03d}.json')
    try:
        with open(path, encoding='utf-8') as fh:
            lines = json.load(fh)['lines']
            text = [l for l in lines if not (len(l['words']) == 1 and l['words'][0].get('type') == 'surah_header')]
            return len(text)
    except Exception:
        return None


def metrics(ours_path, ref_path, expect_lines=None, has_header=False, model=None):
    """مقارنة صفحتنا بصور المرجع، سطر-بسطر.

    المقياس الأساسي (بيفصل pass/fail) هندسي: عدد السطور، مكان كل سطر رأسيًا،
    وطرفه الأيمن/الأيسر بعد تطبيع كل صفحة على كتلة نصها. ده بيمسك سطر ناقص أو
    زايد أو متزحزح أو مش ماكمل عرض الصفحة، وكمان خط غلط (بيغيّر امتداد السطر).

    المقياس المساعد (بيتسجل مش بيحكم): ارتباط بروفايل الحبر لكل سطر بعد تطبيع
    قصاصة السطر. بيقيس تشابه التوزيع/التباعد، مش هوية الحرف نفسه.
    """
    from PIL import Image
    import numpy as np

    # حبر النص بس: الطبعة فيها زخرفة ملوّنة (تيل/ذهبي) على أطراف الصفحة، ولو
    # أخدنا أي بكسل غامق بنقيس الزخرفة على إنها طرف السطر، فكل سطر في المرجع
    # بيطلع بعرض الصفحة كلها. بنشترط بكسل غامق وغير ملوّن (فرق أقصى قناة عن
    # أقلها صغير) عشان الزخرفة الملوّنة تخرج من القياس.
    def text_ink(img):
        rgb = np.asarray(img.convert('RGB')).astype('int16')
        gray = rgb.mean(axis=2)
        chroma = rgb.max(axis=2) - rgb.min(axis=2)
        return (gray < INK_THRESHOLD) & (chroma < 40)

    ref = Image.open(ref_path).convert('RGB')
    w, h = ref.size
    ref = ref.crop((int(w * REF_INSET), int(h * REF_INSET), int(w * (1 - REF_INSET)), int(h * (1 - REF_INSET))))
    ours = Image.open(ours_path).convert('RGB')
    # نصّ دقة الصور قبل القياس: ٥٤٠×١٠٨٠ كفاية لسماحية ٢–٣٪ وبتقلّل وقت
    # الحساب لأقل من الربع.
    def half(im):
        return im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.LANCZOS)
    ref = half(ref)
    ours = half(ours)

    # عرض الحبر المطلق على الصفحة كلها (مش على كتلة الحبر): بنقيس الصورة
    # الكاملة قبل أي قص أو تطبيع، لأن ده اللي بيقيس مقاس الكتلة نفسه.
    def abs_extent(img):
        # نسبة من عرض الصفحة، مش من عرض الصورة: صفحتنا بتترسم بنسبة الطبعة
        # (عرض = ارتفاع/٢) ومتمركزة، فالهامش الجانبي في الصورة مش من الصفحة.
        # نفس المعادلة بتطلع صفحة الطبعة كاملة (عرضها = ارتفاعها/٢).
        m = text_ink(half(img))
        if not m.any():
            return None
        H, W = m.shape
        page_w = min(W, H * 0.5)
        x0 = (W - page_w) / 2
        cols = np.where(m.any(axis=0))[0]
        return (cols[0] - x0) / page_w, (cols[-1] + 1 - x0) / page_w

    ref_abs = abs_extent(Image.open(ref_path).convert('RGB'))
    our_abs = abs_extent(Image.open(ours_path).convert('RGB'))

    ref_m = text_ink(ref)
    ours_m = text_ink(ours)
    if not ref_m.any() or not ours_m.any():
        return {'error': 'مفيش حبر'}

    # كتلة النص المطلقة: البوابة بتطبّع كل صفحة على كتلة نصها، فصفحة كلها
    # أضيق ١٠٪ من الطبعة كانت بتعدّي (القياس النسبي بيلغي الفرق العام). بنقيس
    # امتداد الحبر على الصفحة الكاملة من غير تطبيع، وده اللي بيحكم على عرض
    # الكتلة نفسه.
    def block_ext(img):
        m = text_ink(half(img))
        if not m.any():
            return None
        rr = np.where(m.any(axis=1))[0]
        cc = np.where(m.any(axis=0))[0]
        H, W = m.shape
        rows = m.sum(axis=1)
        th = max(1, rows.max() * 0.04)
        segs = []
        start = None
        for y, v in enumerate(rows):
            if v > th and start is None:
                start = y
            elif v <= th and start is not None:
                if y - start >= 3:
                    segs.append(y - start)
                start = None
        if start is not None:
            segs.append(len(rows) - start)
        lh = sorted(segs)[len(segs) // 2] / H if segs else None
        return {'l': round(cc[0] / W, 4), 'r': round((cc[-1] + 1) / W, 4),
                'w': round((cc[-1] + 1 - cc[0]) / W, 4),
                't': round(rr[0] / H, 4), 'b': round((rr[-1] + 1) / H, 4),
                'h': round((rr[-1] + 1 - rr[0]) / H, 4),
                'lh': (round(lh, 4) if lh else None)}
    ref_ext = block_ext(Image.open(ref_path).convert('RGB'))
    ours_ext = block_ext(Image.open(ours_path).convert('RGB'))

    def ink_bbox(mask):
        rows = np.where(mask.any(axis=1))[0]
        cols = np.where(mask.any(axis=0))[0]
        return rows[0], rows[-1] + 1, cols[0], cols[-1] + 1

    r0, r1, c0, c1 = ink_bbox(ref_m)
    ref_m = ref_m[r0:r1, c0:c1]
    o0, o1, x0, x1 = ink_bbox(ours_m)
    ours_m = ours_m[o0:o1, x0:x1]
    ours_m = np.asarray(
        Image.fromarray((ours_m * 255).astype('uint8')).resize(
            (ref_m.shape[1], ref_m.shape[0]), Image.LANCZOS
        )
    ) > 127

    def bands(mask, want=None):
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
        # الشظايا الصغيرة (نقط التشكيل) كانت بتتلزق بالسطر اللي جنبها وتوصل
        # سطرين في شريط واحد. بنشيلها الأول، وبعدها بندمج بمسافة أصغر.
        solid = [b for b in out if (b[1] - b[0]) >= median * 0.35]
        if not solid:
            return []
        heights = [b[1] - b[0] for b in solid]
        median = sorted(heights)[len(heights) // 2]
        merged = [solid[0]]
        for b in solid[1:]:
            if b[0] - merged[-1][1] < max(1, median * 0.05):
                merged[-1][1] = b[1]
            else:
                merged.append(b)
        # سطرين لازقين (المسافة بينهم مش بيضة خالص) بيطلعوا شريط واحد، والعدّ
        # بيقل سطر. بنقسّم أي شريط أطول من ١٫٦× الوسيط عند أقل نقطة في بروفايل
        # الصفوف في وسطه، وبانكرر لحد ما مفيش شريط طويل.
        base = median
        for _ in range(12):
            tall = [i for i, b in enumerate(merged) if b[1] - b[0] > base * 1.55]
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
            if cut - b[0] < 2 or b[1] - cut < 2:
                break
            merged[i:i + 1] = [[b[0], cut], [cut, b[1]]]
        if want:
            for _ in range(24):
                if len(merged) >= want:
                    break
                i = max(range(len(merged)), key=lambda k: merged[k][1] - merged[k][0])
                b = merged[i]
                h = b[1] - b[0]
                lo = b[0] + int(h * 0.28)
                hi = b[1] - int(h * 0.28)
                if hi <= lo:
                    break
                cut = lo + int(np.argmin(rows[lo:hi]))
                if cut <= b[0] or cut >= b[1]:
                    break
                merged[i:i + 1] = [[b[0], cut], [cut, b[1]]]
        return merged

    target_rows = len(model) if model else None
    rb = bands(ref_m, target_rows)
    ob = bands(ours_m, target_rows)
    problems = []
    # العدّ من البيانات (المصدر اللي بنرسم منه)، مش من بكسلات المرجع:
    # عدّ البكسلات بيقسّم سطر الطبعة الواحد لشريطين لما الفراغ بينهم صغير.
    want = expect_lines if expect_lines else len(rb)
    # بنقارن سطور النص بس، من تحت لفوق: شريط رأس السورة زخرفة مش سطر نص،
    # وبيطلع أكتر من شريط حبر (خط فوق + الاسم + خط تحت).
    def fill_bands(bs, mask, target):
        if not target or len(bs) >= target:
            return bs
        bs = [list(b) for b in bs]
        rows = mask.sum(axis=1)
        for _ in range(20):
            if len(bs) >= target:
                break
            i = max(range(len(bs)), key=lambda k: bs[k][1] - bs[k][0])
            b = bs[i]
            h = b[1] - b[0]
            lo = b[0] + int(h * 0.3)
            hi = b[1] - int(h * 0.3)
            if hi <= lo:
                break
            cut = lo + int(np.argmin(rows[lo:hi]))
            if cut <= b[0] or cut >= b[1]:
                break
            bs[i:i + 1] = [[b[0], cut], [cut, b[1]]]
        return bs
    if want and want < 12:
        ob = fill_bands(ob, ours_m, want)
        rb = fill_bands(rb, ref_m, want)
    if want and len(ob) > want:
        ob = ob[-want:]
    n_hdr = int(has_header or 0)
    used_model = False
    if model and len(rb) == len(model) and len(ob) == len(model):
        rb = [b for b, isb in zip(rb, model) if not isb]
        ob = [b for b, isb in zip(ob, model) if not isb]
        used_model = True
    if not used_model and n_hdr and len(rb) > n_hdr:
        rb = rb[n_hdr:]
    if len(ob) != want:
        problems.append(f'عدد السطور {len(ob)} بدل {want}')

    def line_info(mask, band):
        seg = mask[band[0]:band[1]]
        cols = np.where(seg.any(axis=0))[0]
        if len(cols) == 0:
            return None
        seg = seg[:, cols[0]:cols[-1] + 1]
        prof = seg.sum(axis=0).astype('float64')
        norm = np.linalg.norm(prof)
        return {
            'profile': prof / norm if norm else None,
            'left': cols[0] / mask.shape[1],
            'right': cols[-1] / mask.shape[1],
            'center': (band[0] + band[1]) / 2 / mask.shape[0],
        }

    # المطابقة بمكان السطر مش بترتيبه: عدّ البكسلات في المرجع ساعات بيقسّم
    # سطر الطبعة الواحد لشريطين، فالمطابقة بالترتيب بتزحلق كل السطور بعده.
    # بنمشي على سطورنا وندوّر لكل واحد على أقرب شريط في المرجع جوّه نصف كبسة.
    ref_info = [line_info(ref_m, b) for b in rb]
    pitches = [rb[k + 1][0] - rb[k][0] for k in range(len(rb) - 1)]
    pitch = (sum(pitches) / len(pitches) / ref_m.shape[0]) if pitches else 0.05
    placed = 0
    cors = []
    for i, ob_i in enumerate(ob):
        o = line_info(ours_m, ob_i)
        if not o:
            continue
        best = None
        best_dy = 1e9
        for r in ref_info:
            if not r:
                continue
            dy = abs(o['center'] - r['center'])
            if dy < best_dy:
                best_dy = dy
                best = r
        if not best or best_dy > max(0.02, pitch * 0.5):
            problems.append(f'سطر {i + 1}: مفيش سطر مقابل (أقرب فرق {best_dy:.3f})')
            continue
        r = best
        ok = (
            abs(r['left'] - o['left']) <= LINE_EDGE_TOL
            and abs(r['right'] - o['right']) <= LINE_EDGE_TOL
            and best_dy <= LINE_Y_TOL
        )
        if ok:
            placed += 1
        else:
            problems.append(
                f"سطر {i + 1}: طرف {abs(r['left'] - o['left']):.3f}/{abs(r['right'] - o['right']):.3f} "
                f"مكان {best_dy:.3f}"
            )
        if r['profile'] is not None and o['profile'] is not None and len(r['profile']) == len(o['profile']):
            cors.append(float(np.corrcoef(r['profile'], o['profile'])[0, 1]))

    placed_ratio = placed / len(ob) if ob else 0.0
    mean_cor = float(np.mean(cors)) if cors else 0.0
    # معيار بديل (مسجّل جانب القديم، مش بدله): عدد السطور مطابق + كل سطر في
    # مكانه الرأسي + سطورنا كلها بنفس العرض (سطور الطبعة مكتملة العرض).
    o_lines = [x for x in (line_info(ours_m, b) for b in ob) if x]
    edge_spread = None
    if len(o_lines) >= 3:
        lefts = [x['left'] for x in o_lines]
        rights = [x['right'] for x in o_lines]
        edge_spread = max(max(lefts) - min(lefts), max(rights) - min(rights))
    # مقاس الحرف نفسه: وسيط ارتفاع شريط الحبر للسطر عندنا مقابل الطبعة.
    # البوابة كانت بتقارن أطراف السطر وبس، فصفحة بخط ثلث مقاس الطبعة وممدودة
    # بفراغات كانت بتعدّي. الرقم ده بيقيس الحرف مش عرض السطر.
    def median_band_h(bs, mask):
        hs = sorted((b[1] - b[0]) / mask.shape[0] for b in bs)
        return hs[len(hs) // 2] if hs else None
    ref_h = median_band_h(rb, ref_m)
    our_h = median_band_h(ob, ours_m)
    type_ratio = round(our_h / ref_h, 3) if (ref_h and our_h) else None
    count_ok = (len(ob) == want) if want else True
    y_ok = True
    for x in o_lines:
        dy = min((abs(x['center'] - r['center']) for r in ref_info if r), default=9)
        if dy > LINE_Y_TOL:
            y_ok = False
            break
    if not o_lines:
        y_ok = False
    status_strict = 'pass' if (count_ok and y_ok and edge_spread is not None and edge_spread <= 0.01) else 'fail'
    status = 'pass'
    if placed_ratio < 1.0 or not ob:
        status = 'fail'
    abs_dl = abs_dr = None
    if ref_abs and our_abs:
        abs_dl = round(our_abs[0] - ref_abs[0], 4)
        abs_dr = round(our_abs[1] - ref_abs[1], 4)
    status_abs = ('pass' if (abs_dl is not None and abs(abs_dl) <= ABS_EXTENT_TOL
                             and abs(abs_dr) <= ABS_EXTENT_TOL) else 'fail')
    if status_abs == 'fail':
        status = 'fail'
        problems.append(
            f'عرض الحبر: طرف {abs_dl:+.4f}/{abs_dr:+.4f} '
            f'(الطبعة {ref_abs[0]:.4f}-{ref_abs[1]:.4f})' if abs_dl is not None
            else 'عرض الحبر: مفيش حبر')
    block_dw = None
    if ref_ext and ours_ext:
        block_dw = round(ours_ext['w'] - ref_ext['w'], 4)
    if os.environ.get('QCF_DUMP'):
        print(f'== dump ref_rows={len(rb)} our_rows={len(ob)} want={want} hdr={n_hdr} model={bool(model)}')
        for k, b in enumerate(rb):
            li = line_info(ref_m, b)
            if li:
                print('   ref %2d  y %.4f  x %.4f-%.4f' % (k, li['center'], li['left'], li['right']))
        for k, b in enumerate(ob):
            li = line_info(ours_m, b)
            if li:
                print('   our %2d  y %.4f  x %.4f-%.4f' % (k, li['center'], li['left'], li['right']))
    status_block = 'pass' if (block_dw is not None and abs(block_dw) <= BLOCK_W_TOL) else 'fail'
    lineh_ratio = None
    if ref_ext and ours_ext and ref_ext.get('lh') and ours_ext.get('lh'):
        lineh_ratio = round(ours_ext['lh'] / ref_ext['lh'], 3)
    return {
        'block_ref': ref_ext,
        'block_ours': ours_ext,
        'block_dw': block_dw,
        'lineh_ratio': lineh_ratio,
        'status_block': status_block,
        'bands_ref': len(rb),
        'bands_ours': len(ob),
        'lines_placed': round(placed_ratio, 4),
        'shape_corr': round(mean_cor, 4),
        'status': status,
        'type_ratio': type_ratio,
        'line_h_ref': round(ref_h, 4) if ref_h else None,
        'line_h_ours': round(our_h, 4) if our_h else None,
        'status_strict': status_strict,
        'abs_dl': abs_dl,
        'abs_dr': abs_dr,
        'status_abs': status_abs,
        'ink_ref': [round(ref_abs[0], 4), round(ref_abs[1], 4)] if ref_abs else None,
        'ink_ours': [round(our_abs[0], 4), round(our_abs[1], 4)] if our_abs else None,
        'edge_spread': (round(edge_spread, 4) if edge_spread is not None else None),
        'count_ok': bool(count_ok),
        'y_ok': bool(y_ok),
        'problems': problems[:6],
    }


def cdp_session(www):
    """جلسة Chrome واحدة بتخدم كل الصفحات — أسرع بكتير من تشغيل Chrome لكل صفحة."""
    import base64
    import json as jsonlib
    import websocket  # websocket-client

    port = start_server(www)
    dbg = 9223
    chrome = subprocess.Popen(
        # --single-process/--no-zygote/--disable-dev-shm-usage: البيئة ذاكرتها
        # ضيقة جدًا (٨٠-١٨٠ ميجا متاحة) وكروم العادي بيفشل يفتح خالص.
        [CHROME, '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
         '--disable-dev-shm-usage',
         f'--remote-debugging-port={dbg}', f'--window-size={VIEW_W},{VIEW_H}',
         '--force-device-scale-factor=1', '--user-data-dir=/tmp/chrome-qcf-cdp', 'about:blank'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    for _ in range(8):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{dbg}/json/version', timeout=1) as res:
                jsonlib.load(res)
            break
        except Exception:
            time.sleep(0.25)
    target = None
    for _ in range(20):
        with urllib.request.urlopen(f'http://127.0.0.1:{dbg}/json/list', timeout=5) as res:
            items = jsonlib.load(res)
        for item in items:
            if item.get('type') == 'page':
                target = item
                break
        if target:
            break
        time.sleep(0.3)
    if not target:
        raise RuntimeError('مفيش صفحة في Chrome')
    ws = websocket.create_connection(target['webSocketDebuggerUrl'], timeout=60)
    counter = {'id': 0}

    def call(method, params=None):
        counter['id'] += 1
        ws.send(jsonlib.dumps({'id': counter['id'], 'method': method, 'params': params or {}}))
        while True:
            msg = jsonlib.loads(ws.recv())
            if msg.get('id') == counter['id']:
                return msg.get('result', {})

    call('Page.enable')
    call('Runtime.enable')

    def shot(page, out_dir):
        t_start = time.time()
        path = os.path.join(out_dir, f'ours-{page}.png')
        if os.path.exists(path) and os.path.getsize(path) > 40000:
            return path
        call('Page.navigate', {'url': f'http://127.0.0.1:{port}/index.html?tab=mushaf&page={page}&full=1&hud=0&paper=white'})
        for _ in range(60):
            res = call('Runtime.evaluate', {'expression': "!!document.querySelector('.qcf-line')", 'returnByValue': True})
            if res.get('result', {}).get('value'):
                break
            time.sleep(0.2)
        # استقرار الخطوط قبل أي قياس: البوابة كانت بتقيس صفحة والخط لسه
        # بيتبدّل، فتطلع نتيجة مختلفة في كل تشغيل. بنستنى document.fonts.ready
        # وبعدها نتأكد إن كل وجه مستخدم على الصفحة حالته loaded.
        font_expr = """(async () => {
          if (!document.fonts) return 'nofonts';
          await document.fonts.ready;
          let loading = 0, loaded = 0;
          document.fonts.forEach((f) => {
            if (f.status === 'loading') loading += 1;
            else if (f.status === 'loaded') loaded += 1;
          });
          return document.fonts.status + ':' + loading + ':' + loaded;
        })()"""
        for _ in range(20):
            res = call('Runtime.evaluate', {'expression': font_expr,
                                            'awaitPromise': True, 'returnByValue': True})
            state = res.get('result', {}).get('value') or ''
            if state == 'nofonts' or state.startswith('loaded:0:'):
                break
            time.sleep(0.1)
        # التصوير بعد ما الرسم يستقر فعلاً. القياس من بره الصفحة (بايثون) مش
        # بـ setTimeout جوه الصفحة: كروم بيبطّئ مؤقتات التاب المخفي لثانية،
        # فالحلقة الداخلية كانت بتاخد ٢٥ ثانية للصفحة.
        sig_expr = """JSON.stringify((() => {
          const frame = document.querySelector('.qcf-frame')
          if (!frame) return null
          const r = frame.getBoundingClientRect()
          const lines = Array.from(frame.querySelectorAll('.qcf-line'))
          return [Math.round(r.width), Math.round(r.height),
                  lines.map((l) => Math.round(l.getBoundingClientRect().top)).join(',')]
        })())"""
        last = None
        same = 0
        for _ in range(8):
            res = call('Runtime.evaluate', {'expression': sig_expr, 'returnByValue': True})
            sig = res.get('result', {}).get('value')
            if sig and sig == last:
                same += 1
                if same >= 2:
                    break
            else:
                same = 0
                last = sig
            time.sleep(0.06)
        time.sleep(0.05)
        t_settle = time.time() - t_start
        # البكسلات نفسها هي اللي بنقيسها، فبنقبل صورة بس لما صورتين ورا
        # بعض يطلعوا متطابقين بالبايت. لو لسه في حاجة بترسم (حبر بيتكوّن،
        # خط بيتبدّل) بنستنى ونصوّر تاني بدل ما نسجّل صدفة.
        # صورة صغيرة (٢٥٪) للمقارنة بس: كفاية نعرف إن البكسلات ثبتت، وأرخص
        # بكتير من تصوير كامل كل مرة.
        small_clip = {'x': 0, 'y': 0, 'width': VIEW_W, 'height': VIEW_H, 'scale': 0.25}
        prev = None
        stable = False
        for _ in range(6):
            cur = call('Page.captureScreenshot', {'format': 'png', 'clip': small_clip}).get('data')
            if cur and cur == prev:
                stable = True
                break
            prev = cur
            time.sleep(0.08)
        data = call('Page.captureScreenshot', {'format': 'png'})
        if not data.get('data'):
            return None
        with open(path, 'wb') as fh:
            fh.write(base64.b64decode(data['data']))
        if not stable:
            print(f'  page {page}: ⚠ الصورة مش مستقرة', flush=True)
        print(f'  page {page}: settle {t_settle:.2f}s total {time.time()-t_start:.2f}s', flush=True)
        return path if os.path.getsize(path) > 40000 else None

    def close():
        try:
            ws.close()
        except Exception:
            pass
        chrome.terminate()

    return shot, close


def one(page, www, out_dir, cache_dir):
    ref = fetch_ref(page, cache_dir)
    if not ref:
        return {'page': page, 'status': 'fail', 'error': 'المرجع مش موجود'}
    ours = render_ours(page, www, out_dir)
    if not ours:
        return {'page': page, 'status': 'fail', 'error': 'الصفحة مااترسمتش'}
    try:
        want, hdr, model = page_meta(page, www)
        m = metrics(ours, ref, want, hdr, model)
    except Exception as exc:  # noqa: BLE001
        return {'page': page, 'status': 'fail', 'error': f'مقارنة: {exc}'}
    # صفحة فاضية (مفيش حبر) معناها إن الرندر مالحقش، مش إن الصفحة غلط. بنمسح
    # الصورة ونعيد الرندر مرة واحدة قبل ما نسجّل فشل.
    if m.get('error') == 'مفيش حبر':
        try:
            os.remove(ours)
        except OSError:
            pass
        ours = render_ours(page, www, out_dir)
        if ours:
            try:
                m = metrics(ours, ref, want, hdr, model)
            except Exception:  # noqa: BLE001
                pass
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
    ap.add_argument('--pages')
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
        if rows:
            cors = [r['shape_corr'] for r in rows if 'shape_corr' in r]
            if cors:
                cors_sorted = sorted(cors)
                print(f"تشابه الشكل: متوسط {sum(cors)/len(cors):.3f} · أدنى {cors_sorted[0]:.3f} · "
                      f"وسيط {cors_sorted[len(cors_sorted)//2]:.3f}")
        return 0 if not failed else 1

    if not args.www:
        print('لازم --www', file=sys.stderr)
        return 2
    os.makedirs(args.work, exist_ok=True)
    os.makedirs(args.cache, exist_ok=True)
    pages = ([int(x) for x in args.pages.split(',') if x.strip()]
             if args.pages else list(range(args.start, args.end + 1)))
    done = set()
    if os.path.exists(args.out):
        for line in open(args.out, encoding='utf-8'):
            try:
                done.add(json.loads(line)['page'])
            except Exception:
                pass
    todo = [p for p in pages if p not in done]
    print(f'مطلوب {len(todo)} صفحة (خلص {len(done)})', flush=True)
    shot, close = cdp_session(args.www)
    try:
        with open(args.out, 'a', encoding='utf-8') as out:
            for i, page in enumerate(todo, 1):
                ref = fetch_ref(page, args.cache)
                if not ref:
                    result = {'page': page, 'status': 'fail', 'error': 'المرجع مش موجود'}
                else:
                    ours = shot(page, args.work)
                    if not ours:
                        result = {'page': page, 'status': 'fail', 'error': 'الصفحة مااترسمتش'}
                    else:
                        try:
                            _w, _h, _m = page_meta(page, args.www)
                            result = {'page': page, **metrics(ours, ref, _w, _h, _m)}
                            # صفحة فاضية معناها إن الرندر مالحقش، مش إن الصفحة
                            # غلط: بنمسح الصورة ونعيد الرندر مرة واحدة.
                            if result.get('error') == 'مفيش حبر':
                                try:
                                    os.remove(ours)
                                except OSError:
                                    pass
                                ours = shot(page, args.work)
                                if ours:
                                    result = {'page': page, **metrics(ours, ref, _w, _h, _m)}
                        except Exception as exc:  # noqa: BLE001
                            result = {'page': page, 'status': 'fail', 'error': f'مقارنة: {exc}'}
                out.write(json.dumps(result, ensure_ascii=False) + '\n')
                out.flush()
                if i % 20 == 0:
                    print(f'  {i}/{len(todo)}', flush=True)
    finally:
        close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
