import { lazy, memo, Suspense, type ReactNode } from 'react';

const pattern = /(\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|(?:\p{Emoji_Presentation}|[❤♥☺☹✌☀]|\p{Extended_Pictographic}(?=\uFE0F|\p{Emoji_Modifier}|\u200D))\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?)/u;

const IllustratedText = lazy(async () => {
  const { artwork } = await import('./emojiArtwork');
  return {
    default: ({ text, compact }: { text: string; compact: boolean }) => (
      <span>{text.split(pattern).map((part, index) => {
        if (index % 2 === 0) return part;
        const src = artwork(part);
        if (!src) return part;
        // Keep the original character selectable and visible until the SVG loads.
        return (
          <span key={index} className={`relative inline-block overflow-hidden leading-none ${compact
            ? 'h-[1.1em] w-[1.1em] align-[-0.1em]'
            : 'h-[1.18em] w-[1.18em] align-[-0.22em]'}`}>
            <img src={src} alt="" draggable={false} loading="lazy"
              className="peer pointer-events-none absolute inset-0 h-full w-full opacity-0 data-[ready]:opacity-100"
              onLoad={event => { event.currentTarget.dataset.ready = 'true'; }} />
            <span className="absolute inset-0 peer-data-[ready]:opacity-0">{part}</span>
          </span>
        );
      })}</span>
    ),
  };
});

export const EmojiText = memo(({ children, compact = false }: { children: ReactNode; compact?: boolean }) => {
  if (typeof children !== 'string' || !pattern.test(children)) return <>{children}</>;
  return (
    <Suspense fallback={children}>
      <IllustratedText key={children} text={children} compact={compact} />
    </Suspense>
  );
});
