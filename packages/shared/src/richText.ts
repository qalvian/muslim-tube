export type TextDirection = 'auto' | 'ltr' | 'rtl';

export interface RichTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  highlight?: boolean;
}

export interface RichParagraph {
  dir?: TextDirection;
  runs: RichTextRun[];
}

export function extractPlainText(paragraphs: RichParagraph[]): string {
  return paragraphs
    .map((p) => p.runs.map((r) => r.text).join(''))
    .join('\n')
    .replace(/\u00a0/g, ' ')
    .trim();
}

export function countRichTextChars(paragraphs: RichParagraph[]): number {
  return extractPlainText(paragraphs).length;
}

export function buildTextExcerpt(plainText: string, maxLen = 120): string {
  const oneLine = plainText.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * Detects whether a paragraph starts/predominantly uses RTL (Arabic/Urdu)
 * vs Devanagari (Hindi) vs Latin/English so per-paragraph direction feels natural.
 */
export function resolveParagraphDir(text: string, fallback: TextDirection = 'auto'): 'ltr' | 'rtl' | 'auto' {
  if (fallback === 'ltr' || fallback === 'rtl') return fallback;
  const trimmed = text.trim();
  if (!trimmed) return 'auto';
  const hasArabicUrdu = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(trimmed);
  const firstStrong = trimmed.match(/[\p{L}]/u)?.[0] ?? '';
  if (firstStrong && /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(firstStrong)) {
    return 'rtl';
  }
  if (firstStrong) return 'ltr';
  return hasArabicUrdu ? 'rtl' : 'auto';
}

export function hasUrduSpecificChars(text: string): boolean {
  // Nastaliq-friendly letters typical of Urdu (ٹ ڈ ڑ ے ہ بھ پھ تھ ٹھ چھ دھ ڈھ گھ گ ک پ چ ژ ں ۂ)
  return /[ٹڈڑئےںپچژگکھی]/.test(text);
}

export function hasArabicScript(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

export function hasDevanagariScript(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}
