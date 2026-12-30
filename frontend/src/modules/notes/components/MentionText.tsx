import { EmojiText } from '../../../components/ui/EmojiText';
import { useMemo } from 'react';
import type { MentionRef } from '../../../services/domains/internalNotes';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface MentionTextProps {
  text: string;
  mentions?: MentionRef[];
}

/**
 * Renderiza el contenido de una nota resaltando las menciones `@Nombre`
 * que coinciden con las menciones estructuradas devueltas por el backend.
 */
export const MentionText = ({ text, mentions }: MentionTextProps) => {
  const parts = useMemo(() => {
    const names = (mentions || [])
      .map((m) => (m.name || '').trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (names.length === 0 || !text) return null;

    const pattern = new RegExp(`@(${names.map(escapeRegExp).join('|')})(?=\\s|$|[.,;:!?])`, 'g');
    const result: Array<{ type: 'text' | 'mention'; value: string }> = [];
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > last) result.push({ type: 'text', value: text.slice(last, match.index) });
      result.push({ type: 'mention', value: match[0] });
      last = match.index + match[0].length;
    }
    if (last < text.length) result.push({ type: 'text', value: text.slice(last) });
    return result.length ? result : null;
  }, [text, mentions]);

  if (!parts) {
    return <span className="whitespace-pre-wrap break-words"><EmojiText>{text}</EmojiText></span>;
  }

  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((part, i) =>
        part.type === 'mention' ? (
          <span
            key={i}
            className="rounded px-0.5 font-semibold text-accent-600 dark:text-accent-400 bg-accent-500/10"
          >
            <EmojiText>{part.value}</EmojiText>
          </span>
        ) : (
          <span key={i}><EmojiText>{part.value}</EmojiText></span>
        )
      )}
    </span>
  );
};
