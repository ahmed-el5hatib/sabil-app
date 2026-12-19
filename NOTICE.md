# إشعارات المصادر الخارجية — سبيل

> ملف مولّد. ممنوع التعديل اليدوي: المصدر الوحيد هو `docs/third-party-sources.json`،
> وإعادة التوليد بـ`npm run notice`.

- المصدر: `docs/third-party-sources.json` (بصمة الملف `9525f2773598`، آخر تحقق من التراخيص: 2026-12-19)
- المكوّنات في هذه النسخة: 23 — منها 14 موثّقة، و8 مشحونة من غير ترخيص موثّق، و1 مش متشحنة.

## كود التطبيق

Sabil (سبيل) — MIT، صاحب الحقوق Ahmed Elkhatib.

All three repos carry an MIT LICENSE file. Any NOTICE text saying the code is private or the repo is not public is wrong and must be removed.

## مكوّنات موثّقة

### نص القرآن العثماني — Tanzil Uthmani text v1.1 (Feb 2021)

- **الاستخدام:** نص البحث وعرض الآية آية ومطابقة التفسير؛ في الديسكتوب كمان data/quran/tanzil-uthmani.txt
- **الترخيص:** CC BY 3.0 — https://tanzil.net/docs/text_license
- **المصدر:** https://tanzil.net/download/
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled
- **الإسناد (عربي):** نص القرآن: مشروع تنزيل (Tanzil Project) — https://tanzil.net — النسخة 1.1 (فبراير 2021)، رخصة CC BY 3.0، من غير أي تعديل.
- **Attribution:** Tanzil Quran Text — Copyright (C) 2007-2021 Tanzil Project — License: Creative Commons Attribution 3.0 — This copy of the Quran text is carefully produced, highly verified and continuously monitored by a group of specialists in Tanzil Project.
- **التعديلات:** NOT ALLOWED — the licence permits verbatim copies only; changing the text is not allowed. State 'من غير أي تعديل'.
- **دليل التحقق:** https://tanzil.net/docs/text_license fetched 2026-12-19: CC BY 3.0, verbatim only, source must be named with a link to tanzil.net, and the notice must be reproduced in all files containing a substantial portion of the text.

### بيانات الصفحات والأجزاء والأحزاب — Tanzil quran-data.xml

- **الاستخدام:** حدود الصفحات والأجزاء وأسماء السور وقت البناء (scripts/build-quran.mjs)
- **الترخيص:** CC BY (كما هو مكتوب في رأس الملف نفسه) — https://tanzil.net/res/text/metadata/quran-data.xml
- **المصدر:** https://tanzil.net/res/text/metadata/quran-data.xml
- **التوزيع في الديسكتوب:** بيتبني وقت الحزمة — build-time
- **الإسناد (عربي):** بيانات الصفحات والأجزاء والأحزاب: quran-data.xml من مشروع تنزيل — https://tanzil.net — حقوق (C) 2008-2009 Tanzil.info، رخصة CC BY.
- **Attribution:** Quran metadata (pages, juz, hizb): quran-data.xml, (C) 2008-2009 Tanzil.info, license cc-by.
- **التعديلات:** لا حاجة — البيانات بتتقرا زي ما هي.
- **دليل التحقق:** The shipped file data/quran/quran-data.xml carries copyright="(C) 2008-2009 Tanzil.info" license="cc-by" in its own root element.

### بيانات صفحات مصحف المدينة QCF4 — pages/, index.json, verses.json, font-map.json, qbsml.json

- **الاستخدام:** رسم الـ604 صفحة، خريطة الخطوط، فهرس السور/الأجزاء، وربط كل كلمة بآيتها
- **الترخيص:** MIT — https://github.com/MohamadHajjRabee/quran-qcf4/blob/main/LICENSE.md
- **المصدر:** https://github.com/MohamadHajjRabee/quran-qcf4
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled
- **الإسناد (عربي):** بيانات صفحات المصحف QCF4 (مصحف المدينة، طبعة ١٤٤١هـ): مستودع quran-qcf4 — https://github.com/MohamadHajjRabee/quran-qcf4 — رخصة MIT، حقوق (c) 2026 Mohamad Hajj Rabee.
- **Attribution:** QCF4 page data: MIT License, Copyright (c) 2026 Mohamad Hajj Rabee. The MIT grant in LICENSE.md names pages/, index.json, verses.json, font-map.json and qbsml.json explicitly.
- **التعديلات:** مش مطلوب. لو حصل أي تحويل للبيانات (مثلاً دمج أو إعادة تنسيق) يُذكر في سطر «اللي اتغيّر».
- **دليل التحقق:** LICENSE.md (fetched 2026-12-19) separates two content types and lists exactly those paths under MIT.

### خطوط QCF4 — ٤٧ خط حفص + QCF4_QBSML

- **الاستخدام:** رسم صفحة المصحف وأشرطة السور
- **الترخيص:** غير مفتوحة — «للرسم القرآني فقط»، وإعادة التوزيع أو التعديل أو الاستخدام التجاري بدون إذن صريح من أصحاب الحقوق ممنوعة — https://github.com/MohamadHajjRabee/quran-qcf4/blob/main/LICENSE.md
- **المصدر:** https://cdn.jsdelivr.net/gh/MohamadHajjRabee/quran-qcf4@5130511027e769f0a8f4eeb7f00f46bde3788d60/fonts-woff2 (desktop + android, pinned); web fetches @main with a raw.githubusercontent mirror
- **التوزيع في الديسكتوب:** بيتحمّل وقت التشغيل — fetched at runtime, cached in IndexedDB
- **الإسناد (عربي):** خطوط QCF4: الخط بخطاطة عثمان طه، إنتاج مجمع الملك فهد لطباعة المصحف الشريف بالمدينة المنورة، ونسخة WOFF2 من إعداد أحمد الغريب. الخطوط مش مفتوحة المصدر ومش مشمولة برخصة MIT، وبتتحمّل من مصدر الموزّع وقت التشغيل. مفيش عندنا إذن مكتوب من المجمع.
- **Attribution:** QCF4 fonts: calligraphy by Uthman Taha, produced by the King Fahd Quran Complex, Madinah; WOFF2 version prepared by Ahmad ElGharib. Not open source; not covered by the MIT licence; provided solely for Quranic rendering purposes.
- **التعديلات:** الخطوط ما بتتغيّرش وما بتتعدّلش (ولا تجزئة).
- **دليل التحقق:** Same LICENSE.md: 'The font files in fonts/ and fonts-woff2/ are not covered by the MIT license above … Redistribution, modification, or commercial use of the font files without explicit permission from the original rights holders is not permitted.'

### قصص الأنبياء لابن كثير

- **الاستخدام:** كتاب نصّي كامل داخل المكتبة، بفصول وأرقام وبحث
- **الترخيص:** CC BY-SA 4.0 — https://creativecommons.org/licenses/by-sa/4.0/
- **المصدر:** https://ar.wikisource.org/wiki/قصص_الأنبياء_لابن_كثير/الجزء_الأول
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled
- **الإسناد (عربي):** قصص الأنبياء لابن كثير (ت 774هـ): النص من ويكي مصدر العربي — https://ar.wikisource.org — رخصة CC BY-SA 4.0. اللي اتغيّر: إعادة تنسيق الفقرات، وفصول بمفاتيح أرقام لأن العناوين مكررة. النص غير مشكول ومنقول كما هو.
- **Attribution:** Qisas al-Anbiya by Ibn Kathir. Source: Arabic Wikisource (link). Licence: CC BY-SA 4.0. Changes: paragraph re-flow; chapters keyed by number because titles repeat; text is unvocalised and otherwise unmodified.
- **التعديلات:** مطلوب: إعادة تنسيق الفقرات + مفاتيح الفصول الرقمية (موجود في النص الحالي).
- **دليل التحقق:** Wikimedia Terms of Use §7 and ar.wikisource project licence: text is CC BY-SA 4.0. The book itself (d. 774 AH) is public domain; the transcription is what carries the licence.

### صحيح البخاري وصحيح مسلم

- **الاستخدام:** كتب الحديث الكاملة داخل المكتبة
- **الترخيص:** Unlicense (ملك عام) — https://unlicense.org
- **المصدر:** https://github.com/fawazahmed0/hadith-api (editions/ara-bukhari.min.json, editions/ara-muslim.min.json)
- **التوزيع في الديسكتوب:** بيتبني وقت الحزمة — built at package time, bundled in installer
- **الإسناد (عربي):** صحيح البخاري وصحيح مسلم: نصوص من fawazahmed0/hadith-api — https://github.com/fawazahmed0/hadith-api — رخصة Unlicense (ملك عام). المتن ورقم الحديث ورقم الكتاب زي ما هم. أسماء الكتب والأبواب غير موجودة في المصدر، فبتظهر بأرقامها.
- **Attribution:** Sahih al-Bukhari and Sahih Muslim texts: fawazahmed0/hadith-api, Unlicense (public domain).
- **التعديلات:** لا تغيير على النص. اللي مش في المصدر (أسماء الأبواب العربية) مش مكتوب عندنا.
- **دليل التحقق:** Repository LICENSE is the Unlicense text (fetched 2026-12-19).

### Amiri Quran

- **الاستخدام:** الخط البديل لصفحة المصحف وعرض الآيات لما صفحة QCF مش متاحة
- **الترخيص:** SIL Open Font License 1.1 — https://openfontlicense.org
- **المصدر:** https://github.com/aliftype/amiri
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled
- **الإسناد (عربي):** Amiri Quran — Copyright 2010-2022 The Amiri Quran Project Authors (https://github.com/aliftype/amiri) — SIL Open Font License 1.1، نص الرخصة كامل في assets/fonts/AmiriQuran-OFL.txt.
- **Attribution:** Copyright 2010-2022 The Amiri Quran Project Authors. SIL Open Font License 1.1.
- **التعديلات:** الخط مشحون زي ما هو، من غير تعديل ولا تجزئة.
- **دليل التحقق:** Bundled AmiriQuran-OFL.txt carries the copyright line and the full OFL 1.1 text; upstream aliftype/amiri OFL.txt matches.

### Cairo

- **الاستخدام:** خط الواجهة الأساسي
- **الترخيص:** SIL Open Font License 1.1 — https://openfontlicense.org
- **المصدر:** https://github.com/Gue3bara/Cairo (Google Fonts: https://github.com/google/fonts/tree/main/ofl/cairo)
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled
- **الإسناد (عربي):** Cairo — Copyright 2009 The Cairo Project Authors (https://github.com/Gue3bara/Cairo) — SIL Open Font License 1.1.
- **Attribution:** Copyright 2009 The Cairo Project Authors. SIL Open Font License 1.1.
- **التعديلات:** مشحون زي ما هو.
- **دليل التحقق:** google/fonts ofl/cairo/OFL.txt fetched 2026-12-19: OFL 1.1, copyright 2009 The Cairo Project Authors.

### Aref Ruqaa

- **الاستخدام:** خط العناوين
- **الترخيص:** SIL Open Font License 1.1 — https://openfontlicense.org
- **المصدر:** https://github.com/aliftype/aref-ruqaa
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled
- **الإسناد (عربي):** Aref Ruqaa — Copyright 2015-2022 The Aref Ruqaa Project Authors (https://github.com/aliftype/aref-ruqaa)، مع Reserved Font Name EURM10 — SIL Open Font License 1.1.
- **Attribution:** Copyright 2015-2022 The Aref Ruqaa Project Authors, with Reserved Font Name EURM10. SIL Open Font License 1.1.
- **التعديلات:** مشحون زي ما هو، والاسم المحجوز مش مستخدم في خط مشتق.
- **دليل التحقق:** aliftype/aref-ruqaa OFL.txt fetched 2026-12-19 (OFL 1.1, Reserved Font Name EURM10); the bundled TTF's own name table carries the same copyright line.

### أيقونات التطبيق وإطار شريط السورة

- **الاستخدام:** أيقونة التطبيق في التلات نسخ، وإطار شريط اسم السورة في صفحة QCF
- **الترخيص:** عمل أصلي للمشروع (MIT مع كود التطبيق) — https://github.com/ahmed-el5hatib/sabil-app/blob/main/LICENSE
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled
- **الإسناد (عربي):** أيقونات التطبيق وإطار شريط السورة: عمل أصلي للمشروع، مرسوم بالسفج مش مقصوص من صورة المرجع.
- **Attribution:** App icons and the surah-band frame are original project artwork (SVG drawn in-project), not cropped from the reference print.
- **دليل التحقق:** No icon library in any package.json; assets/icons holds only sabil-* PNGs; the band frame is drawn as SVG in Mushaf.tsx (commit b39f89c).

### yt-dlp.exe

- **الاستخدام:** تنزيل الدروس والتلاوات على الديسكتوب
- **الترخيص:** Unlicense (ملك عام) — https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE
- **المصدر:** https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled in the Windows installer, SHA-256 checked against the publisher's SHA2-256SUMS at build
- **الإسناد (عربي):** yt-dlp — رخصة Unlicense (ملك عام) — https://github.com/yt-dlp/yt-dlp — بيتحمّل وقت البناء مع التحقق من بصمة SHA-256 المعلنة من الناشر.
- **Attribution:** yt-dlp — Unlicense — bundled with the Windows installer after verifying the publisher's SHA2-256SUMS.
- **التعديلات:** البرنامج مشحون زي ما هو.
- **دليل التحقق:** yt-dlp LICENSE is the Unlicense text (fetched 2026-12-19); .github/workflows/package.yml verifies the digest before shipping.

### تلاوات mp3quran.net (٣٠٠+ قارئ)

- **الاستخدام:** بث وتنزيل التلاوات وقت التشغيل
- **الترخيص:** بيان سماح على الموقع، مش رخصة — https://www.mp3quran.net/eng/contact-us
- **المصدر:** https://mp3quran.net/api (API v4) / https://cdn.mp3quran.net
- **التوزيع في الديسكتوب:** بيتحمّل وقت التشغيل — runtime stream + user download
- **الإسناد (عربي):** التلاوات: mp3quran.net — https://mp3quran.net — بتتبث وتتنزّل من عندهم وقت التشغيل، مفيش صوت مشحون مع التطبيق. الموقع بيقول إنه بيسمح باستخدام أي رابط من موقعه.
- **Attribution:** Recitations served by mp3quran.net at runtime; nothing is bundled. The site's contact page states that copying material and using any URL on the site is allowed.
- **دليل التحقق:** mp3quran.net/eng/contact-us: 'All rights are available to everyone, and we allow copying any material on the site or using any URL on the website'.

### دروس المشايخ وقنواتهم (يوتيوب)

- **الاستخدام:** كتالوج الدروس والتشغيل والتنزيل الشخصي
- **الترخيص:** محتوى أصحابه — بيتعرض من عندهم، مش بيتنشر — https://www.youtube.com/t/terms
- **المصدر:** https://www.youtube.com (channels, playlists, RSS feeds)
- **التوزيع في الديسكتوب:** بيتحمّل وقت التشغيل — runtime (stream/download via yt-dlp); thumbnails cached on device
- **الإسناد (عربي):** الدروس والبودكاستات: المحتوى ملك أصحابه وبيتعرض من قنواتهم الرسمية. التطبيق مش بيستضيف ولا بيعيد نشر أي مادة، والتنزيل للاستخدام الشخصي. الصور المصغّرة مش موجودة في المستودع.
- **Attribution:** Lessons and podcasts belong to their owners and are shown from their official channels; nothing is re-hosted.
- **دليل التحقق:** NOTICE files already say this; repo contains no YouTube thumbnails (docs/screenshots only).

### حزم التطوير — Electron، React، Vite، electron-updater وغيرها

- **الاستخدام:** بناء التطبيقات التلاتة
- **الترخيص:** MIT / Apache-2.0 / BSD حسب الحزمة — per package
- **المصدر:** package.json in each repo
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled (Electron runtime includes Chromium third-party licences in LICENSES.chromium.html)
- **الإسناد (عربي):** مكتبات البناء والتشغيل: Electron وReact وVite وغيرها برخص MIT/Apache-2.0/BSD، ونصوص تراخيص Chromium بتيجي جوّه مثبّت الديسكتوب في LICENSES.chromium.html.
- **Attribution:** Build and runtime packages are MIT/Apache-2.0/BSD; Electron ships Chromium's third-party licence file inside the Windows installer.
- **دليل التحقق:** package.json dependency lists in the three repos.

## مكوّنات مشحونة من غير ترخيص موثّق

البنود دي بتتشحن مع التطبيق ومصدرها مش فيه ملف ترخيص. بنقول ده بالنص:
مش مفتوحة، ومش مذكور لها ترخيص، ومحتاجة قرار صاحب المشروع قبل أي إصدار تجاري.

### رياض الصالحين، بلوغ المرام، الأدب المفرد، الأربعون النووية

- **الحالة:** NOT VERIFIED
- **الناقص:** ترخيص من صاحب المستودع، أو استبدال المصدر بمصدر موثّق، أو إخراج الأربعة كتب من الحزمة.
- **الترخيص:** UNVERIFIED — مفيش ملف ترخيص في المستودع
- **المصدر:** https://github.com/AhmedBaset/hadith-json
- **التوزيع في الديسكتوب:** بيتبني وقت الحزمة — built at package time, bundled in installer

### التفسير الميسّر، تفسير السعدي، تفسير ابن كثير

- **الحالة:** repo licence verified; text licences NOT VERIFIED; a licence label is invented in the build
- **الناقص:** شروط كل نص على حدة من QUL، وإذن/توثيق للنص الميسّر (إصدار مجمع الملك فهد).
- **الترخيص:** المستودع MIT؛ نصوص التفاسير نفسها UNVERIFIED
- **المصدر:** https://github.com/spa5k/tafsir_api/tree/main/tafsir/ar-tafsir-muyassar | .../ar-tafseer-al-saddi | .../ar-tafsir-ibn-kathir
- **التوزيع في الديسكتوب:** بيتبني وقت الحزمة — built at package time, bundled in installer

### أصوات الأذان — بصراوي، خوج، رائس، زبيدي

- **الحالة:** NOT VERIFIED
- **الناقص:** إذن إعادة توزيع مكتوب من IslamHouse، أو استبدال الأصوات بأصوات موثّقة الرخصة.
- **الترخيص:** UNVERIFIED — صفحة شروط IslamHouse مش موجودة
- **المصدر:** https://islamhouse.com/ar/audios/808260/ (الأذان بأصوات متعددة، ٤١ مقطع، ٢٠١٥)
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled

### ffmpeg (بناء gyan.dev essentials)

- **الحالة:** source and integrity verified; exact build licence NOT VERIFIED
- **الناقص:** لو ffmpeg اتحطّ جوّه الحزمة يوم من الأيام، لازم مراجعة التزامات GPL قبل الشحن.
- **الترخيص:** GPL-family (حسب بناء gyan.dev) — مش مشحون مع التطبيق
- **المصدر:** https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip
- **التوزيع في الديسكتوب:** downloaded at runtime to the user's machine, SHA-256 pinned from the publisher's sums

### إذاعات القرآن (radiojar / qurango)

- **الحالة:** NOT VERIFIED
- **الناقص:** حق إعادة البث أو توثيق مصدر كل بث.
- **الترخيص:** UNVERIFIED لكل بث
- **المصدر:** https://stream.radiojar.com … / https://backup.qurango.net …
- **التوزيع في الديسكتوب:** بيتحمّل وقت التشغيل — runtime stream

### الابتهالات — ٦٦ تسجيل من archive.org وتسجيلات يوتيوب

- **الحالة:** NOT VERIFIED
- **الناقص:** ترخيص لكل تسجيل، أو الاكتفاء بالمصادر الموثّقة.
- **الترخيص:** UNVERIFIED لكل تسجيل
- **المصدر:** https://archive.org (per item)
- **التوزيع في الديسكتوب:** بيتحمّل وقت التشغيل — runtime stream

### الأذكار والأدعية — حصن المسلم

- **الحالة:** NOT VERIFIED
- **الناقص:** توثيق وضع حقوق التجميع، أو الاعتماد على النص المأثور بمرجعه فقط.
- **الترخيص:** UNVERIFIED — حقوق التجميع مش موثّقة
- **المصدر:** https://www.hisnmuslim.com
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled

### تقويم أم القرى — بيانات مستمدة من hijridate

- **الحالة:** licence verified; derivation path NOT VERIFIED
- **الناقص:** مش واضح هل الجدول المشحون مأخوذ حرفيًا من hijridate ولا مكتوب لوحده؛ لو مأخوذ، سطر الإسناد كفاية.
- **الترخيص:** MIT
- **المصدر:** https://github.com/dralshehri/hijridate
- **التوزيع في الديسكتوب:** مشحون مع التطبيق — bundled (table in src/shared/content/umm-al-qura.ts)

## مكوّنات موقوفة — الترخيص غير موثّق

البنود دي متشحنة أو متاحة في التطبيق من غير ترخيص موثّق. مش بنوصفها كمفتوحة،
ومحتاجة قرار صاحب المشروع قبل أي إصدار تجاري.

### تكبيرة قصيرة — takbir.mp3

- **الحالة:** NOT VERIFIED
- **الناقص:** التوصية: يتشال من الحزمة، أو يتوثّق مصدره.
- **الترخيص المعلن:** UNVERIFIED — مفيش مصدر ولا صاحب معروف

## مخاطر مفتوحة

- QCF4 fonts: no permission from the King Fahd Complex. Blocks any paid or commercial release, and blocks bundling the fonts.
- AhmedBaset/hadith-json: four books with no licence at all. Either get one, replace the source, or drop the books.
- Tafsir texts: the aggregator is MIT but the texts come from QUL/quran.com with per-resource terms that are not verified, and the build stamps them with an invented label 'Public / Educational' that is not a licence.
- IslamHouse adhan voices: no terms page reachable, so no redistribution permission is documented.
- takbir.mp3: no owner, no source. Remove it.
- Web build fetches QCF fonts from @main while desktop and Android pin a commit: the same page can render from different font bytes on different builds, and the source can change under the user.
- Cairo and Aref Ruqaa OFL text files are missing from every build, which OFL 1.1 §1 requires alongside the font.
- None of the three NOTICE files is generated from a single source, which is how they drifted apart.

## ملفات رخصة الخطوط

خطوط OFL بتتشحن مع نص الرخصة بتاعها جنبها في `src/renderer/src/assets/fonts/`:

- Amiri Quran — SIL Open Font License 1.1
- Cairo — SIL Open Font License 1.1
- Aref Ruqaa — SIL Open Font License 1.1
