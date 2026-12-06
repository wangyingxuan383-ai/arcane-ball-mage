import React from 'react';

const EMOJI_TOKEN_REGEX =
  /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu;

/**
 * Wraps any embedded color emoji sequences inside `<span className="sc-emoji">`
 * so inherited `-webkit-text-stroke` on `.sc-text-stroke` / `.sc-pill-stroke` / `.sc-btn__label`
 * NEVER muddies or blackens emojis!
 */
export function renderEmojiSafeText(text: string): React.ReactNode {
  if (!text) return text;
  const parts = text.split(EMOJI_TOKEN_REGEX);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => {
    if (!part) return null;
    if (idx % 2 === 1) {
      return (
        <span key={idx} className="sc-emoji">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Estimates visual character width where CJK / emoji characters count as 2 units
 * and ASCII digits/punctuation count as 1 unit, preventing single-character orphan wraps.
 */
export function estimateVisualWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    w += code > 0xff ? 2 : 1;
  }
  return w;
}
