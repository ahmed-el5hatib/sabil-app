/**
 * Arabic that matches how people actually type.
 *
 * The same word is written with or without hamza, with ta marbuta or ha, with
 * alef maqsura or ya, and almost never with the tashkeel it is printed with.
 * Search folds all of that away before comparing, so «الرحمن» finds
 * «الرَّحْمَٰن» and «صلاة» finds «صلاه».
 */
const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g

export function normaliseArabic(input: string): string {
  return input
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** Letters only, so a query matches inside a word regardless of punctuation. */
export function foldForSearch(input: string): string {
  return normaliseArabic(input).replace(/[^\u0621-\u064A0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
}
