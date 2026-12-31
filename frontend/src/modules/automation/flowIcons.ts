import {
  Bot,
  MessageSquare,
  ShoppingCart,
  Tag,
  Star,
  Heart,
  Zap,
  Globe,
  Users,
  CalendarDays,
  Gift,
  LifeBuoy,
  Megaphone,
  Sparkles,
  BrainCircuit,
} from 'lucide-react';

// Iconos disponibles para identificar flujos. La clave se guarda en
// nodes[type='trigger'].data.icon (jsonb, sin columna extra en BD).
export const FLOW_ICONS: Record<string, any> = {
  bot: Bot,
  message: MessageSquare,
  cart: ShoppingCart,
  tag: Tag,
  star: Star,
  heart: Heart,
  zap: Zap,
  globe: Globe,
  users: Users,
  calendar: CalendarDays,
  gift: Gift,
  support: LifeBuoy,
  marketing: Megaphone,
  sparkles: Sparkles,
  brain: BrainCircuit,
};

export const DEFAULT_FLOW_ICON = 'bot';

export const getFlowIconName = (flow: any): string => {
  const trigger = flow?.nodes?.find((n: any) => n.type === 'trigger');
  return trigger?.data?.icon || DEFAULT_FLOW_ICON;
};

export const getFlowIcon = (flow: any): any => {
  return FLOW_ICONS[getFlowIconName(flow)] || Bot;
};
