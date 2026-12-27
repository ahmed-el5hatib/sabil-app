/**
 * متى نتجاهل طلب فحص تحديث.
 *
 * فحص جديد وهو شغّال أصلًا مالوش لازمة، وأخطر من كده: لو التحديث اتنزّل ومستني
 * إعادة تشغيل، الفحص بيقلب الحالة لـ«بيتحقق» وبعدها «مفيش تحديث»، فيختفي سطر
 * «تحديث جاهز — أعد التشغيل» من غير ما المستخدم يعمل أي حاجة.
 *
 * الملف ده مفيهوش أي استيراد وقت التشغيل، عشان الاختبارات تقدر تختبره من غير Electron.
 */
import type { UpdateStatus } from './updates.js'

export function checkBlocked(status: UpdateStatus): boolean {
  return status === 'ready' || status === 'downloading' || status === 'checking'
}
