// The card's words — what a template's slots receive, independent of layout.
//
// Persian digits are a rendering concern (CONVENTIONS.md § Naming), so the
// number is formatted here and nowhere else. The فال is one sentence: the
// corpus text is a paragraph of advice, and a card that carried all of it would
// be a page, not a card — the first sentence is taken whole (to the first
// sentence mark, not to a comma, so the clause stays a sentence).

import type { DrawResponse } from '../corpus/types';

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/** Latin digits → Persian digits, for the UI only. */
export function faDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

/** Sentence marks used by the reviewed فال texts: `.` `؟` `!` and `؛`. A comma
 *  is a clause break, not the end of the sentence, so it is not one of these. */
const SENTENCE_END = /[.؟!؛]/;

/** The first sentence of `text`, mark included; the whole text if it has no
 *  sentence mark at all. */
export function firstSentence(text: string): string {
  const trimmed = text.trim();
  const end = trimmed.search(SENTENCE_END);
  return end >= 0 ? trimmed.slice(0, end + 1) : trimmed;
}

/**
 * The strings each slot draws. `matla` keeps the couplet's two hemistiches as a
 * hard line break, because a couplet is one poem line made of two half-lines
 * and the card must not re-flow them into each other.
 */
export function cardText(
  record: DrawResponse,
  parts: { wordmark: string; domain: string },
): Record<'number' | 'matla' | 'faal' | 'wordmark' | 'domain', string> {
  const matla = record.ghazal.couplets[0] ?? { first: '', second: '' };
  return {
    number: `غزل شمارهٔ ${faDigits(record.ghazal.number)}`,
    matla: `${matla.first}\n${matla.second}`,
    faal: firstSentence(record.faal.text),
    wordmark: parts.wordmark,
    domain: parts.domain,
  };
}
