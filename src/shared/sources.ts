/**
 * المصادر والتراخيص — the single list the page and NOTICE.md both answer to.
 *
 * Every row here is a source the app actually ships or streams, with the
 * licence we read and what (if anything) we changed. Nothing is added to this
 * list unless it is documented; anything shipped without a documented licence
 * is listed at the bottom as a gap instead of being given a licence it may not
 * have.
 */
export interface SourceEntry {
  id: string
  title: string
  use: string
  url: string
  licence: string
  licenceUrl?: string
  changed: string
}

export const SOURCES: SourceEntry[] = [
  {
    id: 'quran-text',
    title: 'نص القرآن الكريم',
    use: 'المصحف كاملًا، ٦٢٣٦ آية، ومنه رموز الوقف (صلى ۖ، قلى ۗ…)',
    url: 'https://tanzil.net/download/',
    licence: 'CC BY 3.0',
    licenceUrl: 'https://tanzil.net/docs/text_license',
    changed: 'لا شيء — النص زي ما هو، والرموز من نفس التنزيل بخيار «Include pause marks»'
  },
  {
    id: 'quran-meta',
    title: 'بيانات صفحات القرآن وأجزائه',
    use: '٦٠٤ صفحة، ٣٠ جزءًا، وحدود السور',
    url: 'https://tanzil.net/download/',
    licence: 'CC BY (حسب ملف quran-data.xml)',
    licenceUrl: 'https://tanzil.net/docs/text_license',
    changed: 'لا شيء — تقسيم السطور جوه الصفحة من عندنا، مش من الملف'
  },
  {
    id: 'amiri',
    title: 'خط Amiri Quran',
    use: 'خط المصحف',
    url: 'https://github.com/aliftype/amiri',
    licence: 'SIL Open Font License 1.1',
    licenceUrl: 'https://openfontlicense.org',
    changed: 'لا شيء — الخط مشحون كما هو'
  },
  {
    id: 'cairo',
    title: 'خط Cairo',
    use: 'خط الواجهة',
    url: 'https://github.com/googlefonts/cairo',
    licence: 'SIL Open Font License 1.1',
    licenceUrl: 'https://openfontlicense.org',
    changed: 'لا شيء'
  },
  {
    id: 'aref',
    title: 'خط Aref Ruqaa',
    use: 'خط العناوين',
    url: 'https://github.com/aliftype/aref-ruqaa',
    licence: 'SIL Open Font License 1.1',
    licenceUrl: 'https://openfontlicense.org',
    changed: 'لا شيء'
  },
  {
    id: 'hadith',
    title: 'صحيح البخاري وصحيح مسلم',
    use: 'كتب الحديث الكاملة داخل المكتبة',
    url: 'https://github.com/fawazahmed0/hadith-api',
    licence: 'Unlicense (ملك عام)',
    licenceUrl: 'https://unlicense.org',
    changed: 'لا تغيير على النص. اللي مش في المصدر (أسماء الأبواب العربية) مش مكتوب عندنا.'
  },
  {
    // الأربعة دول من مستودع تاني، ومفيهوش ملف ترخيص. السطر هنا لازم يقول ده
    // بالظبط زي NOTICE.md وملف docs/third-party-sources.json — مفيش رخصة
    // بتتخترع، ومفيش كتاب بيتشال.
    id: 'hadith-other',
    title: 'رياض الصالحين، بلوغ المرام، الأدب المفرد، الأربعون النووية',
    use: 'كتب الحديث الأربعة الباقية في المكتبة',
    url: 'https://github.com/AhmedBaset/hadith-json',
    licence: 'UNVERIFIED — مفيش ملف ترخيص في المستودع',
    changed: 'غير معروف.'
  },
  {
    id: 'qisas',
    title: 'قصص الأنبياء لابن كثير',
    use: 'كتاب كامل في المكتبة، ٨٥ بابًا',
    url: 'https://ar.wikisource.org/wiki/قصص_الأنبياء_لابن_كثير/الجزء_الأول',
    licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    changed: 'إعادة تنسيق الفقرات فقط — النص غير مشكول كما هو'
  },
  {
    id: 'adhan-voices',
    title: 'أصوات الأذان',
    use: 'أذان الصلوات الخمس أوفلاين (أربعة أصوات + تكبيرة)',
    url: 'https://islamhouse.com/ar/audios/808260/',
    licence: 'مجموعة «الأذان بأصوات متعددة» من IslamHouse — منسوبة بأسماء المؤذنين كما نشرها الموقع',
    licenceUrl: 'https://islamhouse.com/ar/audios/808260/',
    changed: 'من غير تعديل — كل ملف زي ما نُشر'
  },
  {
    id: 'umm-al-qura',
    title: 'التاريخ الهجري',
    use: 'التقويم الهجري في كل شاشة (اليوم، الأيام البيض، رمضان، عرفة)',
    url: 'https://github.com/dralshehri/hijridate',
    licence: 'تقويم أم القرى الرسمي (KACST) — البيانات من مكتبة hijridate برخصة MIT',
    licenceUrl: 'https://github.com/dralshehri/hijridate/blob/main/LICENSE',
    changed: 'مفيش — تواريخ بدايات الشهور محفوظة زي ما هي'
  },
  {
    id: 'hisn',
    title: 'الأذكار والأدعية',
    use: 'أذكار الصباح والمساء، وأذكار بعد الصلاة، وأدعية المواقف',
    url: 'https://www.hisnmuslim.com',
    licence: 'من كتاب «حصن المسلم» للقحطاني، وكل نص معاه مرجعه',
    licenceUrl: 'https://www.hisnmuslim.com',
    changed: 'الاختيار والترتيب من الكتاب'
  },
  {
    id: 'mp3quran',
    title: 'التلاوات الصوتية',
    use: 'تلاوة المصحف وتنزيلها للاستماع أوفلاين',
    url: 'https://mp3quran.net',
    licence: 'بث من عندهم وقت التشغيل — مش متضمّن في التطبيق',
    licenceUrl: 'https://mp3quran.net',
    changed: 'لا شيء'
  }
]
