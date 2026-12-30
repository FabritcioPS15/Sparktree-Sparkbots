import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Search, ImagePlus, Smile, Sticker as StickerIcon, Trash2, X } from 'lucide-react';
import { categories, catalog, byEmoji, normalize } from '../data/emojiData';
import { artwork } from '../../../components/ui/emojiArtwork';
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
  `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${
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
  const [group, setGroup] = useState(recentEmojis.length ? -1 : 0);
  const [search, setSearch] = useState('');
  const [tone, setTone] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const words = normalize(search.trim()).split(/\s+/);
  const searching = Boolean(search.trim());
  const results = searching
    ? catalog.filter(item => words.every(word => item.keywords.includes(word)))
    : catalog.filter(item => item.group === group);
  const items = !searching && group === -1
    ? recentEmojis.map(unicode => ({ unicode, label: byEmoji.get(unicode) ?? unicode }))
    : results.map(item => tone && item.skins?.length === 5 ? item.skins[tone - 1] : item);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onAddSticker(file);
    e.target.value = '';
  };

  return (
    <div className="absolute bottom-full right-0 mb-2 w-[400px] max-w-[calc(100vw-2rem)] max-h-[min(440px,65dvh)] flex flex-col bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-2xl shadow-2xl z-[var(--z-dropdown)] overflow-y-auto overflow-x-hidden animate-in fade-in zoom-in-95 duration-200">
      <div className="flex items-center shrink-0 gap-1 p-2 border-b border-gray-100 dark:border-white/5">
        <button type="button" onClick={() => setTab('emoji')} className={tabClass(tab === 'emoji')}>
          <Smile className="w-4 h-4" />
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
          <div className="flex shrink-0 items-center gap-2 px-3 pt-3">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-100 px-3 text-slate-500 focus-within:ring-2 focus-within:ring-accent-500 dark:bg-white/10 dark:text-slate-300">
              <Search className="h-4 w-4 shrink-0" />
              <input type="search" aria-label="Buscar emojis" placeholder="Buscar emojis" value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-10 w-full min-w-0 bg-transparent text-sm text-slate-900 outline-none dark:text-white" />
            </label>
            <button type="button" aria-label="Cambiar tono de piel" title="Cambiar tono de piel"
              className="h-10 w-10 rounded-xl bg-slate-100 text-xl dark:bg-white/10"
              onClick={() => setTone(value => (value + 1) % 6)}>
              {['👋','👋🏻','👋🏼','👋🏽','👋🏾','👋🏿'][tone]}
            </button>
          </div>
          <div className="grid shrink-0 grid-cols-10 gap-0.5 px-2 py-2">
            {categories.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" title={label} aria-label={label} aria-pressed={!searching && group === id}
                onClick={() => { setGroup(id); setSearch(''); }}
                className="flex h-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 aria-pressed:bg-accent-500/10 aria-pressed:text-accent-600 dark:text-slate-400 dark:hover:bg-white/10 dark:aria-pressed:text-accent-400">
                <Icon className="h-[18px] w-[18px]" />
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-center justify-between border-t border-slate-100 px-4 py-2 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-300" aria-live="polite">
            <span>{searching ? 'Resultados' : categories.find(c => c.id === group)?.label}</span>
            <span className="tabular-nums">{items.length}</span>
          </div>
          <div key={group + ':' + search} className="custom-scrollbar min-h-20 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
            {items.length ? (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(38px,1fr))] gap-0.5">
                {items.map(({ unicode, label }) => {
                  const src = artwork(unicode);
                  return (
                    <button key={unicode} type="button" title={label} aria-label={label}
                      onMouseDown={e => e.preventDefault()} onClick={() => onEmoji(unicode)}
                      className="group/emoji flex h-10 items-center justify-center rounded-lg text-2xl hover:bg-accent-500/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500">
                      {src ? <img src={src} alt="" loading="lazy" draggable={false} className="h-7 w-7 motion-safe:transition-transform motion-safe:group-hover/emoji:scale-110" /> : unicode}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                {searching ? 'Sin resultados. Prueba con otra palabra.' : 'Los emojis que uses aparecerán aquí.'}
              </p>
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
