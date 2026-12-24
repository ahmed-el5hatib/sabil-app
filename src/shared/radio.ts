/**
 * Curated live Quran Radio catalog — centered around Cairo Quran Radio
 * (إذاعة القرآن الكريم من القاهرة) plus official mp3quran.net / Qurango streams.
 *
 * Shared single-source between Desktop and Android.
 */

export type RadioCategory = 'quran' | 'adhkar' | 'lectures'

export interface RadioStation {
  id: string
  name: string
  subtitle: string
  category: RadioCategory
  url: string
  featured?: boolean
}

export const RADIO_CATEGORIES: Array<{ id: RadioCategory | 'all' | 'fav'; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'quran', label: 'قرآن' },
  { id: 'adhkar', label: 'أذكار' },
  { id: 'lectures', label: 'محاضرات' },
  { id: 'fav', label: 'المفضلة' }
]

/**
 * قراءة مفضلة الإذاعة من اللي محفوظ.
 *
 * أول تشغيل كان بيرجّع «إذاعة القرآن من القاهرة» كأنها مفضلة، فالمستخدم بيفتح
 * التطبيق ويلاقي «المفضلة ١» وهو ماضافش حاجة. المفضلة بتعكس فعل المستخدم بس:
 * مفيش حاجة محفوظة = مفيش مفضلة.
 */
export function parseFavouriteRadioIds(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === 'string')
  } catch {
    return []
  }
}

export const RADIO_STATIONS: RadioStation[] = [
  // 1. Live National & General Broadcasts
  {
    id: 'cairo-quran',
    name: 'إذاعة القرآن الكريم من القاهرة',
    subtitle: 'البث المباشر لإذاعة القرآن الكريم المصرية على مدار الساعة',
    category: 'quran',
    url: 'https://stream.radiojar.com/8s5u5tpdtwzuv',
    featured: true
  },
  {
    id: 'saudi-quran',
    name: 'إذاعة القرآن الكريم — السعودية',
    subtitle: 'البث المباشر لإذاعة القرآن الكريم من المملكة العربية السعودية',
    category: 'quran',
    url: 'https://stream.radiojar.com/0tpy1h0kxtzuv'
  },
  {
    id: 'mix-quran',
    name: 'الإذاعة العامة المتنوعة',
    subtitle: 'تلاوات متواصلة لنخبة من كبار قراء العالم الإسلامي',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mix'
  },
  {
    id: 'khushoo',
    name: 'إذاعة تلاوات خاشعة',
    subtitle: 'تلاوات مؤثرة تبعث الطمأنينة والخشوع',
    category: 'adhkar',
    url: 'https://backup.qurango.net/radio/salma'
  },
  {
    id: 'sakeenah',
    name: 'إذاعة آيات السكينة',
    subtitle: 'آيات مختارة لهدوء النفس وراحة القلب',
    category: 'adhkar',
    url: 'https://backup.qurango.net/radio/sakeenah'
  },
  {
    id: 'baqarah',
    name: 'إذاعة سورة البقرة المتواصلة',
    subtitle: 'سورة البقرة كاملة بأصوات متعددة طوال اليوم',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/albaqarah'
  },

  // 2. Egyptian Golden Generation
  {
    id: 'minshawi-murattal',
    name: 'الشيخ محمد صديق المنشاوي (مرتّل)',
    subtitle: 'المصحف المرتّل بصوت القارئ الخاشع',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mohammed_siddiq_alminshawi'
  },
  {
    id: 'minshawi-mujawwad',
    name: 'الشيخ محمد صديق المنشاوي (مجوّد)',
    subtitle: 'تلاوات مجوّدة نادرة من تراث الإذاعة المصرية',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mohammed_siddiq_alminshawi_mojawwad'
  },
  {
    id: 'hussary-murattal',
    name: 'الشيخ محمود خليل الحصري (مرتّل)',
    subtitle: 'المصحف المرتّل — ضبط وإتقان للتلاوة والحفظ',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mahmoud_khalil_alhussary'
  },
  {
    id: 'hussary-mujawwad',
    name: 'الشيخ محمود خليل الحصري (مجوّد)',
    subtitle: 'المصحف المجوّد من إذاعة القرآن المصرية',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mahmoud_khalil_alhussary_mojawwad'
  },
  {
    id: 'abdulbasit-mujawwad',
    name: 'الشيخ عبدالباسط عبدالصمد (مجوّد)',
    subtitle: 'أعذب التلاوات المجوّدة من روائع الإذاعة المصرية',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/abdulbasit_abdulsamad_mojawwad'
  },
  {
    id: 'abdulbasit-murattal',
    name: 'الشيخ عبدالباسط عبدالصمد (مرتّل)',
    subtitle: 'المصحف المرتّل برواية حفص عن عاصم',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/abdulbasit_abdulsamad'
  },
  {
    id: 'mustafa-ismail',
    name: 'الشيخ مصطفى إسماعيل',
    subtitle: 'روائع التلاوة المصرية الخالدة',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mustafa_ismail'
  },
  {
    id: 'banna-mujawwad',
    name: 'الشيخ محمود علي البنا (مجوّد)',
    subtitle: 'تلاوات مجوّدة هادئة وراقية',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mahmoud_ali__albanna_mojawwad'
  },
  {
    id: 'tablawi',
    name: 'الشيخ محمد محمود الطبلاوي',
    subtitle: 'تلاوات مختارة من مدرسة التلاوة المصرية',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mohammad_altablaway'
  },

  // 3. Haramain & Contemporary Reciters
  {
    id: 'sudais',
    name: 'الشيخ عبدالرحمن السديس',
    subtitle: 'تلاوات من الحرم المكي الشريف',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/abdulrahman_alsudaes'
  },
  {
    id: 'maher',
    name: 'الشيخ ماهر المعيقلي',
    subtitle: 'المصحف المرتّل من الحرم المكي',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/maher'
  },
  {
    id: 'afasy',
    name: 'الشيخ مشاري راشد العفاسي',
    subtitle: 'المصحف المرتّل العذب',
    category: 'quran',
    url: 'https://backup.qurango.net/radio/mishary_alafasi'
  },

  // 4. Tafsir, Seerah, Adhkar, Ruqyah & Fatwa
  {
    id: 'tafseer',
    name: 'إذاعة تفسير القرآن الكريم',
    subtitle: 'دروس وتفسير متواصل لآيات كتاب الله',
    category: 'lectures',
    url: 'https://backup.qurango.net/radio/tafseer'
  },
  {
    id: 'mukhtasar-tafseer',
    name: 'المختصر في تفسير القرآن الكريم',
    subtitle: 'تفسير موجز وميسّر للآيات',
    category: 'lectures',
    url: 'https://backup.qurango.net/radio/mukhtasartafsir'
  },
  {
    id: 'seerah-400',
    name: 'في ظلال السيرة النبوية',
    subtitle: '٤٠٠ حلقة متواصلة في سيرة النبي ﷺ',
    category: 'lectures',
    url: 'https://backup.qurango.net/radio/fi_zilal_alsiyra'
  },
  {
    id: 'adhkar-sabah',
    name: 'إذاعة أذكار الصباح',
    subtitle: 'أذكار الصباح مسموعة بصوت هادئ',
    category: 'adhkar',
    url: 'https://backup.qurango.net/radio/athkar_sabah'
  },
  {
    id: 'adhkar-masa',
    name: 'إذاعة أذكار المساء',
    subtitle: 'أذكار المساء مسموعة لسكينة المساء',
    category: 'adhkar',
    url: 'https://backup.qurango.net/radio/athkar_masa'
  },
  {
    id: 'ruqyah',
    name: 'إذاعة الرقية الشرعية',
    subtitle: 'الرقية الشرعية من الكتاب والسنة',
    category: 'adhkar',
    url: 'https://backup.qurango.net/radio/roqiah'
  },
  {
    id: 'fatwa',
    name: 'إذاعة الفتاوى العامة',
    subtitle: 'إجابات شرعية ميسّرة على أسئلة الناس',
    category: 'lectures',
    url: 'https://backup.qurango.net/radio/fatwa'
  }
]

/**
 * بث مباشر من يوتيوب بدل ما ندور على روابط بث بتتكسر.
 *
 * Each entry is read at runtime: the app asks the channel for its live video,
 * and says so plainly when the channel is not broadcasting. Only channels that
 * answered as live when this list was written are here.
 */
export interface LiveRadioChannel {
  id: string
  name: string
  handle: string
  note: string
}

export const LIVE_RADIO_CHANNELS: LiveRadioChannel[] = [
  {
    id: 'live-cairo',
    name: 'إذاعة القرآن الكريم من القاهرة',
    handle: '@Quran_Radio_EG',
    note: 'بث القناة الرسمية على يوتيوب'
  },
  {
    id: 'live-makkah',
    name: 'قناة القرآن الكريم — مكة',
    handle: '@SaudiQuranTv',
    note: 'بث الحرم المكي'
  },
  {
    id: 'live-holy',
    name: 'القرآن الكريم مباشر',
    handle: '@Holy_Quran_live',
    note: 'بث متواصل'
  }
]
