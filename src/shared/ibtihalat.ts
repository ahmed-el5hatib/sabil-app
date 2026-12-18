/**
 * Curated pure-voice Islamic Ibtihalat & Dawn Radio Invocations catalog
 * (مدرسة الابتهال المصري الخالص — صوت بشري نقي ١٠٠٪ بدون أي موسيقى أو آلات).
 *
 * Every single recording below was audited from archive.org metadata to ensure:
 *  - Pure solo/mosque vocal Ibtihalat ONLY (zero instruments, zero orchestra, zero percussion).
 *  - Direct licensed HTTPS MP3 URLs for instant screen-off background playback & offline downloads.
 *  - Single-source shared across Desktop (sabil-app) and Android (sabil-android).
 */

export type IbtihalCategory = 'fajr' | 'prophetic' | 'munajah' | 'ramadan' | 'rare'

export interface Mubtahil {
  id: string
  name: string
  shortName: string
  bio: string
}

export interface IbtihalItem {
  id: string
  sheikhId: string
  sheikhName: string
  title: string
  subtitle: string
  category: IbtihalCategory
  archiveId: string
  file: string
  durationSeconds: number
  featured?: boolean
}

export const IBTIHAL_CATEGORIES: Array<{ id: IbtihalCategory | 'all' | 'fav'; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'fajr', label: 'ابتهالات الفجر' },
  { id: 'prophetic', label: 'مدح النبي ﷺ والبردة' },
  { id: 'munajah', label: 'مناجاة وتضرّع' },
  { id: 'ramadan', label: 'رمضان والأسحار' },
  { id: 'rare', label: 'نوادر المساجد' },
  { id: 'fav', label: 'المفضلة' }
]

export const MUBTAHILIN: Mubtahil[] = [
  {
    id: 'tobar',
    name: 'الشيخ نصر الدين طوبار',
    shortName: 'نصر الدين طوبار',
    bio: 'صوت الفجر الخاشع في إذاعة القرآن الكريم من القاهرة'
  },
  {
    id: 'naqshbandi',
    name: 'الشيخ سيد النقشبندي',
    shortName: 'سيد النقشبندي',
    bio: 'تسجيلات الصوت الخالص والمساجد فقط — خالية تماماً من الموسيقى'
  },
  {
    id: 'omran',
    name: 'الشيخ محمد عمران',
    shortName: 'محمد عمران',
    bio: 'من أعذب أصوات الفجر والأسحار في الإذاعة المصرية'
  },
  {
    id: 'fashni',
    name: 'الشيخ طه الفشني',
    shortName: 'طه الفشني',
    bio: 'إمام التواشيح والابتهالات الإذاعية الخالصة'
  },
  {
    id: 'toukhy',
    name: 'الشيخ محمد الطوخي',
    shortName: 'محمد الطوخي',
    bio: 'شعائر الفجر الحيّة من مساجد القاهرة الكبرى'
  },
  {
    id: 'bahtimi',
    name: 'الشيخ كامل يوسف البهتيمي',
    shortName: 'كامل البهتيمي',
    bio: 'روائع البردة والابتهال الخالص بصوت شجي نادر'
  },
  {
    id: 'saeed-hafez',
    name: 'الشيخ سعيد حافظ',
    shortName: 'سعيد حافظ',
    bio: 'ابتهالات الفجر النادرة من مساجد مصر'
  },
  {
    id: 'radio-masters',
    name: 'نوادر مبتهلي الإذاعة المصرية',
    shortName: 'نوادر الإذاعة',
    bio: 'محمد الهلباوي · إبراهيم الإسكندراني · إسماعيل السمكري · علي محمود · حسن قاسم'
  }
]

/** Build a clean HTTPS direct MP3 URL on archive.org from exact audited identifier + filename. */
export function ibtihalAudioUrl(item: Pick<IbtihalItem, 'archiveId' | 'file'>): string {
  const encodedPath = item.file
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  return `https://archive.org/download/${encodeURIComponent(item.archiveId)}/${encodedPath}`
}

export const IBTIHALAT: IbtihalItem[] = [
  // ── 1. الشيخ نصر الدين طوبار (صوت خالص ١٠٠٪) ──────────────────────────
  {
    id: 'tobar-jal-almunadi',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'جلّ المنادي',
    subtitle: 'من أشهر ابتهالات الفجر الخالصة في إذاعة القرآن الكريم',
    category: 'fajr',
    archiveId: '07._20210119',
    file: '02.جل المنادي.mp3',
    durationSeconds: 199,
    featured: true
  },
  {
    id: 'tobar-ya-salikin',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'يا سالكين إليه الدرب',
    subtitle: 'ابتهال قصير خاشع بالصوت الفردي',
    category: 'munajah',
    archiveId: '07._20210119',
    file: '11.يا سالكين الدرب.mp3',
    durationSeconds: 86,
    featured: true
  },
  {
    id: 'tobar-ya-malik-almulk',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'يا مالك الملك',
    subtitle: 'ابتهال إذاعي خالص يوقظ القلب قبل الفجر',
    category: 'fajr',
    archiveId: '07._20210119',
    file: '12.يا مالك الملك.mp3',
    durationSeconds: 198,
    featured: true
  },
  {
    id: 'tobar-ramadan-ashraq',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'رمضان أشرق فالدنا تتطلع',
    subtitle: 'ابتهال رمضاني خالد بصوت الشيخ طوبار',
    category: 'ramadan',
    archiveId: 'tubar_201407',
    file: 'tubar.mp3',
    durationSeconds: 245,
    featured: true
  },
  {
    id: 'tobar-ilahi-dumuie',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'إلهي دموعي',
    subtitle: 'مناجاة خاشعة في السحر',
    category: 'munajah',
    archiveId: '07._20210119',
    file: '01.الهي دموعي.mp3',
    durationSeconds: 193
  },
  {
    id: 'tobar-hina-yahdi-subh',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'حين يهدي الصبح إشراق سناه',
    subtitle: 'ابتهال الصباح وإشراق الفجر',
    category: 'fajr',
    archiveId: '07._20210119',
    file: '03.حين يهدي الصبح اشراق سناه.mp3',
    durationSeconds: 247
  },
  {
    id: 'tobar-ilayka-khushuei',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'إليك خشوعي',
    subtitle: 'تضرّع وخشوع بصوت إذاعة الفجر',
    category: 'munajah',
    archiveId: '07._20210119',
    file: '06.إليك خشوعى.mp3',
    durationSeconds: 300
  },
  {
    id: 'tobar-mujib-alsailin',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'مجيب السائلين',
    subtitle: 'دعاء وابتهال خالص',
    category: 'munajah',
    archiveId: '07._20210119',
    file: '06.مجيب السائلين.mp3',
    durationSeconds: 137
  },
  {
    id: 'tobar-munajat-altayr',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'مناجاة الطير سبّحه',
    subtitle: 'تسبيح الكون في سكون السحر',
    category: 'fajr',
    archiveId: '07._20210119',
    file: '07.مناجاة الطير سبّحه.mp3',
    durationSeconds: 343
  },
  {
    id: 'tobar-huwa-allah',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'هو الله',
    subtitle: 'ابتهال توحيد وتعظيم لله جلّ جلاله',
    category: 'munajah',
    archiveId: '07._20210119',
    file: '08.هــــــو اللــــه.mp3',
    durationSeconds: 282
  },
  {
    id: 'tobar-ya-bari-alkawn',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'يا بارئ الكون',
    subtitle: 'ابتهال فجر نقي',
    category: 'fajr',
    archiveId: '07._20210119',
    file: '10.يا بارئ الكون.mp3',
    durationSeconds: 205
  },
  {
    id: 'tobar-subhan-man-jaala',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'سبحان من جعل الأرض قراراً',
    subtitle: 'ابتهال قرآني بديع في آيات الخلق',
    category: 'munajah',
    archiveId: '07._20210119',
    file: '12.سبحان من جعل الارض قرارا.mp3',
    durationSeconds: 186
  },
  {
    id: 'tobar-ya-man-radita',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'يا من رضيت لنا',
    subtitle: 'ابتهال مطوّل في الرضا وحسن الظن بالله',
    category: 'munajah',
    archiveId: '07._20210119',
    file: '13.يا من رضيت لنا.mp3',
    durationSeconds: 584
  },
  {
    id: 'tobar-subhanaka-ghaffar',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'سبحانك يا غفار الذنوب',
    subtitle: 'ابتهال فجر مطوّل في التوبة والاستغفار',
    category: 'fajr',
    archiveId: '07._20210119',
    file: '03.سبحانك يا غفار الذنوب.mp3',
    durationSeconds: 1475
  },
  {
    id: 'tobar-fajr-1970',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'ابتهالات الفجر — تسجيل نادر ١٩٧٠',
    subtitle: 'تسجيل إذاعي نقي من روائع السبعينيات',
    category: 'rare',
    archiveId: '07._20210119',
    file: 'NASR AL DIN TUBAR.IBTIHALAT FAJR.1970.HQ.mp3',
    durationSeconds: 776
  },
  {
    id: 'tobar-sayida-nafisa-1985',
    sheikhId: 'tobar',
    sheikhName: 'الشيخ نصر الدين طوبار',
    title: 'ابتهال حي من مسجد السيدة نفيسة ١٩٨٥',
    subtitle: 'تسجيل حي نادر من القاهرة بالصوت الخالص',
    category: 'rare',
    archiveId: '2071215',
    file: '08 - الشيخ نصر الدين طوبار _ فيديو نـادر من مسجد السيدة نفيسة - القاهرة _ عام 1985 م.mp3',
    durationSeconds: 351
  },

  // ── 2. الشيخ سيد النقشبندي (صوت خالص ١٠٠٪ — بدون موسيقى نهائياً) ────────
  {
    id: 'naqshbandi-mawlaya-vocal',
    sheikhId: 'naqshbandi',
    sheikhName: 'الشيخ سيد النقشبندي',
    title: 'مولاي إني ببابك (صوت خالص بدون موسيقى)',
    subtitle: 'النسخة الصوتية الخالصة بلا أي آلات موسيقية',
    category: 'munajah',
    archiveId: 'mwlay.naqshabandy',
    file: 'نشيد مولاى للشيخ النقشبندي - بدون موسيقى.mp3',
    durationSeconds: 280,
    featured: true
  },
  {
    id: 'naqshbandi-agheeb',
    sheikhId: 'naqshbandi',
    sheikhName: 'الشيخ سيد النقشبندي',
    title: 'أغيب وذو اللطائف لا يغيب',
    subtitle: 'درّة الابتهال الفردي الخالص بدون أي آلة',
    category: 'fajr',
    archiveId: 'teamo_201305',
    file: '%D8%A3%D8%BA%D9%8A%D8%A8 %D8%A7%D9%84%D9%86%D9%82%D8%B4%D8%A8%D9%86%D8%AF%D9%8A .mp3',
    durationSeconds: 195,
    featured: true
  },
  {
    id: 'naqshbandi-tanta-salawat',
    sheikhId: 'naqshbandi',
    sheikhName: 'الشيخ سيد النقشبندي',
    title: 'اللهم صلِّ على سيدنا محمد — المسجد الأحمدي بطنطا',
    subtitle: 'ابتهال وصلاة على النبي ﷺ من المسجد مباشرة بدون موسيقى',
    category: 'prophetic',
    archiveId: 'Sheikh-Sayed-Al-Naqshbandi-Ibtihalat',
    file: 'اللهم صلِ على سيدنا محمد + نسب شريف  الشيخ سيد النقشبندي  المسجد الاحمدى بـ طنطا.mp3',
    durationSeconds: 1158
  },
  {
    id: 'naqshbandi-syria-1958',
    sheikhId: 'naqshbandi',
    sheikhName: 'الشيخ سيد النقشبندي',
    title: 'عيدوا عليّ الوصال — تسجيل نادر ١٩٥٨',
    subtitle: 'ابتهال نادر بالصوت الفردي الخالص من سوريا',
    category: 'rare',
    archiveId: 'Sheikh-Sayed-Al-Naqshbandi-Ibtihalat',
    file: 'الشيخ سيد النقشبندى    عيدوا عليا الوصال _ ابتهال نادر من سوريا 1958 م.mp3',
    durationSeconds: 369
  },
  {
    id: 'naqshbandi-tanta-home-70s',
    sheikhId: 'naqshbandi',
    sheikhName: 'الشيخ سيد النقشبندي',
    title: 'جلسة ابتهال خاصة نادرة — طنطا (السبعينيات)',
    subtitle: 'جلسة صوتية خالصة نادرة بدون أي آلات',
    category: 'rare',
    archiveId: 'Sheikh-Sayed-Al-Naqshbandi-Ibtihalat',
    file: 'الشيخ سيد النقشبندى   جلسه خاصة نادرة جداً من منزله بـِ طنطا .. فترة السبعينيات   حصريًا لأول مرة.mp3',
    durationSeconds: 2738
  },

  // ── 3. الشيخ محمد عمران (ابتهالات الفجر والأسحار — صوت خالص) ───────────
  {
    id: 'omran-fil-layl-ashar',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'في الليل يا رب وفي الأسحار',
    subtitle: 'من أخشع ابتهالات الفجر في إذاعة القرآن الكريم',
    category: 'fajr',
    archiveId: '20230916_20230916_0318',
    file: '001  - فى الليل يارب وفى الأسحار  الشيخ محمد عمران  جودة عالية HD.mp3',
    durationSeconds: 226,
    featured: true
  },
  {
    id: 'omran-subhan-man-anat',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'سبحان من عنت الوجوه لوجهه',
    subtitle: 'تسجيل نادر عام ١٩٩٣ بصوت خاشع نقي',
    category: 'munajah',
    archiveId: '20230916_20230916_0318',
    file: '005  سبحان من عنت الوجوة لوجهه - الشيخ محمد عمران - فيديو نادر عام 1993.mp3',
    durationSeconds: 230
  },
  {
    id: 'omran-lutf-khafi',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'فكم لله من لطف خفيّ',
    subtitle: 'ابتهال يبعث السكينة والرضا في القلب',
    category: 'munajah',
    archiveId: '20230916_20230916_0318',
    file: '006  فكم لله من لطف خفيٍّ إبتهال للشيخ محمد عمران.mp3',
    durationSeconds: 262
  },
  {
    id: 'omran-ilahi-in-yakun',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'إلهي إن يكن ذنبي عظيماً',
    subtitle: 'ابتهال التوبة والرجاء في عفو الله',
    category: 'munajah',
    archiveId: '2071215',
    file: '01 - إبتهال 270214 -- إلهى . إن يكن ذنبى عظيما -- محمد عمران.mp3',
    durationSeconds: 239
  },
  {
    id: 'omran-munajah-fajr',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'مناجاة وتضرّع وتبتّل — ابتهالات الفجر',
    subtitle: 'باقة فجرية خاشعة بصوت نقي',
    category: 'fajr',
    archiveId: '20230916_20230916_0318',
    file: '007  مناجاة وتضرع وتبتُل من الشيخ محمد عمران  ابتهالات الفجر  جودة عالية HD.mp3',
    durationSeconds: 1053
  },
  {
    id: 'omran-ya-sayyid-alkawnayn',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'يا سيد الكونين (تسجيل نادر ١٩٩٣)',
    subtitle: 'في مدح النبي ﷺ بالصوت الخالص',
    category: 'prophetic',
    archiveId: '20230916_20230916_0318',
    file: '008  يا سلام على النوادر  فيديو للشيخ محمد عمران ابتهال نادر ياسيد الكونين عام 1993 روائع ونوادر.mp3',
    durationSeconds: 545
  },
  {
    id: 'omran-ya-ayyuha-mukhtar',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'يا أيها المختار',
    subtitle: 'مقطع ابتهال قصير في حب رسول الله ﷺ',
    category: 'prophetic',
    archiveId: '2071215',
    file: '07 - إبتهال 060414 -- م . يا أيها المختار -- محمد عمران.mp3',
    durationSeconds: 71
  },
  {
    id: 'omran-hussein-1979',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'ابتهال نادر من مسجد الإمام الحسين ١٩٧٩',
    subtitle: 'تسجيل مسجدي حي بالصوت الخالص',
    category: 'rare',
    archiveId: '2071215',
    file: '03 - الشيخ محمد عمران _ فيديو نـادر مِن مسجد الإمام الحسين - القاهرة _ عام  1979 م.mp3',
    durationSeconds: 390
  },
  {
    id: 'omran-radio-hour',
    sheikhId: 'omran',
    sheikhName: 'الشيخ محمد عمران',
    title: 'ساعة من أجمل ابتهالات إذاعة القرآن الكريم',
    subtitle: 'باقة متواصلة لقيام الليل والفجر (٥٠ دقيقة)',
    category: 'fajr',
    archiveId: '20230916_20230916_0318',
    file: '004  ساعة من اجمل و اروع ابتهالات اذاعة القرآن الكريم - الشيخ محمد عمران - جودة عالية.mp3',
    durationSeconds: 3010
  },

  // ── 4. الشيخ طه الفشني (إمام الابتهالات الإذاعية — صوت خالص) ───────────
  {
    id: 'fashni-subhan-man-tanu',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'سبحان من تعنو الوجوه لوجهه',
    subtitle: 'ابتهال إذاعي أصيل بصوت طه الفشني',
    category: 'munajah',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'سبحان من تعنوا الوجوه لوجهه   طه الفشني   ابتهالات.mp3',
    durationSeconds: 204
  },
  {
    id: 'fashni-salla-allah',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'صلى الله على محمد ﷺ',
    subtitle: 'صلاة ومديح نبوي خالص بالصوت الفردي',
    category: 'prophetic',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'صلى الله على محمد   طه الفشني   ابتهالات.mp3',
    durationSeconds: 148
  },
  {
    id: 'fashni-mawlaya-katabta',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'مولاي كتبت رحمة الناس عليك',
    subtitle: 'ابتهال خاشع في الرجاء ورحمة الله',
    category: 'munajah',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'مولاى كتبت رحمة الناس عليك   طه الفشني   ابتهالات.mp3',
    durationSeconds: 218
  },
  {
    id: 'fashni-malik-almulk',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'مالك الملك',
    subtitle: 'ابتهال فجر إذاعي خالص',
    category: 'fajr',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'مالك الملك   طه الفشني   ابتهالات.mp3',
    durationSeconds: 303
  },
  {
    id: 'fashni-ma-bayna-minbarihi',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'ما بين منبره والقبر قف أدباً',
    subtitle: 'أبيات مؤثرة في الروضة الشريفة بالصوت الخالص',
    category: 'prophetic',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'ما بين منبره والقبر قف أدبا   طه الفشني   ابتهالات.mp3',
    durationSeconds: 267
  },
  {
    id: 'fashni-ard-alhijaz',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'لي فيك يا أرض الحجاز حبيب',
    subtitle: 'شوق إلى المدينة المنورة بالصوت النقي',
    category: 'prophetic',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'لي فيك يا أرض الحجاز حبيب   طه الفشني   ابتهالات.mp3',
    durationSeconds: 293
  },
  {
    id: 'fashni-ya-man-yurja',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'يا من يُرجى في القيامة',
    subtitle: 'مناجاة وتضرّع بصوت طه الفشني',
    category: 'munajah',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'يا من يرجى في القيامة   طه الفشني   ابتهالات.mp3',
    durationSeconds: 335
  },
  {
    id: 'fashni-ya-nabi-alhuda',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'يا نبي الهدى تحية قلب',
    subtitle: 'تحية ومدح للنبي ﷺ بدون موسيقى',
    category: 'prophetic',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'يا نبى الهدى تحية قلب   طه الفشني   ابتهالات.mp3',
    durationSeconds: 247
  },
  {
    id: 'fashni-shahr-alsawm',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'شهر الصوم',
    subtitle: 'من أجمل ابتهالات شهر رمضان المبارك',
    category: 'ramadan',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'شهر الصوم   طه الفشني   ابتهالات.mp3',
    durationSeconds: 741
  },
  {
    id: 'fashni-wasf-rasul-1948',
    sheikhId: 'fashni',
    sheikhName: 'الشيخ طه الفشني',
    title: 'وصف رسول الله ﷺ — مسجد المرسي أبو العباس ١٩٤٨',
    subtitle: 'تسجيل تاريخي نادر من الإسكندرية بالصوت الخالص',
    category: 'rare',
    archiveId: 'Sheikh-Taha-Al-Fashni-Ibtihalat',
    file: 'وصف رسول الله   طه الفشني   مسجد المرسي ابو العباس - 1948 م.mp3',
    durationSeconds: 1607
  },

  // ── 5. الشيخ محمد الطوخي (شعائر الفجر الحيّة فقط — بدون موسيقى) ────────
  {
    id: 'toukhy-ya-rabb-bilmustafa',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'يا رب بالمصطفى بلغ مقاصدنا',
    subtitle: 'من قصيدة البردة بالصوت الفردي الخالص',
    category: 'prophetic',
    archiveId: '3baqera',
    file: 'يارب بالمصطفى بلغ مقاصدنا   محمد الطوخي   ابتهالات   استوديو.mp3',
    durationSeconds: 150
  },
  {
    id: 'toukhy-ridaka-yughnini',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'رضاك يغنيني — شعائر الفجر',
    subtitle: 'مقطع فجري خاشع بالصوت الفردي',
    category: 'fajr',
    archiveId: '3baqera',
    file: 'رضاك يغنينى   الشيخ محمد الطوخي   شعائر الفجر.mp3',
    durationSeconds: 78
  },
  {
    id: 'toukhy-shahr-altuqa',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'شهر التقى — شعائر الفجر',
    subtitle: 'نفحات رمضانية قبل أذان الفجر',
    category: 'ramadan',
    archiveId: '3baqera',
    file: 'شهر التقى   الشيخ محمد الطوخي   شعائر الفجر.mp3',
    durationSeconds: 112
  },
  {
    id: 'toukhy-ramadan-nur-alqulub',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'رمضان يا نور القلوب — شعائر الفجر',
    subtitle: 'ابتهال فجر رمضاني حي من إذاعة القرآن',
    category: 'ramadan',
    archiveId: '3baqera',
    file: 'رمضان يانور القلوب   الشيخ محمد الطوخي   شعائر الفجر.mp3',
    durationSeconds: 914
  },
  {
    id: 'toukhy-nur-atalla-hussein',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'نور أطل على الورى فهداه — مسجد الحسين',
    subtitle: 'شعائر الفجر في مدح النبي ﷺ بالصوت الخالص',
    category: 'prophetic',
    archiveId: '3baqera',
    file: 'نور أطل على الورى فهداه   الشيخ محمد الطوخي   مسجد الحسين.mp3',
    durationSeconds: 567
  },
  {
    id: 'toukhy-ya-nur-kull-nur',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'يا نور كل نور — شعائر الفجر',
    subtitle: 'ابتهال الفجر الخاشع',
    category: 'fajr',
    archiveId: '3baqera',
    file: 'يانور كل نور   الشيخ محمد الطوخى   شعائر الفجر.mp3',
    durationSeconds: 596
  },
  {
    id: 'toukhy-man-li-siwak-ramadan',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'من لي سواك — شعائر فجر رمضان',
    subtitle: 'تضرّع ومناجاة في ليالي رمضان',
    category: 'ramadan',
    archiveId: '3baqera',
    file: 'من لى سواك _ تسجيل آخر   الشيخ محمد الطوخي   شعائر الفجر.mp3',
    durationSeconds: 847
  },
  {
    id: 'toukhy-in-ajaza-altabib',
    sheikhId: 'toukhy',
    sheikhName: 'الشيخ محمد الطوخي',
    title: 'إن عجز الطبيب — شعائر الفجر',
    subtitle: 'ابتهال الشفاء والتوكل على الله',
    category: 'munajah',
    archiveId: '3baqera',
    file: 'إن عجز الطبيب   الشيخ محمد الطوخى   شعائر الفجر.mp3',
    durationSeconds: 939
  },

  // ── 6. الشيخ كامل يوسف البهتيمي (روائع البردة والابتهال الخالص) ─────────
  {
    id: 'bahtimi-ya-rabb-bilmustafa',
    sheikhId: 'bahtimi',
    sheikhName: 'الشيخ كامل يوسف البهتيمي',
    title: 'يا رب بالمصطفى بلغ مقاصدنا (من البردة)',
    subtitle: 'مطلع وختام قصيدة البردة بصوت خالص نقي بلا أي موسيقى',
    category: 'prophetic',
    archiveId: '2071215',
    file: '03 - يارب بالمصطفى بلغ مقاصدنا - الشيخ كامل يوسف البهتيمي.mp3',
    durationSeconds: 202,
    featured: true
  },
  {
    id: 'bahtimi-ya-rabb-saidna',
    sheikhId: 'bahtimi',
    sheikhName: 'الشيخ كامل يوسف البهتيمي',
    title: 'يا رب ساعدنا واهدينا',
    subtitle: 'دعاء وابتهال قصير صادق النبرة',
    category: 'munajah',
    archiveId: '2071215',
    file: '01 - يا رب ساعدنا واهدينا - الشيخ كامل يوسف البهتيمي.mp3',
    durationSeconds: 180
  },
  {
    id: 'bahtimi-hal-ghayr-babika',
    sheikhId: 'bahtimi',
    sheikhName: 'الشيخ كامل يوسف البهتيمي',
    title: 'هل غير بابك للمؤمّل باب',
    subtitle: 'مناجاة خالصة تفيض بالخشوع',
    category: 'munajah',
    archiveId: '2071215',
    file: '04 - هل غير بابك للمؤمل باب - الشيخ كامل يوسف البهتيمي.mp3',
    durationSeconds: 275
  },
  {
    id: 'bahtimi-ya-nabiyan-samat',
    sheikhId: 'bahtimi',
    sheikhName: 'الشيخ كامل يوسف البهتيمي',
    title: 'يا نبياً سمت بك العلياء',
    subtitle: 'مدح نبوي خالص بالصوت فقط',
    category: 'prophetic',
    archiveId: '2071215',
    file: '02 - يا نبيا سمت بك العلياء - الشيخ كامل يوسف البهتيمي.mp3',
    durationSeconds: 453
  },
  {
    id: 'bahtimi-rasul-alnur',
    sheikhId: 'bahtimi',
    sheikhName: 'الشيخ كامل يوسف البهتيمي',
    title: 'رسول النور بددت الظلام',
    subtitle: 'في مدح رسول الله ﷺ بالصوت الخالص',
    category: 'prophetic',
    archiveId: '2071215',
    file: '06 - رسول النور بددت الظلام - الشيخ كامل يوسف البهتيمي.mp3',
    durationSeconds: 283
  },
  {
    id: 'bahtimi-bidhikr-muhammad',
    sheikhId: 'bahtimi',
    sheikhName: 'الشيخ كامل يوسف البهتيمي',
    title: 'بذكر محمد تحيا القلوب ﷺ',
    subtitle: 'ابتهال نادر بصوت القارئ والمبتهل الكبير',
    category: 'prophetic',
    archiveId: '2071215',
    file: '13 - بذكر محمد تحيا القلوب - الشيخ كامل يوسف البهتيمي.mp3',
    durationSeconds: 480
  },

  // ── 7. الشيخ سعيد حافظ (تسجيلات المساجد والفجر الخالصة فقط) ─────────────
  {
    id: 'saeed-ya-rabb-bilmustafa',
    sheikhId: 'saeed-hafez',
    sheikhName: 'الشيخ سعيد حافظ',
    title: 'يا رب بالمصطفى بلغ مقاصدنا + حبيب الله شرفت الوجود (١٩٨٥)',
    subtitle: 'من البردة الشريفة والمدح النبوي — صوت خالص بدون موسيقى',
    category: 'prophetic',
    archiveId: 'Sheikh-Saeed-Hafez-Ibtihalat',
    file: 'يارب بالمصطفي بلغ مقاصدنا + حبيب الله شرفت الوجود   سعيد حافظ .. 24-11-1985 م   حصريًا.mp3',
    durationSeconds: 651
  },
  {
    id: 'saeed-laylah-hazzat',
    sheikhId: 'saeed-hafez',
    sheikhName: 'الشيخ سعيد حافظ',
    title: 'في ليلة هزّت الدنيا عجائبها — ابتهالات الفجر',
    subtitle: 'شعائر الفجر بالصوت الخالص',
    category: 'fajr',
    archiveId: '2071215',
    file: '1 - إبتهالات و تواشيح الفجر -- فى ليلة هزت الدنيا عجائبها -- سعيد حافظ.mp3',
    durationSeconds: 634
  },
  {
    id: 'saeed-fajr-071215',
    sheikhId: 'saeed-hafez',
    sheikhName: 'الشيخ سعيد حافظ',
    title: 'ابتهالات الفجر الخاشعة',
    subtitle: 'تسجيل فجري حي من إذاعة القرآن الكريم',
    category: 'fajr',
    archiveId: '2071215',
    file: '2 - تواشيح و إبتهالات الفجر 071215 -- سعيد حافظ.mp3',
    durationSeconds: 772
  },
  {
    id: 'saeed-sayida-zainab-2015',
    sheikhId: 'saeed-hafez',
    sheikhName: 'الشيخ سعيد حافظ',
    title: 'يا أيها المختار — مسجد السيدة زينب',
    subtitle: 'آخر ابتهال قدّمه الشيخ في حياته بالمسجد (٢٠١٥)',
    category: 'rare',
    archiveId: 'Sheikh-Saeed-Hafez-Ibtihalat',
    file: 'يآيها المختار   سعيد حافظ .. مسجد السيدة زينب   آخر عمل يقدمه الشيخ فِي حياته .. 31-8-2015 م.mp3',
    durationSeconds: 946
  },

  // ── 8. نوادر مبتهلي الإذاعة المصرية (صوت خالص من المساجد والإذاعة) ──────
  {
    id: 'helbawi-ma-li-siwak',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ محمد الهلباوي',
    title: 'يا رب ما لي في الوجود سواك',
    subtitle: 'الشيخ محمد الهلباوي — ابتهال قصير خاشع',
    category: 'munajah',
    archiveId: '2071215',
    file: '14 - إبتهال  -- يا رب مالى فى الوجود سواك -- محمد الهلباوى.mp3',
    durationSeconds: 111
  },
  {
    id: 'helbawi-alnoor-1988',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ محمد الهلباوي',
    title: 'ابتهال نادر من مسجد النور بالعباسية ١٩٨٨',
    subtitle: 'الشيخ محمد الهلباوي — تسجيل حي نادر',
    category: 'rare',
    archiveId: '2071215',
    file: '02 - الشيخ محمد الهلباوى _ فيديو نـادر مِن مسجد النور بـ العباسية _ عام 1988 م.mp3',
    durationSeconds: 250
  },
  {
    id: 'iskandarani-minya-1984',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ إبراهيم الإسكندراني',
    title: 'ابتهال نادر من مسجد الرحمن بالمنيا ١٩٨٤',
    subtitle: 'الشيخ إبراهيم الإسكندراني — صوت خالص من المسجد',
    category: 'rare',
    archiveId: '2071215',
    file: '05 - الشيخ إبراهيم الإسكندراني _ فيديو نـادر مِن مسجد الرحمن بـ المنيا _ عام 1984 م.mp3',
    durationSeconds: 330
  },
  {
    id: 'samkari-jawf-alduja',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ إسماعيل السمكري',
    title: 'إلهي جئت في جوف الدجى متضرعاً',
    subtitle: 'الشيخ إسماعيل السمكري — مناجاة السحر',
    category: 'fajr',
    archiveId: '2071215',
    file: '03 - إلهى جئت فى جوف الدجى متضرعا _ الشيخ اسماعيل السمكرى _ ابتهال نادر .. حصريًا.mp3',
    durationSeconds: 210
  },
  {
    id: 'samkari-yujib-almudtarr',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ إسماعيل السمكري',
    title: 'يا من يجيب دعا المضطر في الظلم',
    subtitle: 'الشيخ إسماعيل السمكري — ابتهال فجر نادر',
    category: 'munajah',
    archiveId: '2071215',
    file: '05 - يا من يجيب دعا المضطر في الظلم _ الشيخ اسماعيل السمكرى _ ابتهال نادر .. حصريًا.mp3',
    durationSeconds: 215
  },
  {
    id: 'ali-mahmoud-sabah-hussein',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ علي محمود',
    title: 'لك الصباح — مسجد الإمام الحسين',
    subtitle: 'الشيخ علي محمود — إمام المبتهلين والمنشدين الأوائل',
    category: 'rare',
    archiveId: '3baqera_a-mahmoud',
    file: 'لك الصباح من الحسين.mp3',
    durationSeconds: 765
  },
  {
    id: 'hasan-qasim-ila-alrahman',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ حسن قاسم',
    title: 'إلى الرحمن تبتهل القلوب',
    subtitle: 'الشيخ حسن قاسم — ابتهال إذاعي قصير خالص',
    category: 'fajr',
    archiveId: '2071215',
    file: '24 - إلى الرحمن تبتهل القلوب -- حسن قاسم.mp3',
    durationSeconds: 101
  },
  {
    id: 'mamdouh-nafisa-1993',
    sheikhId: 'radio-masters',
    sheikhName: 'الشيخ ممدوح عبد الجليل',
    title: 'ابتهال نادر من مسجد السيدة نفيسة ١٩٩٣',
    subtitle: 'الشيخ ممدوح عبد الجليل — تسجيل حي بالصوت الخالص',
    category: 'rare',
    archiveId: '2071215',
    file: '29 - الشيخ ممدوح عبدالجليل _ فيديو نادر من مسجد السيدة نفيسة - القاهرة _ عام 1993 م.mp3',
    durationSeconds: 317
  }
]

/** Deterministic daily featured pure-voice Ibtihal. */
export function ibtihalOfTheDay(now: Date = new Date()): IbtihalItem {
  const pool = IBTIHALAT.filter((x) => x.featured)
  const list = pool.length > 0 ? pool : IBTIHALAT
  const dayNum = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000)
  return list[Math.abs(dayNum) % list.length]
}

export function ibtihalatCountBySheikh(sheikhId: string): number {
  return IBTIHALAT.filter((x) => x.sheikhId === sheikhId).length
}

/**
 * ابتهالات من قنوات يوتيوب، بأسماء المبتهلين كما اختارها هو.
 *
 * These are listed at runtime from the channel, not typed in: a channel keeps
 * uploading. `only` is a title filter for the pages that mix forms — the
 * Fahni heritage page carries موشح and the Naqshbandi family page carries his
 * Quran recitations and nasheeds, and he asked for the ابتهال uploads only.
 *
 * No music: he picked these channels himself on that basis. Nothing here is
 * claimed to be audited by us.
 */
export interface IbtihalSource {
  id: string
  name: string
  handle: string
  bio: string
  only?: RegExp
}

export const IBTIHAL_SOURCES: IbtihalSource[] = [
  { id: 'src-tobar', name: 'نصر الدين طوبار', handle: '@Nasereldendoubar', bio: 'تسجيلات إذاعية بصوته' },
  { id: 'src-torath', name: 'تراث المبتهلين', handle: '@torathalmobtahlen', bio: 'أرشيف ابتهالات الإذاعة' },
  { id: 'src-naqshbandi', name: 'سيد النقشبندي', handle: '@الشيخسيدالنقشبندي-و9ز', bio: 'أرشيف صوتي للنقشبندي' },
  {
    id: 'src-naqshbandi-family',
    name: 'صفحة عائلة النقشبندي',
    handle: '@belalelnakshabandy7298',
    bio: 'ابتهالات فقط — الصفحة فيها تلاوات وأناشيد كمان',
    only: /ابتهال/
  },
  {
    id: 'src-fahni',
    name: 'تراث طه الفشني',
    handle: '@تراثالشيخطهالفشني',
    bio: 'ابتهالات فقط — من غير الموشحات',
    only: /ابتهال/
  },
  { id: 'src-hassan', name: 'حسن قاسم', handle: '@hassan_qassem', bio: 'ابتهالات بصوته' }
]

/**
 * البردة: «مولاي صلّي وسلّم دائماً أبداً» — خمس تسجيلات بأصوات مختلفة،
 * كلها بصوت ومجموعة من غير آلات، وهو اللي اختارها.
 */
export const BURDA_VIDEOS: Array<{ videoId: string; mubtahil: string; note: string }> = [
  { videoId: '0nEWux7NFBI', mubtahil: 'عبد العظيم العطواني', note: 'تسبيع' },
  { videoId: 'eLCblYqIfZw', mubtahil: 'سيد النقشبندي', note: 'تسجيل الإذاعة' },
  { videoId: 'QqFGUA4aZuU', mubtahil: 'جهاد الكالوتي', note: 'تسجيل إذاعي' },
  { videoId: 'HTQLZr1i5LI', mubtahil: 'د. محمد وسام', note: 'تسجيل' },
  { videoId: 'nN1zsRRujBY', mubtahil: 'محمد الطوخي', note: 'تسجيل' }
]

export const BURDA_TITLE = 'البردة — مولاي صلّي وسلّم دائماً أبداً'
