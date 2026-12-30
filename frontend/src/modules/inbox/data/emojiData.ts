import data from 'emojibase-data/es/compact.json';
import { Clock, Smile, Hand, PawPrint, Apple, Plane, Trophy, Lightbulb, Heart, Flag } from 'lucide-react';

export const categories = [
  { id: -1, label: 'Recientes', icon: Clock },
  { id: 0, label: 'Caritas y emociones', icon: Smile },
  { id: 1, label: 'Personas y gestos', icon: Hand },
  { id: 3, label: 'Animales y naturaleza', icon: PawPrint },
  { id: 4, label: 'Comida y bebida', icon: Apple },
  { id: 5, label: 'Viajes y lugares', icon: Plane },
  { id: 6, label: 'Actividades', icon: Trophy },
  { id: 7, label: 'Objetos', icon: Lightbulb },
  { id: 8, label: 'Símbolos', icon: Heart },
  { id: 9, label: 'Banderas', icon: Flag },
];

export const normalize = (value: string) =>
  value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\ufe0f]/g, '');

export const byEmoji = new Map<string, string>();
export const catalog = data.filter(item => item.group != null && item.group !== 2)
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  .map(item => {
    byEmoji.set(item.unicode, item.label);
    item.skins?.forEach(skin => byEmoji.set(skin.unicode, skin.label));
    return { ...item, keywords: normalize([item.unicode, item.label, ...(item.tags ?? [])].join(' ')) };
  });
