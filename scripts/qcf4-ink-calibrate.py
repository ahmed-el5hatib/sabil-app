#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""حلقة معايرة الحبر لمصحف QCF4 — قياس من البكسلات، مش تقدير من جوه التطبيق.

البوابة (`qcf4-render-proof.py`) بترسم الصفحة وبتقول سليمة/فاشلة. الأداة دي
بتعمل نفس الرسم ونفس القياس بالظبط (نفس التطبيع، نفس تقطيع الشرائط، نفس
المطابقة)، بس بدل الحكم بتطلّع الرقم: لكل سطر، قد إيه حبرنا بعيد عن حبر
الطبعة، وعرضه، ومقاس حرفه. وبعدين بتكتب التصحيح في ملف بيانات التطبيق
بيقراه وقت التشغيل (`qcf4/inkfix.json`) — فالتطبيق بيستهلك قياس، مش تخمين.

الفكرة: الخطوة بتتكرر. كل لفة بترسم بالتصحيح الحالي، بتقيس من جديد، وبتحدّث
التصحيح بالفرق المتبقي. الفرق بيصغر كل لفة، وبنقف لما الصفحة تعدّي البوابة
وكل سطر يبقى جوه التجاوز.

الاستخدام:
  python3 scripts/qcf4-ink-calibrate.py --www ../www --pages 294,299 --iters 3
  python3 scripts/qcf4-ink-calibrate.py --www ../www --from 1 --to 604 --iters 1
  python3 scripts/qcf4-ink-calibrate.py --www ../www --pages 294 --probe
"""
import argparse
import importlib.util
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

import subprocess
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent


def load_gate():
    spec = importlib.util.spec_from_file_location('qcf4_gate', HERE / 'qcf4-render-proof.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


GATE = load_gate()
INK = GATE.INK_THRESHOLD
REF_INSET = GATE.REF_INSET
LINE_EDGE_TOL = GATE.LINE_EDGE_TOL
LINE_Y_TOL = GATE.LINE_Y_TOL
VIEW_W, VIEW_H = GATE.VIEW_W, GATE.VIEW_H


# --------------------------------------------------------------------------
# نفس قياس البوابة بالحرف: حبر النص، التطبيع، تقطيع الشرائط، حدود السطر.
# أي اختلاف هنا بيخلّي الأرقام مش من نفس المقياس اللي بيحكم.
# --------------------------------------------------------------------------
def text_ink(img):
    rgb = np.asarray(img.convert('RGB')).astype('int16')
    gray = rgb.mean(axis=2)
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    return (gray < INK) & (chroma < 40)


def half(im):
    return im.resize((max(1, im.width // 2), max(1, im.height // 2)), Image.LANCZOS)


def ink_bbox(mask):
    rows = np.where(mask.any(axis=1))[0]
    cols = np.where(mask.any(axis=0))[0]
    return rows[0], rows[-1] + 1, cols[0], cols[-1] + 1


def bands(mask, want=None):
    """تقطيع شرائط الحبر — منقولة حرفيًا من البوابة."""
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


def line_info(mask, band):
    seg = mask[band[0]:band[1]]
    cols = np.where(seg.any(axis=0))[0]
    if len(cols) == 0:
        return None
    seg = seg[:, cols[0]:cols[-1] + 1]
    return {
        'left': cols[0] / mask.shape[1],
        'right': cols[-1] / mask.shape[1],
        'center': (band[0] + band[1]) / 2 / mask.shape[0],
        'height': (band[1] - band[0]) / mask.shape[0],
        'px': (band[1] - band[0]),
    }


def measure(ours_path, ref_path, want, model, n_hdr):
    """نفس تطبيع البوابة، بس بيرجّع جدول لكل سطر بدل حكم.

    كل الصور بتتطبع على كتلة حبر الطبعة: قصاصة المرجع بعد ٥٪ من كل حافة،
    تحويل رمادي، mask حبر عند ٢٠٠، قص على حدود الحبر، وتصغير صورتنا على مقاس
    قصاصة المرجع. الإحداثيات الناتجة كلها نسبة من كتلة الحبر (زي البوابة).
    """
    ref = Image.open(ref_path).convert('RGB')
    w, h = ref.size
    ref = ref.crop((int(w * REF_INSET), int(h * REF_INSET),
                    int(w * (1 - REF_INSET)), int(h * (1 - REF_INSET))))
    ours = Image.open(ours_path).convert('RGB')
    ref_h_img = half(ref)
    ours_h_img = half(ours)
    ref_m = text_ink(ref_h_img)
    ours_m = text_ink(ours_h_img)
    if not ref_m.any() or not ours_m.any():
        return {'error': 'مفيش حبر'}

    r0, r1, c0, c1 = ink_bbox(ref_m)
    ref_mc = ref_m[r0:r1, c0:c1]
    o0, o1, x0, x1 = ink_bbox(ours_m)
    ours_mc = ours_m[o0:o1, x0:x1]
    # كتلة حبرنا في بكسلات الصورة الكاملة (الـmask نص المقاس).
    ours_ink_px = {'x0': x0 * 2, 'x1': x1 * 2, 'y0': o0 * 2, 'y1': o1 * 2,
                   'w': (x1 - x0) * 2, 'h': (o1 - o0) * 2}
    ref_ink_px = {'w': (c1 - c0) * 2, 'h': (r1 - r0) * 2}

    ours_n = np.asarray(
        Image.fromarray((ours_mc * 255).astype('uint8')).resize(
            (ref_mc.shape[1], ref_mc.shape[0]), Image.LANCZOS)) > 127

    rb = bands(ref_mc, want)
    ob = bands(ours_n, want)
    if want and want < 12:
        ob = fill_bands(ob, ours_n, want)
        rb = fill_bands(rb, ref_mc, want)
    if want and len(ob) > want:
        ob = ob[-want:]
    used_model = False
    if model and len(rb) == len(model) and len(ob) == len(model):
        rb = [b for b, isb in zip(rb, model) if not isb]
        ob = [b for b, isb in zip(ob, model) if not isb]
        used_model = True
    if not used_model and n_hdr and len(rb) > n_hdr:
        rb = rb[n_hdr:]

    ref_info = [line_info(ref_mc, b) for b in rb]
    pitches = [rb[k + 1][0] - rb[k][0] for k in range(len(rb) - 1)]
    pitch = (sum(pitches) / len(pitches) / ref_mc.shape[0]) if pitches else 0.05
    table = []
    for i, ob_i in enumerate(ob):
        o = line_info(ours_n, ob_i)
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
            table.append({'i': i, 'matched': False, 'dy': round(best_dy, 4), 'ours': o})
            continue
        ok = (abs(best['left'] - o['left']) <= LINE_EDGE_TOL
              and abs(best['right'] - o['right']) <= LINE_EDGE_TOL
              and best_dy <= LINE_Y_TOL)
        table.append({'i': i, 'matched': True, 'ok': ok,
                      'dl': round(o['left'] - best['left'], 4),
                      'dr': round(o['right'] - best['right'], 4),
                      'dy': round(o['center'] - best['center'], 4),
                      'h_ratio': round(best['height'] / o['height'], 3) if o['height'] else None,
                      'ours': o, 'ref': best})
    return {
        'table': table,
        'used_model': used_model,
        'want': want,
        'bands_ours': len(ob),
        'bands_ref': len(rb),
        'ours_ink_px': ours_ink_px,
        'ref_ink_px': ref_ink_px,
        'ok': all(t.get('ok') for t in table) and len(table) == (want or len(table)),
    }


# --------------------------------------------------------------------------
# الرسم: نفس مسار البوابة (نفس الرابط، نفس الانتظار، نفس شرط الاستقرار)،
# وبيقرأ كمان هندسة الصندوق عشان التحويل من بكسلات الصورة لنِسَب الصفحة.
# --------------------------------------------------------------------------
class Session:
    def __init__(self, www, profile='/tmp/chrome-ink-cal', port=9337):
        import websocket
        self.ws_mod = websocket
        self.www = www
        self.port = GATE.start_server(www)
        self.dbg = port
        self.chrome = __import__('subprocess').Popen(
            [GATE.CHROME, '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
             '--disable-dev-shm-usage', f'--remote-debugging-port={port}',
             f'--window-size={VIEW_W},{VIEW_H}', '--force-device-scale-factor=1',
             f'--user-data-dir={profile}', 'about:blank'],
            stdout=__import__('subprocess').DEVNULL, stderr=__import__('subprocess').DEVNULL)
        target = None
        for _ in range(40):
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=2) as res:
                    items = json.load(res)
                pages = [i for i in items if i.get('type') == 'page']
                if pages:
                    target = pages[0]
                    break
            except Exception:
                pass
            time.sleep(0.25)
        if not target:
            raise RuntimeError('مفيش صفحة في Chrome')
        self.ws = websocket.create_connection(target['webSocketDebuggerUrl'], timeout=90)
        self.n = 0
        self.call('Page.enable')
        self.call('Runtime.enable')

    def call(self, method, params=None):
        self.n += 1
        self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get('id') == self.n:
                return msg.get('result', {})

    def render(self, page, out_dir, fresh=False):
        path = os.path.join(out_dir, f'ours-{page}.png')
        if fresh and os.path.exists(path):
            os.remove(path)
        if os.path.exists(path) and os.path.getsize(path) > 40000:
            return path, None
        self.call('Page.navigate', {'url': (
            f'http://127.0.0.1:{self.port}/index.html'
            f'?tab=mushaf&page={page}&full=1&hud=0&paper=white')})
        for _ in range(60):
            res = self.call('Runtime.evaluate', {'expression': "!!document.querySelector('.qcf-line')",
                                                 'returnByValue': True})
            if res.get('result', {}).get('value'):
                break
            time.sleep(0.2)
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
            res = self.call('Runtime.evaluate', {'expression': font_expr, 'awaitPromise': True,
                                                 'returnByValue': True})
            state = res.get('result', {}).get('value') or ''
            if state == 'nofonts' or state.startswith('loaded:0:'):
                break
            time.sleep(0.1)
        sig_expr = """JSON.stringify((() => {
          const frame = page.querySelector('.qcf-frame')
          if (!frame) return null
          const r = frame.getBoundingClientRect()
          const lines = Array.from(frame.querySelectorAll('.qcf-line'))
          return [Math.round(r.width), Math.round(r.height),
                  lines.map((l) => Math.round(l.getBoundingClientRect().top)).join(',')]
        })())"""
        last = None
        same = 0
        for _ in range(8):
            res = self.call('Runtime.evaluate', {'expression': sig_expr, 'returnByValue': True})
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
        small = {'x': 0, 'y': 0, 'width': VIEW_W, 'height': VIEW_H, 'scale': 0.25}
        prev = None
        for _ in range(6):
            cur = self.call('Page.captureScreenshot', {'format': 'png', 'clip': small}).get('data')
            if cur and cur == prev:
                break
            prev = cur
            time.sleep(0.08)
        diag = self.diagnostics()
        import base64
        data = self.call('Page.captureScreenshot', {'format': 'png'})
        if not data.get('data'):
            return None, diag
        with open(path, 'wb') as fh:
            fh.write(base64.b64decode(data['data']))
        return (path if os.path.getsize(path) > 40000 else None), diag

    def diagnostics(self):
        expr = r"""JSON.stringify((() => {
          const page = document.querySelector('.qcf-page')
          if (!page) return {err: 'no page'}
          const r = page.getBoundingClientRect()
          const cs = getComputedStyle(page)
          const lines = Array.from(page.querySelectorAll('.qcf-frame .qcf-line'))
          let inkCssW = 0
          for (const l of lines) {
            const ws = Array.from(l.children)
            if (l.querySelector('.qcf-band') || ws.length < 2) continue
            let a = Infinity, b = -Infinity
            for (const w of ws) { const q = w.getBoundingClientRect(); if (q.left < a) a = q.left; if (q.right > b) b = q.right }
            if (b - a > inkCssW) inkCssW = b - a
          }
          const frame = page.querySelector('.qcf-frame')
          return {
            rect: {x: r.x, y: r.y, w: r.width, h: r.height},
            clientW: page.clientWidth, clientH: page.clientHeight,
            inkCssW: Math.round(inkCssW * 10) / 10,
            frameW: frame ? frame.clientWidth : null,
            frameH: frame ? frame.clientHeight : null,
            font: cs.fontSize, lineCount: lines.length,
            lineFont: lines[0] ? getComputedStyle(lines[0]).fontSize : null,
            vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
            zoom: cs.zoom, transform: cs.transform
          }
        })())"""
        res = self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True})
        raw = res.get('result', {}).get('value')
        try:
            return json.loads(raw) if raw else {}
        except Exception:
            return {}

    def line_keys(self):
        """نص كل سطر في DOM بترتيب العناصر: [{text, band}] — المفتاح اللي
        التطبيق بيقرا بيه التصحيح، مش رقم السطر."""
        expr = ("JSON.stringify([...document.querySelectorAll('.qcf-line')]"
                ".map(l => ({t: (l.textContent || '').trim(), b: !!l.querySelector('.qcf-band')})))")
        res = self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True})
        raw = res.get('result', {}).get('value')
        try:
            data = json.loads(raw) if raw else []
        except Exception:
            data = []
        return data

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        self.chrome.terminate()


def page_meta(page, www):
    path = os.path.join(www, 'qcf4', 'pages', f'{page:03d}.json')
    try:
        with open(path, encoding='utf-8') as fh:
            lines = json.load(fh)['lines']
    except Exception:
        return None, 0, None
    model = [len(l['words']) == 1 and l['words'][0].get('type') == 'surah_header' for l in lines]
    headers = sum(1 for m in model if m)
    return len(model) - headers, headers, model


def element_index(k, model):
    """ترتيب سطر النص k في عناصر .qcf-line (شرائط السورة عناصر كمان)."""
    if not model:
        return k
    seen = 0
    for idx, is_band in enumerate(model):
        if is_band:
            continue
        if seen == k:
            return idx
        seen += 1
    return None


def load_fix(path):
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    except Exception:
        return {}


def save_fix(path, fix):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        json.dump(fix, fh, ensure_ascii=False, separators=(',', ':'), sort_keys=False)
    os.replace(tmp, path)


def calibrate_page(page, session, args, fix):
    want, hdr, model = page_meta(page, args.www)
    ref = GATE.fetch_ref(page, args.cache)
    if not ref:
        return {'page': page, 'status': 'fail', 'error': 'المرجع مش موجود'}
    ours, diag = session.render(page, args.work, fresh=True)
    if not ours:
        return {'page': page, 'status': 'fail', 'error': 'الصفحة مااترسمتش'}
    m = measure(ours, ref, want, model, hdr)
    if m.get('error'):
        return {'page': page, 'status': 'fail', 'error': m['error']}
    # حكم البوابة نفسه على نفس الصورة — الشاهد إن قياسنا هو قياس البوابة.
    gate = GATE.metrics(ours, ref, want, hdr, model)
    # الخريطة بتتبني من الـmodel طول ما هو موجود، مش من used_model: الشرط
    # القديم كان بيتحقق بس لما len(rb)==len(ob)==len(model)، وعلى الصفحات
    # اللي فيها شرائط الأطوال مختلفة فكانت الخريطة بتفضل فاضية وكل تصحيح
    # الصفوف بيتخطى (و ih بس اللي بيتكتب).
    if model:
        mapping = {k: element_index(k, model) for k in range(len(m['table']))}
        mapping = {k: v for k, v in mapping.items() if v is not None}
    elif not hdr:
        mapping = {k: k for k in range(len(m['table']))}
    else:
        mapping = {}
    # نسبة المقاس: وسيط نسبة ارتفاع حبر الطبعة لحبرنا على السطور المطابقة.
    ratios = [t['h_ratio'] for t in m['table']
              if t.get('matched') and t.get('h_ratio') and 0.2 < t['h_ratio'] < 5]
    k_page = round(float(np.median(ratios)), 3) if ratios else None
    entry = fix.get(str(page)) or {}
    k_old = float(entry.get('k') or 1.0)
    rows = [list(r) for r in (entry.get('rows') or [])]
    lines_old = None
    try:
        with open(os.path.join(args.www, 'qcf4', 'lines.json'), encoding='utf-8') as fh:
            lines_old = json.load(fh)[str(page)]
    except Exception:
        lines_old = None
    if not rows and lines_old:
        rows = [list(r) for r in lines_old]
    page_w = float(diag.get('rect', {}).get('w') or 0) or float(VIEW_W)
    page_h = float(diag.get('rect', {}).get('h') or 0) or float(VIEW_H)
    ink_w = m['ours_ink_px']['w'] or 1
    ink_h = m['ours_ink_px']['h'] or 1
    # مقياس CSS → بكسل الصورة: الصندوق في وضع ملء الشاشة بيتحوّل بـtransform،
    # فـclientWidth مش بكسل الصورة. بنقيسه من أوسع سطر: عرض اتحاد كلماته في
    # CSS مقابل عرض حبره في الصورة.
    ink_css = float(diag.get('inkCssW') or 0)
    scale_x = ink_w / ink_css if ink_css > 0 else 1.0
    scale_y = scale_x
    # ارتفاع حبر الطبعة المطلوب كنسبة من ارتفاع الصفحة (median، لأن الشرائط
    # بتختلف شوية بسبب المداليات والتشكيل).
    ih_page = None
    ref_hs = [t['ref']['height'] for t in m['table'] if t.get('matched')]
    if ref_hs:
        ref_h_px = float(np.median(ref_hs)) * m['ref_ink_px']['h']
        ih_page = ref_h_px / (page_h * scale_y) if page_h and scale_y else None
    changed = False
    ih_old = entry.get('ih')
    ih_new = ih_old
    if ih_page and args.freeze != 'ih':
        # أول مرة: قياس الطبعة نفسه. بعد كده: تصحيح بالفرق المتبقي بين ارتفاع
        # حبرنا في الصورة وارتفاع حبر الطبعة (بيقفل فرق كانفس/بكسل).
        if ih_old:
            ih_new = round(float(ih_old) * float(np.median(ratios)), 6) if ratios else ih_old
        else:
            ih_new = round(ih_page, 6)
    k_new = None
    for t in m['table']:
        if not t.get('matched'):
            continue
        e = mapping.get(t['i'])
        if e is None or e >= len(rows):
            continue
        # dy نسبة من ارتفاع كتلة حبر الطبعة (صورتنا بتتصغّر على قصاصة المرجع
        # قبل القياس)، فالتحويل لِنِسَب صفحتنا: dy × ارتفاع كتلة الطبعة ÷
        # ارتفاع صفحتنا. كان بيستخدم ارتفاع كتلة حبرنا في الصورة، فالتصحيح
        # بيطلع أصغر من المطلوب ٢-٣ مرات والسطر يفضل مكانه غلط.
        dcy = t['dy'] * (m['ref_ink_px']['h'] / scale_y) / page_h
        dl = t['dl'] * ink_w / scale_x / page_w
        dr = t['dr'] * ink_w / scale_x / page_w
        if args.freeze == 'rows':
            continue
        if abs(dcy) > 0.0004 or abs(dl) > 0.0004 or abs(dr) > 0.0004:
            changed = True
        rows[e][0] = round(rows[e][0] - dcy, 5)
        if not args.vertical_only:
            rows[e][1] = round(rows[e][1] - dl, 5)
            rows[e][2] = round(rows[e][2] - dr, 5)
    if ih_new and ih_new != ih_old:
        changed = True
    # مفيش تصحيح لصفحة بتعدّي البوابة: أي تعديل عليها مخاطرة بلا داعي،
    # واللي بيمنعها إن التصحيح مكتوب لصفحات فاشلة بس.
    if changed and (gate.get('status') != 'pass' or str(page) in fix):
        entry_out = {'ih': ih_new} if ih_new else {}
        entry_out['rows'] = [[round(v, 5) for v in r] for r in rows]
        # الخريطة بالمفتاح النصي: مفيش فهرس يتزح بين عناصر السطور وصفوف
        # القياس. المفتاح = نص السطر زي ما التطبيق بيقراه من DOM، والتكرار
        # بياخد لاحقة #n.
        try:
            keys = [k for k in session.line_keys() if not k.get('b')]
            by_text = {}
            seen_keys = {}
            for t in m['table']:
                k = t['i']
                if k >= len(keys):
                    continue
                e2 = mapping.get(k)
                if e2 is None or e2 >= len(rows):
                    continue
                text = keys[k].get('t') or ''
                n_seen = seen_keys.get(text, 0)
                seen_keys[text] = n_seen + 1
                key = text if n_seen == 0 else f'{text}#{n_seen}'
                by_text[key] = [round(v, 5) for v in rows[e2]]
            if by_text:
                entry_out['rowsByText'] = by_text
        except Exception:
            pass
        fix[str(page)] = entry_out
    result = {
        'page': page,
        'gate': gate.get('status'),
        'ours_ok': m['ok'],
        'ih': ih_new,
        'ih_page': round(ih_page, 6) if ih_page else None,
        'scale': [round(scale_x, 3), round(scale_y, 3)],
        'diag': {kk: diag.get(kk) for kk in ('font', 'rect', 'lineCount')} if args.probe else None,
        'max_dl': max((abs(t.get('dl', 0)) for t in m['table']), default=None),
        'max_dr': max((abs(t.get('dr', 0)) for t in m['table']), default=None),
        'max_dy': max((abs(t.get('dy', 0)) for t in m['table'] if t.get('matched')), default=None),
        'problems': gate.get('problems', [])[:6],
    }
    if args.probe:
        print(json.dumps(result, ensure_ascii=False))
        for t in m['table']:
            print('   line %2d  dl %+.4f  dr %+.4f  dy %+.4f  h_ratio %s  %s' % (
                t['i'], t.get('dl', 0), t.get('dr', 0), t.get('dy', 0),
                t.get('h_ratio'), 'ok' if t.get('ok') else 'FAIL'))
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--www', required=True)
    ap.add_argument('--pages')
    ap.add_argument('--from', dest='start', type=int, default=1)
    ap.add_argument('--to', dest='end', type=int, default=604)
    ap.add_argument('--iters', type=int, default=1)
    ap.add_argument('--fix', default=None)
    ap.add_argument('--work', default='/tmp/qcf-ink-work')
    ap.add_argument('--cache', default='/tmp/qcfref')
    ap.add_argument('--out', default='/tmp/qcf-ink-report.jsonl')
    ap.add_argument('--probe', action='store_true')
    ap.add_argument('--dry', action='store_true', help='يقيس بس، مش بيكتب الملف')
    # فصل المتغيرين: مقاس الحرف (ih) بيغيّر ارتفاع الحبر ومراكز السطور مع بعض،
    # فلو اتعدّلوا في نفس اللفة الاتنين بيطاردوا بعض. بنقفل ih الأول وبعدين
    # نظبط المواضع.
    ap.add_argument('--freeze', choices=['ih', 'rows'], default=None)
    # التصحيح الرأسي بس: أطراف السطر بتتقاس من الحبر، وحدود الصف في lines.json
    # صندوق مش حبر (البسملة صندوقها 0.78 وعرض حبرها 0.20)، فتصحيح الطرف
    # بالحبر بيزوّد عرض السطر ويخرّب صفحات كانت سليمة.
    ap.add_argument('--vertical-only', action='store_true')
    # inkfix.json بتتبني جوه البيلد (import ثابت في qcf4-pages.ts)، مش بتتقرأ
    # وقت التشغيل. يعني الكتابة لوحدها مش بتغيّر اللي بيتقاس: لازم rebuild
    # للـwww بعد كل لفة، وإلا القياس بيتعمل على صورة قديمة والتصحيح بيتجمع
    # على نفسه بدل ما يستقر.
    ap.add_argument('--rebuild', default=None,
                    help='أمر يُنفَّذ بعد كتابة التصحيح وقبل اللفة التالية')
    args = ap.parse_args()
    # rebuild إجباري لأي لفة بعد الأولى: القياس من غير rebuild بيتعمل على صورة
    # قديمة والتصحيح بيتجمع على نفسه بدل ما يستقر.
    if args.iters > 1 and not args.rebuild and not args.dry:
        ap.error('--iters أكبر من ١ لازم معاه --rebuild: inkfix.json مبنية جوه البيلد')

    fix_path = args.fix or os.path.join(args.www, 'qcf4', 'inkfix.json')
    pages = ([int(x) for x in args.pages.split(',') if x.strip()]
             if args.pages else list(range(args.start, args.end + 1)))
    os.makedirs(args.work, exist_ok=True)
    fix = load_fix(fix_path)
    session = Session(args.www)
    report = []
    try:
        for it in range(args.iters):
            print(f'== لفة {it + 1}/{args.iters} — {len(pages)} صفحة', flush=True)
            it_report = []
            for n, page in enumerate(pages, 1):
                r = calibrate_page(page, session, args, fix)
                it_report.append(r)
                if not args.probe:
                    print(f"  {page}: {r.get('gate')} "
                          f"ih={r.get('ih')} sc={r.get('scale')} dl={r.get('max_dl')} dr={r.get('max_dr')} dy={r.get('max_dy')} "
                          f"{'' if r.get('gate') == 'pass' else (r.get('problems') or r.get('error'))}",
                          flush=True)
                if not args.dry:
                    save_fix(fix_path, fix)
                if args.rebuild and (it + 1 < args.iters or n < len(pages)):
                    rc = subprocess.call(args.rebuild, shell=True)
                    if rc != 0:
                        print(f'  rebuild فشل (كود {rc}) — القياس الجاي على صورة قديمة', flush=True)
            report = it_report
            if not args.probe:
                with open(args.out, 'a', encoding='utf-8') as fh:
                    for r in it_report:
                        fh.write(json.dumps({'iter': it + 1, **r}, ensure_ascii=False) + '\n')
    finally:
        session.close()
        if not args.dry:
            save_fix(fix_path, fix)
    passed = sum(1 for r in report if r.get('gate') == 'pass')
    print(f'خلص: {passed}/{len(report)} صفحة عدّت البوابة في آخر لفة')
    if not args.dry:
        print(f'ملف التصحيح: {fix_path} — {os.path.getsize(fix_path) if os.path.exists(fix_path) else 0} بايت، '
              f'{len(fix)} صفحة')
    return 0


if __name__ == '__main__':
    sys.exit(main())
