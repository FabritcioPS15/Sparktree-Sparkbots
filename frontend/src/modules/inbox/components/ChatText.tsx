import { memo } from 'react';
import { EmojiText } from '../../../components/ui/EmojiText';

const formatting = /(\*\*.+?\*\*|\*.+?\*|~~.+?~~|`.+?`)/g;

export const ChatText = memo(({ text, search }: { text: string; search: string }) => {
  const match = search ? new RegExp('(' + search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi') : null;
  const highlight = (value: string) => match
    ? value.split(match).map((part, i) => i % 2
      ? <mark key={i} className="rounded-sm bg-amber-300 px-0.5 text-inherit dark:bg-amber-600/60"><EmojiText>{part}</EmojiText></mark>
      : <EmojiText key={i}>{part}</EmojiText>)
    : <EmojiText>{value}</EmojiText>;

  return <>{text.split(formatting).map((part, i) => {
    if (i % 2 === 0) return <span key={i}>{highlight(part)}</span>;
    if (part.startsWith('**')) return <strong key={i} className="font-extrabold">{highlight(part.slice(2, -2))}</strong>;
    if (part.startsWith('~~')) return <s key={i}>{highlight(part.slice(2, -2))}</s>;
    if (part.startsWith('*')) return <em key={i}>{highlight(part.slice(1, -1))}</em>;
    return <code key={i} className="rounded bg-black/10 px-1 font-mono text-[11px] dark:bg-white/10">{highlight(part.slice(1, -1))}</code>;
  })}</>;
});
