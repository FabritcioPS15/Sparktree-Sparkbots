import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Clock, ImagePlus, Smile, Sticker as StickerIcon, Trash2, X } from 'lucide-react';
import { EMOJI_CATEGORIES } from '../data/emojiData';
import type { ChatSticker } from '../utils/stickerLibrary';

type Props = {
  recentEmojis: string[];
  stickers: ChatSticker[];
  onEmoji: (emoji: string) => void;
  onSendSticker: (sticker: ChatSticker) => void;
  onAddSticker: (file: File) => void;
  onDeleteSticker: (id: string) => void;
  onClose: () => void;
};

const tabClass = (active: boolean) =>
  `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
    active
      ? 'bg-accent-500/10 text-accent-600 dark:text-accent-400'
      : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
  }`;

export const EmojiStickerPicker = ({
  recentEmojis,
  stickers,
  onEmoji,
  onSendSticker,
  onAddSticker,
  onDeleteSticker,
  onClose,
}: Props) => {
  const [tab, setTab] = useState<'emoji' | 'stickers'>('emoji');
  const [activeCategory, setActiveCategory] = useState<string>(() =>
    recentEmojis.length > 0 ? 'recent' : EMOJI_CATEGORIES[0].id
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeEmojis = activeCategory === 'recent'
    ? recentEmojis
    : EMOJI_CATEGORIES.find(c => c.id === activeCategory)?.emojis || [];

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onAddSticker(file);
    e.target.value = '';
  };

  return (
    <div className="absolute bottom-full right-0 mb-2 w-72 max-w-[calc(100vw_-_24px)] sm:w-[348px] sm:max-w-none bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
      <div className="flex items-center gap-0.5 p-1.5 border-b border-gray-100 dark:border-white/5">
        <button type="button" onClick={() => setTab('emoji')} className={tabClass(tab === 'emoji')}>
          <Smile className="w-3.5 h-3.5" />
          Emojis
        </button>
        <button type="button" onClick={() => setTab('stickers')} className={tabClass(tab === 'stickers')}>
          <StickerIcon className="w-3.5 h-3.5" />
          Stickers
          {stickers.length > 0 && (
            <span className="text-[9px] opacity-70">{stickers.length}</span>
          )}
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Cerrar"
          className="ml-auto p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {tab === 'emoji' ? (
        <>
          <div className="flex items-center gap-0.5 px-1.5 py-1 border-b border-gray-100 dark:border-white/5 overflow-x-auto custom-scrollbar">
            <button
              type="button"
              title="Recientes"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActiveCategory('recent')}
              className={`shrink-0 w-7 h-7 flex items-center justify-center rounded-lg transition-all ${
                activeCategory === 'recent' ? 'bg-gray-100 dark:bg-white/10 text-accent-500' : 'text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-gray-100 dark:bg-white/10 mx-0.5 shrink-0" />
            {EMOJI_CATEGORIES.map(category => (
              <button
                key={category.id}
                type="button"
                title={category.label}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveCategory(category.id)}
                className={`shrink-0 w-7 h-7 flex items-center justify-center rounded-lg text-[16px] leading-none transition-all ${
                  activeCategory === category.id ? 'bg-gray-100 dark:bg-white/10 scale-110' : 'hover:bg-gray-50 dark:hover:bg-white/5 opacity-70 hover:opacity-100'
                }`}
              >
                {category.icon}
              </button>
            ))}
          </div>

          <div className="max-h-56 overflow-y-auto custom-scrollbar p-2">
            {activeCategory === 'recent' && recentEmojis.length === 0 ? (
              <p className="text-[10px] font-bold text-gray-400 text-center py-6">
                Los emojis que uses aparecerán aquí.
              </p>
            ) : (
              <div className="grid grid-cols-8 gap-0.5">
                {activeEmojis.map((emoji, i) => (
                  <button
                    key={`${emoji}-${i}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onEmoji(emoji)}
                    aria-label={`Insertar emoji ${emoji}`}
                    title={emoji}
                    className="w-full aspect-square flex items-center justify-center text-[24px] sm:text-[26px] leading-none rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 transition-all hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="p-2.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[9px] font-black uppercase tracking-widest text-gray-400">
              Mis stickers
            </span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black text-accent-600 dark:text-accent-400 bg-accent-500/10 hover:bg-accent-500/20 transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Agregar
            </button>
          </div>

          {stickers.length === 0 ? (
            <div className="text-center py-6 px-4">
              <StickerIcon className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
              <p className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
                Tu colección está vacía.
              </p>
              <p className="text-[10px] font-medium text-gray-400 dark:text-gray-500 mt-1">
                Guarda un sticker recibido con el botón de guardar del chat o agrega una imagen.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1.5 max-h-52 overflow-y-auto custom-scrollbar">
              {stickers.map(sticker => (
                <div key={sticker.id} className="relative group/sticker">
                  <button
                    type="button"
                    onClick={() => onSendSticker(sticker)}
                    title={sticker.name}
                    className="w-full aspect-square flex items-center justify-center p-1 rounded-xl border border-gray-100 dark:border-white/5 hover:bg-gray-50 dark:hover:bg-white/5 hover:border-accent-300 dark:hover:border-accent-500/40 transition-all"
                  >
                    <img
                      src={sticker.url}
                      alt={sticker.name}
                      loading="lazy"
                      className="max-w-full max-h-full object-contain pointer-events-none"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSticker(sticker.id)}
                    title="Quitar sticker"
                    className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-white dark:bg-[#2a2a2a] border border-gray-200 dark:border-white/10 text-gray-400 hover:text-red-500 flex items-center justify-center opacity-0 group-hover/sticker:opacity-100 transition-all shadow-sm"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <p className="mt-2 text-[10px] font-medium text-gray-400 dark:text-gray-500 leading-snug">
            Toca un sticker para enviarlo. Se guardan en este navegador.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      )}
    </div>
  );
};
