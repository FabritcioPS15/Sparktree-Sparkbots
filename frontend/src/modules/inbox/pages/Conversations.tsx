import { EmojiText } from '../../../components/ui/EmojiText';
import { lazy, Suspense, useState, useEffect, useRef, useMemo } from 'react';
import type { CSSProperties } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { getConversations, getConversationById, getConversationMessages, deleteConversation, getCatalogs, getTeamUsers, assignAgentToConversation, getAiStatus, suggestReply, summarizeConversation, getAutoReply, setAutoReply, sendSurveyLink } from '../../../services/api';
import api from '../../../services/api';
import { WhatsAppCloudIcon } from '../../../components/ui/WhatsAppCloudIcon';
import {
  Check, CheckCheck, Send, Search, Filter, Users, MoreVertical, Smile, Paperclip, Mic, Star, MessageCircle, Trash2, ChevronLeft, ChevronRight, ChevronDown, Store, Package, X, Bell, BellOff, Shield, Plus, Cloud, QrCode, Bot, User, Camera, Video, FileText, Zap, Pencil, Palette, MapPin, Navigation, ListFilter, CheckCircle2, XCircle, BookmarkPlus, Tag, RotateCcw, BrainCircuit, ClipboardList, StickyNote, Settings
} from 'lucide-react';
import { TbMessages, TbMessageCirclePlus, TbPlugConnected } from "react-icons/tb";

import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger, FaTiktok } from 'react-icons/fa';
import { ChatText } from '../components/ChatText';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Loader } from '../../../components/ui/Loader';
import { AnimatedButton } from '../../../components/ui/AnimatedButton';
import { Modal } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import { Tooltip } from '../../../components/ui/Tooltip';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ClientProfileModal } from '../../crm/components/ClientProfileModal';
import { InternalNotesPanel } from '../../notes/components/InternalNotesPanel';
import {
  loadStickers,
  persistStickers,
  loadRecentEmojis,
  persistRecentEmojis,
  fileToSticker,
  urlToSticker,
  MAX_STICKERS,
  MAX_RECENT_EMOJIS,
} from '../utils/stickerLibrary';
import type { ChatSticker } from '../utils/stickerLibrary';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { useCustomization } from '../../../contexts/CustomizationContext';
import { useAuth } from '../../../contexts/AuthContext';
import { usePermissions } from '../../../hooks/usePermissions';
import { queryKeys } from '../../../services/queryKeys';
import { flowService, FlowBot } from '../../../services/flowService';
import { getFlowIcon } from '../../automation/flowIcons';

const EmojiStickerPicker = lazy(() => import('../components/EmojiStickerPicker').then(module => ({ default: module.EmojiStickerPicker })));
const shortEmojiMessage = /^(?:(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*) *){1,3}$/u;

const normalizeChannel = (channel?: string) => {
  const channelMapping: Record<string, string> = {
    'wa': 'whatsapp',
    'wsp': 'whatsapp',
    'whatsapp_cloud': 'whatsapp',
    'ig': 'instagram',
    'tg': 'telegram',
    'facebook_messenger': 'messenger',
    'fb': 'messenger',
    'facebook': 'messenger',
  };
  if (!channel) return 'whatsapp';
  const normalized = String(channel).toLowerCase().trim();
  return channelMapping[normalized] || normalized;
};

const getWhatsAppWindowStatus = (conversation: any, now = Date.now()) => {
  const isWhatsApp = normalizeChannel(conversation?.channel) === 'whatsapp';
  const lastInboundMessageTime = conversation?.lastInboundMessageAt
    ? new Date(conversation.lastInboundMessageAt)
    : null;
  const hasTimestamp = Boolean(lastInboundMessageTime && !Number.isNaN(lastInboundMessageTime.getTime()));
  const hoursRemaining = hasTimestamp
    ? Math.max(0, 24 - (now - lastInboundMessageTime!.getTime()) / (1000 * 60 * 60))
    : null;
  const isOpen = hasTimestamp && now - lastInboundMessageTime!.getTime() < 24 * 60 * 60 * 1000;
  const windowEndsAt = hasTimestamp ? new Date(lastInboundMessageTime!.getTime() + 24 * 60 * 60 * 1000) : null;

  return {
    isWhatsApp,
    hasTimestamp,
    isOpen,
    hoursRemaining,
    windowEndsAt,
  };
};

const formatWindowRemaining = (hours: number) => {
  if (hours >= 24) return '24 h';
  if (hours >= 1) return `${Math.floor(hours)} h`;
  return `${Math.max(1, Math.floor(hours * 60))} min`;
};

const formatWindowDateTime = (date: Date) => {
  const time = date.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  const isToday = date.toDateString() === new Date().toDateString();
  if (isToday) return time;
  return `${date.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })} ${time}`;
};

const CONVERSATIONS_PAGE_SIZE = 100;

const formatSlaRemaining = (seconds: number | null) => {
  if (seconds == null) return '';
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)} h`;
  if (seconds >= 60) return `${Math.floor(seconds / 60)} min`;
  return `${Math.max(0, seconds)} s`;
};

type SlaView = {
  conversationId: string;
  status: string;
  policyName?: string | null;
  firstResponse?: { remainingSeconds: number | null; breached: boolean; done: boolean; targetSeconds: number | null; elapsedSeconds: number };
  resolution?: { remainingSeconds: number | null; breached: boolean; done: boolean; targetSeconds: number | null; elapsedSeconds: number };
  paused?: boolean;
  pauseReason?: string | null;
};

const SlaBadge = ({ sla }: { sla: SlaView | undefined }) => {
  if (!sla || ['completed', 'cancelled'].includes(sla.status)) return null;

  const breached = sla.status === 'breached'
    || sla.firstResponse?.breached
    || sla.resolution?.breached;
  const firstPending = !sla.firstResponse?.done && sla.firstResponse?.remainingSeconds != null;
  const activeMetric = firstPending ? sla.firstResponse! : sla.resolution;
  const remaining = activeMetric?.remainingSeconds ?? null;

  let label = 'SLA';
  let cls = 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300';
  let tooltip = sla.policyName ? `Política: ${sla.policyName}` : 'Sin política SLA';

  if (sla.paused) {
    label = 'SLA · pausado';
    cls = 'bg-gray-100 text-gray-500 dark:bg-gray-500/15 dark:text-gray-400';
    tooltip = `SLA en pausa${sla.pauseReason ? `: ${sla.pauseReason}` : ''}`;
  } else if (breached) {
    label = 'SLA · vencido';
    cls = 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300';
    tooltip = 'Se incumplió el objetivo SLA de esta conversación';
  } else if (sla.status === 'warning' || (remaining != null && sla.firstResponse?.targetSeconds && remaining <= sla.firstResponse.targetSeconds * 0.2)) {
    label = `SLA · ${formatSlaRemaining(remaining) || 'pronto'}`;
    cls = 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300';
    tooltip = `SLA próximo a vencer${remaining != null ? ` (quedan ${formatSlaRemaining(remaining)})` : ''}`;
  } else if (remaining != null) {
    label = `SLA · ${formatSlaRemaining(remaining)}`;
    tooltip = `Tiempo restante estimado del SLA (tiempo hábil)`;
  }

  return (
    <Tooltip content={tooltip}>
      <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider shrink-0 ${cls}`}>
        {label}
      </span>
    </Tooltip>
  );
};
const CONVERSATIONS_LIST_PARAMS = { limit: CONVERSATIONS_PAGE_SIZE } as const;

const QUICK_REPLIES_STORAGE_KEY = 'sparkbot_quick_replies';
const DEFAULT_QUICK_REPLIES = ['Gracias', 'Perfecto', 'Enviado', 'Confirmado', 'Te llamo'];

const loadQuickReplies = (): string[] => {
  try {
    const raw = localStorage.getItem(QUICK_REPLIES_STORAGE_KEY);
    if (!raw) return DEFAULT_QUICK_REPLIES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((r) => typeof r === 'string')) return parsed;
    return DEFAULT_QUICK_REPLIES;
  } catch {
    return DEFAULT_QUICK_REPLIES;
  }
};

const CHAT_THEME_STORAGE_KEY = 'sparkbot_chat_theme';
const CHAT_SOLID_COLOR_STORAGE_KEY = 'sparkbot_chat_solid_color';
const CHAT_THEME_COLORS_STORAGE_KEY = 'sparkbot_chat_theme_colors';

type ChatThemeConfig = {
  bg: string;
  color?: string;
  build?: (color: string) => string;
  opacity?: number;
  blend?: CSSProperties['mixBlendMode'];
};
type ChatTheme = {
  id: string;
  label: string;
  solid?: boolean;
  multiTone?: boolean;
  light: ChatThemeConfig;
  dark: ChatThemeConfig;
};
type ChatColorOverride = { bg?: string; color?: string };

const rgbTripletToHex = (triplet: string): string => {
  const [r, g, b] = triplet.trim().split(/\s+/).map(Number);
  const h = (n: number) => (isNaN(n) ? '00' : Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'));
  return `#${h(r)}${h(g)}${h(b)}`;
};

const svgDataUri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

const hexPointsStr = (cx: number, cy: number, r: number) => {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
};

const buildHexPattern = (fill: string) => {
  const R = 14;
  const r = 12.4;
  const w = Math.sqrt(3) * R;
  const h = 3 * R;
  let body = '';
  for (let n = -1; n <= 2; n++) {
    const cy = R + 1.5 * R * n;
    const off = n % 2 === 0 ? w / 2 : 0;
    for (let m = -1; m <= 1; m++) {
      body += `<polygon points='${hexPointsStr(off + m * w, cy, r)}'/>`;
    }
  }
  return svgDataUri(`<svg xmlns='http://www.w3.org/2000/svg' width='${w.toFixed(2)}' height='${h.toFixed(2)}' viewBox='0 0 ${w.toFixed(2)} ${h.toFixed(2)}'><g fill='${fill}'>${body}</g></svg>`);
};

const buildDotsPattern = (color: string) => svgDataUri(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><circle cx='5' cy='5' r='1.8' fill='${color}'/><circle cx='17' cy='17' r='1.8' fill='${color}'/></svg>`
);

const buildWavesPattern = (color: string) => svgDataUri(
  `<svg xmlns='http://www.w3.org/2000/svg' width='40' height='20'><path d='M0 15 Q10 5 20 15 T40 15' fill='none' stroke='${color}' stroke-width='2'/></svg>`
);

const buildDiagonalPattern = (color: string) => svgDataUri(
  `<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><path d='M-4 4 L4 -4 M0 16 L16 0 M12 20 L20 12' stroke='${color}' stroke-width='1.4' fill='none'/></svg>`
);

const buildGridPattern = (color: string) => svgDataUri(
  `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28'><path d='M28 0 H0 V28' fill='none' stroke='${color}' stroke-width='1.4'/></svg>`
);

const MAZE_UNIT_PATHS = [
  'M0,0 L120,120 M120,0 L0,120',
  'M30,30 L60,0 L90,30 L60,60 Z',
  'M30,90 L60,60 L90,90 L60,120 Z',
  'M0,60 L30,30 L30,90 Z',
  'M120,60 L90,30 L90,90 Z',
  'M0,30 L30,0',
  'M120,30 L90,0',
  'M0,90 L30,120',
  'M120,90 L90,120',
];

const MAZE_UNIT = 120;
const MAZE_K = 2;
const MAZE_TRANSFORMS: string[] = (() => {
  const arr: string[] = [];
  for (let i = 0; i < MAZE_K; i++) {
    for (let j = 0; j < MAZE_K; j++) {
      const rot = Math.floor(Math.random() * 4) * 90;
      const flip = Math.random() > 0.5 ? `translate(${MAZE_UNIT},0) scale(-1,1) ` : '';
      arr.push(`translate(${i * MAZE_UNIT},${j * MAZE_UNIT}) ${flip}rotate(${rot} ${MAZE_UNIT / 2} ${MAZE_UNIT / 2})`);
    }
  }
  return arr;
})();

const buildMazePattern = (color: string) => {
  const tile = MAZE_UNIT * MAZE_K;
  const groups = MAZE_TRANSFORMS
    .map(t => `<g transform='${t}' fill='none' stroke='${color}' stroke-width='10' stroke-linecap='square' stroke-linejoin='miter'>${MAZE_UNIT_PATHS.map(d => `<path d='${d}'/>`).join('')}</g>`)
    .join('');
  return svgDataUri(`<svg xmlns='http://www.w3.org/2000/svg' width='${tile}' height='${tile}' viewBox='0 0 ${tile} ${tile}'>${groups}</svg>`);
};

const CUBE_NOISE: number[][] = Array.from({ length: 4 }, () =>
  Array.from({ length: 4 }, () => Math.floor(Math.random() * 13) - 6)
);

const buildCubePattern = (top: number[], left: number[], right: number[]) => {
  const R = 45;
  const W = (R * Math.sqrt(3)) / 2;
  const H = R / 2;
  const N = 4;
  const M = 4;
  const tileW = 2 * W * N;
  const tileH = 1.5 * R * M;
  const mod = (v: number, m: number) => ((v % m) + m) % m;
  const face = (pts: number[][], base: number[], n: number) => {
    const c = `rgb(${base[0] + n},${base[1] + n},${base[2] + n})`;
    return `<polygon points='${pts.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ')}' fill='${c}' stroke='${c}' stroke-width='0.5'/>`;
  };
  let body = '';
  for (let row = -2; row <= M + 1; row++) {
    const y = row * 1.5 * R;
    const off = row % 2 === 0 ? 0 : W;
    for (let col = -2; col <= N + 1; col++) {
      const x = col * 2 * W + off;
      const n = CUBE_NOISE[mod(row, M)][mod(col, N)];
      body += face([[x, y], [x - W, y - H], [x, y - R], [x + W, y - H]], top, n);
      body += face([[x, y], [x - W, y - H], [x - W, y + H], [x, y + R]], left, n);
      body += face([[x, y], [x + W, y - H], [x + W, y + H], [x, y + R]], right, n);
    }
  }
  return svgDataUri(`<svg xmlns='http://www.w3.org/2000/svg' width='${tileW.toFixed(2)}' height='${tileH.toFixed(2)}' viewBox='0 0 ${tileW.toFixed(2)} ${tileH.toFixed(2)}'>${body}</svg>`);
};

const CUBE_PATTERN_LIGHT = buildCubePattern([248, 248, 248], [235, 235, 235], [220, 220, 220]);
const CUBE_PATTERN_DARK = buildCubePattern([34, 42, 49], [26, 33, 39], [19, 25, 30]);

const CHAT_THEMES: ChatTheme[] = [
  {
    id: 'hex',
    label: 'Hexágonos',
    light: { bg: '#e7eaee', color: '#f8f9fb', build: buildHexPattern },
    dark: { bg: '#0b141a', color: '#17262d', build: buildHexPattern },
  },
  {
    id: 'dots',
    label: 'Puntos',
    light: { bg: '50', color: '300', build: buildDotsPattern },
    dark: { bg: '950', color: '700', build: buildDotsPattern },
  },
  {
    id: 'waves',
    label: 'Ondas',
    light: { bg: '50', color: '300', build: buildWavesPattern },
    dark: { bg: '950', color: '700', build: buildWavesPattern },
  },
  {
    id: 'diagonal',
    label: 'Diagonal',
    light: { bg: '50', color: '200', build: buildDiagonalPattern },
    dark: { bg: '950', color: '800', build: buildDiagonalPattern },
  },
  {
    id: 'grid',
    label: 'Cuadrícula',
    light: { bg: '50', color: '200', build: buildGridPattern },
    dark: { bg: '950', color: '800', build: buildGridPattern },
  },
  {
    id: 'maze',
    label: 'Laberinto',
    light: { bg: '#ffffff', color: '#ebdff7', build: buildMazePattern },
    dark: { bg: '#0b141a', color: '#243040', build: buildMazePattern },
  },
  {
    id: 'cubes',
    label: 'Cubos 3D',
    multiTone: true,
    light: { bg: '#ffffff', build: () => CUBE_PATTERN_LIGHT },
    dark: { bg: '#0b141a', build: () => CUBE_PATTERN_DARK },
  },
  {
    id: 'solid',
    label: 'Sólido',
    solid: true,
    light: { bg: '50' },
    dark: { bg: '950' },
  },
];

export const Conversations = () => {
  const { addNotification } = useNotifications();
  const { isDark } = useTheme();
  const { accentRgb } = useCustomization();
  const { organizationId } = useAuth();
  const { can } = usePermissions();
  const canAssignConversations = can('conversations.assign');
  const canManageFlows = can('automations.read');
  const queryClient = useQueryClient();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [selectedConv, setSelectedConv] = useState<any | null>(null);
  // Los mensajes del servidor viven en React Query; aquí solo quedan los
  // mensajes optimistas pendientes de reconciliar (cada uno guarda su convId).
  const [pendingMessages, setPendingMessages] = useState<any[]>([]);
  const [windowClock, setWindowClock] = useState(Date.now());
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedConnectionId, setSelectedConnectionId] = useState('');
  const [isWaConnectionMenuOpen, setIsWaConnectionMenuOpen] = useState(false);
  const waMenuRef = useRef<HTMLDivElement>(null);
  const [isFlowsMenuOpen, setIsFlowsMenuOpen] = useState(false);
  const [flowsList, setFlowsList] = useState<FlowBot[]>([]);
  const [flowsLoading, setFlowsLoading] = useState(false);
  const [togglingFlowId, setTogglingFlowId] = useState<string | null>(null);
  const flowsMenuRef = useRef<HTMLDivElement>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterChannels, setFilterChannels] = useState<string[]>([]);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isChatMenuOpen, setIsChatMenuOpen] = useState(false);

  // Catalog integration state
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);

  // Assignment state (real agents from backend)
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [assignLoading, setAssignLoading] = useState(false);
  const [showMobileChat, setShowMobileChat] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<{ id: string; contactId?: string } | null>(null);
  const [isTagEditorOpen, setIsTagEditorOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [savingConversationMeta, setSavingConversationMeta] = useState(false);

  // ============ React Query: datos remotos del Inbox ============
  // Listado paginado (scroll infinito). refetchInterval reproduce el polling
  // anterior (12 s base); React Query lo pausa solo cuando la pestaña está
  // oculta y reintenta con backoff ante errores.
  const conversationsListKey = queryKeys.conversations.list(organizationId, CONVERSATIONS_LIST_PARAMS);
  const conversationsQuery = useInfiniteQuery({
    queryKey: conversationsListKey,
    queryFn: ({ pageParam = 0 }) =>
      getConversations({ limit: CONVERSATIONS_PAGE_SIZE, offset: pageParam as number }),
    getNextPageParam: (lastPage: any[], pages: any[][]) =>
      Array.isArray(lastPage) && lastPage.length === CONVERSATIONS_PAGE_SIZE
        ? pages.length * CONVERSATIONS_PAGE_SIZE
        : undefined,
    enabled: !!organizationId,
    refetchInterval: (_data, query) => (query.state.status === 'error' ? 60000 : 12000),
    retry: 2,
  });

  const allConversations = useMemo(
    () => (conversationsQuery.data?.pages ?? []).flat(),
    [conversationsQuery.data]
  );
  const loadingMoreConversations = conversationsQuery.isFetchingNextPage;
  const hasMoreConversations = Boolean(conversationsQuery.hasNextPage);
  const loading = conversationsQuery.isLoading;

  const loadMoreConversations = async () => {
    if (conversationsQuery.isFetchingNextPage || !conversationsQuery.hasNextPage) return;
    await conversationsQuery.fetchNextPage();
  };

  // Historial de la conversación seleccionada (6 s base, backoff a 40 s en error).
  const messagesKey = queryKeys.conversations.messages(organizationId, selectedConv?._id || '');
  const messagesQuery = useQuery({
    queryKey: messagesKey,
    queryFn: () => getConversationMessages(selectedConv!._id),
    enabled: !!organizationId && !!selectedConv?._id,
    refetchInterval: (_data, query) => (query.state.status === 'error' ? 40000 : 6000),
    retry: 2,
  });

  const messages = useMemo(() => {
    const serverMessages = Array.isArray(messagesQuery.data) ? messagesQuery.data : [];
    const pending = pendingMessages.filter((m) => m.__convId === selectedConv?._id);
    if (pending.length === 0) return serverMessages;
    return [...serverMessages, ...pending].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
  }, [messagesQuery.data, pendingMessages, selectedConv]);

  // Conteo de conversaciones pendientes de respuesta (mismo ritmo que el listado).
  const pendingCountQuery = useQuery({
    queryKey: queryKeys.conversations.pendingCount(organizationId),
    queryFn: async () => {
      const res = await api.get('/conversations/pending-reply-count');
      return { count: Number(res.data?.count) || 0 };
    },
    enabled: !!organizationId,
    refetchInterval: (_data, query) => (query.state.status === 'error' ? 60000 : 12000),
    retry: 2,
  });
  const pendingReplyCount = pendingCountQuery.data?.count ?? 0;

  // ============ Asistente IA (H7) ============
  // Estado del provider (cacheado 5 min) + toggle de auto-respuesta por conversación.
  const aiStatusQuery = useQuery({
    queryKey: queryKeys.aiAssistant.status(organizationId),
    queryFn: getAiStatus,
    enabled: !!organizationId,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const aiAvailable = aiStatusQuery.data?.available === true;

  const autoReplyQuery = useQuery({
    queryKey: queryKeys.aiAssistant.autoReply(organizationId, selectedConv?._id || ''),
    queryFn: () => getAutoReply(selectedConv!._id),
    enabled: !!organizationId && !!selectedConv?._id && aiAvailable,
    retry: 1,
  });
  const autoReplyEnabled = autoReplyQuery.data?.enabled === true;

  const [aiAction, setAiAction] = useState<'suggest' | 'summary' | 'survey' | 'auto' | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  const handleAiSuggest = async () => {
    if (!selectedConv || aiAction) return;
    setAiAction('suggest');
    try {
      const res = await suggestReply(selectedConv._id);
      setMessageText(res.suggestion);
      addNotification({ type: 'success', title: 'Sugerencia generada', message: 'Revisa y edita antes de enviar.' });
    } catch (err: any) {
      addNotification({ type: 'error', title: 'IA no disponible', message: err?.response?.data?.error || 'No se pudo generar la sugerencia.' });
    } finally {
      setAiAction(null);
      setIsChatMenuOpen(false);
    }
  };

  const handleAiSummary = async () => {
    if (!selectedConv || aiAction) return;
    setAiAction('summary');
    try {
      const res = await summarizeConversation(selectedConv._id);
      setAiSummary(res.summary);
    } catch (err: any) {
      addNotification({ type: 'error', title: 'IA no disponible', message: err?.response?.data?.error || 'No se pudo resumir la conversación.' });
    } finally {
      setAiAction(null);
      setIsChatMenuOpen(false);
    }
  };

  const handleToggleAutoReply = async () => {
    if (!selectedConv || aiAction) return;
    setAiAction('auto'); // flag "busy" genérico para el toggle
    try {
      await setAutoReply(selectedConv._id, !autoReplyEnabled);
      await queryClient.invalidateQueries({ queryKey: queryKeys.aiAssistant.autoReply(organizationId, selectedConv._id) });
      addNotification({
        type: 'success',
        title: autoReplyEnabled ? 'Auto-respuesta IA desactivada' : 'Auto-respuesta IA activada',
        message: autoReplyEnabled ? 'La IA dejará de responder esta conversación.' : 'La IA responderá cuando el bot esté en pausa o no haya una automatización activa.',
      });
    } catch (err: any) {
      addNotification({ type: 'error', title: 'No se pudo cambiar el ajuste', message: err?.response?.data?.error || 'Inténtalo de nuevo.' });
    } finally {
      setAiAction(null);
      setIsChatMenuOpen(false);
    }
  };

  const handleSendSurvey = async () => {
    if (!selectedConv || aiAction) return;
    setAiAction('survey');
    try {
      await sendSurveyLink(selectedConv._id);
      await queryClient.invalidateQueries({ queryKey: messagesKey });
      addNotification({ type: 'success', title: 'Encuesta enviada', message: 'El link de calificación se envió por el canal de la conversación.' });
    } catch (err: any) {
      addNotification({ type: 'error', title: 'No se pudo enviar la encuesta', message: err?.response?.data?.error || 'Inténtalo de nuevo.' });
    } finally {
      setAiAction(null);
      setIsChatMenuOpen(false);
    }
  };

  // Estados SLA de las conversaciones visibles (una sola llamada batch; el
  // backend recalcula con tiempo hábil). Refetch lento para no penalizar el Inbox.
  const slaConversationIds = useMemo(
    () => allConversations.map((c: any) => c._id).filter(Boolean).slice(0, 200),
    [allConversations]
  );
  const slaStatesQuery = useQuery({
    queryKey: queryKeys.sla.states(organizationId, slaConversationIds),
    queryFn: async () => {
      const res = await api.get('/sla/conversations', { params: { ids: slaConversationIds.join(',') } });
      return (res.data?.states || []) as Array<{
        conversationId: string;
        status: string;
        policyName?: string | null;
        firstResponse?: { remainingSeconds: number | null; breached: boolean; done: boolean; targetSeconds: number | null; elapsedSeconds: number };
        resolution?: { remainingSeconds: number | null; breached: boolean; done: boolean; targetSeconds: number | null; elapsedSeconds: number };
        paused?: boolean;
        pauseReason?: string | null;
      }>;
    },
    enabled: !!organizationId && slaConversationIds.length > 0,
    refetchInterval: (_data, query) => (query.state.status === 'error' ? 120000 : 60000),
    retry: 1,
  });
  const slaStatesByConv = useMemo(() => {
    const map = new Map<string, NonNullable<typeof slaStatesQuery.data>[number]>();
    (slaStatesQuery.data || []).forEach((s) => map.set(s.conversationId, s));
    return map;
  }, [slaStatesQuery.data]);

  // Líneas de WhatsApp (Baileys + Cloud API), mismo merge que antes.
  const whatsappLinesQuery = useQuery({
    queryKey: queryKeys.whatsapp.lines(organizationId),
    queryFn: async () => {
      const [mwRes, platRes] = await Promise.allSettled([
        api.get('/multi-whatsapp/connections'),
        api.get('/platform/connections')
      ]);

      const list: any[] = [];

      if (mwRes.status === 'fulfilled' && Array.isArray(mwRes.value.data)) {
        mwRes.value.data.forEach((c: any) => {
          list.push({
            id: c.id,
            displayName: c.displayName || c.display_name || 'WhatsApp Web',
            phoneNumber: c.phoneNumber || c.phone_number || '',
            status: c.status || 'connected',
            type: 'baileys'
          });
        });
      }

      if (platRes.status === 'fulfilled' && Array.isArray(platRes.value.data)) {
        const cloudWa = platRes.value.data.filter((c: any) => c.platform_type === 'whatsapp');
        cloudWa.forEach((c: any) => {
          list.push({
            id: c.id,
            displayName: c.display_name || 'WhatsApp Cloud API',
            phoneNumber: c.config?.phone_number || c.config?.phoneNumber || c.platform_account_id || '',
            status: c.status || 'connected',
            type: 'cloud'
          });
        });
      }

      return list;
    },
    enabled: !!organizationId,
  });
  const whatsappConnections = whatsappLinesQuery.data ?? [];

  // Selección por defecto de línea: una sola vez, igual que el efecto anterior.
  const didInitConnection = useRef(false);
  useEffect(() => {
    if (didInitConnection.current || whatsappConnections.length === 0) return;
    didInitConnection.current = true;
    const active = whatsappConnections.find(c => c.status === 'connected' || c.status === 'active');
    setSelectedConnectionId(active ? active.id : (whatsappConnections[0]?.id || ''));
  }, [whatsappConnections]);

  // Al cambiar de organización se limpia el estado local para evitar
  // contaminar la nueva sesión con la conversación/línea de la anterior.
  const prevOrgIdRef = useRef(organizationId);
  useEffect(() => {
    if (prevOrgIdRef.current === organizationId) return;
    prevOrgIdRef.current = organizationId;
    setSelectedConv(null);
    setPendingMessages([]);
    pendingPayloadsRef.current.clear();
    didInitConnection.current = false;
    setSelectedConnectionId('');
    setShowMobileChat(false);
    setPreviewImage(null);
    setSelectedSticker(null);
  }, [organizationId]);

  // Agentes reales del equipo para asignación.
  const agentsQuery = useQuery({
    queryKey: queryKeys.assignment.agents(organizationId),
    queryFn: getTeamUsers,
    enabled: !!organizationId,
    select: (data) => (Array.isArray(data) ? data : []),
  });
  const systemAgents = agentsQuery.data ?? [];

  // Catálogos: se cargan bajo demanda al abrir el selector.
  const catalogsQuery = useQuery({
    queryKey: queryKeys.catalogs.list(organizationId),
    queryFn: getCatalogs,
    enabled: !!organizationId && isCatalogOpen,
    staleTime: 5 * 60 * 1000,
  });
  const catalogs = catalogsQuery.data ?? [];
  const loadingCatalogs = catalogsQuery.isFetching;

  // Actualización local del cache del listado (tags, potencial, asignación, etc.)
  const updateConversationCache = (convId: string, updater: (conv: any) => any) => {
    queryClient.setQueryData(conversationsListKey, (old: any) => {
      if (!old?.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page: any[]) =>
          page.map((conv: any) => (conv._id === convId ? updater(conv) : conv))
        ),
      };
    });
  };

  const removeConversationCache = (convId: string) => {
    queryClient.setQueryData(conversationsListKey, (old: any) => {
      if (!old?.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page: any[]) => page.filter((conv: any) => conv._id !== convId)),
      };
    });
  };

  // Mensajes optimistas: burbuja `tmp-*` visible mientras el backend procesa.
  const addPendingChatMessage = (optimistic: any) => {
    const convId = selectedConv?._id;
    if (!convId) return null;
    const tmpId = optimistic._id;
    setPendingMessages((prev) => [...prev.filter((m) => m._id !== tmpId), { ...optimistic, __convId: convId }]);
    return { convId, tmpId };
  };

  // Payloads de mensajes pendientes: se guardan en un ref (no en estado) para
  // poder reintentar un envío fallido sin duplicar la burbuja optimista.
  const pendingPayloadsRef = useRef(new Map<string, { convId: string; payload: Record<string, any> }>());

  const clearPendingChatMessage = (tmpId: string) => {
    pendingPayloadsRef.current.delete(tmpId);
    setPendingMessages((prev) => prev.filter((m) => m._id !== tmpId));
  };

  const markPendingChatMessageFailed = (tmpId: string) => {
    setPendingMessages((prev) => prev.map((m) => (m._id === tmpId ? { ...m, status: 'failed' } : m)));
  };

  // Envía el payload y reconcilia el temporal con la respuesta real del backend.
  // Si falla, el temporal queda en estado 'failed' y se puede reintentar.
  const sendPendingChatMessage = async (
    tracked: { convId: string; tmpId: string },
    payload: Record<string, any>,
    opts?: { errorTitle?: string; errorMessage?: string }
  ) => {
    pendingPayloadsRef.current.set(tracked.tmpId, { convId: tracked.convId, payload });
    setPendingMessages((prev) => prev.map((m) => (m._id === tracked.tmpId ? { ...m, status: 'sending' } : m)));
    try {
      const response = await api.post(`/conversations/${tracked.convId}/send`, {
        ...payload,
        whatsapp_connection_id: selectedConnectionId || undefined,
      });
      clearPendingChatMessage(tracked.tmpId);
      const real = response.data;
      queryClient.setQueryData(queryKeys.conversations.messages(organizationId, tracked.convId), (old: any) => {
        const list = Array.isArray(old) ? old : [];
        return list.some((m: any) => m._id === real?._id) ? list : [...list, real];
      });
      return real;
    } catch (err: any) {
      markPendingChatMessageFailed(tracked.tmpId);
      addNotification({
        type: 'error',
        title: opts?.errorTitle || 'Error',
        message: err?.response?.data?.error || opts?.errorMessage || 'Error al enviar el mensaje. Verifica la conexión.',
      });
      return null;
    }
  };

  // Reintento manual de un mensaje fallido: reutiliza el payload guardado.
  const retryPendingMessage = (tmpId: string) => {
    const entry = pendingPayloadsRef.current.get(tmpId);
    if (!entry) return;
    void sendPendingChatMessage({ convId: entry.convId, tmpId }, entry.payload);
  };

  const sendChatMessage = (
    payload: Record<string, any>,
    optimistic: any,
    opts?: { errorTitle?: string; errorMessage?: string }
  ) => {
    const tracked = addPendingChatMessage(optimistic);
    if (!tracked) return Promise.resolve(null);
    return sendPendingChatMessage(tracked, payload, opts);
  };

  useEffect(() => {
    const interval = window.setInterval(() => setWindowClock(Date.now()), 60000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewImage(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Auto-hide scrollbar after 3 seconds of inactivity
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolling(true);
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      scrollTimeoutRef.current = setTimeout(() => {
        setIsScrolling(false);
      }, 3000);
    };

    const scrollContainers = document.querySelectorAll('.custom-scrollbar');
    scrollContainers.forEach(container => {
      container.addEventListener('scroll', handleScroll);
    });

    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      scrollContainers.forEach(container => {
        container.removeEventListener('scroll', handleScroll);
      });
    };
  }, []);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const lastMessagesLength = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartedAtRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isScrolling, setIsScrolling] = useState(false);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [mutedConversations, setMutedConversations] = useState<Set<string>>(new Set());
  const [isChatSearchOpen, setIsChatSearchOpen] = useState(false);
  const [chatSearchTerm, setChatSearchTerm] = useState('');
  const [chatSearchIndex, setChatSearchIndex] = useState(0);
  const chatSearchRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Start New Conversation State
  const [showStartModal, setShowStartModal] = useState(false);
  const [startProvider, setStartProvider] = useState<'baileys' | 'whatsapp_cloud'>('baileys');
  const [startPhone, setStartPhone] = useState('');
  const [startText, setStartText] = useState('');
  const [startCloudConnId, setStartCloudConnId] = useState('');
  const [startBaileysConnId, setStartBaileysConnId] = useState('');
  const [cloudConnections, setCloudConnections] = useState<any[]>([]);
  const [metaTemplates, setMetaTemplates] = useState<any[]>([]);
  const [metaTemplatesError, setMetaTemplatesError] = useState('');
  const [loadingMetaTemplates, setLoadingMetaTemplates] = useState(false);
  const [selectedTemplateName, setSelectedTemplateName] = useState('');
  const [selectedTemplateLang, setSelectedTemplateLang] = useState('es');
  const [templateParamValues, setTemplateParamValues] = useState<Record<string, string>>({});
  const [templatePreviewOpen, setTemplatePreviewOpen] = useState(true);
  const [submittingStart, setSubmittingStart] = useState(false);

  // Enviar ubicación
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [locationLat, setLocationLat] = useState('');
  const [locationLng, setLocationLng] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [locating, setLocating] = useState(false);

  const selectedConnection = useMemo(
    () => whatsappConnections.find(c => c.id === selectedConnectionId),
    [whatsappConnections, selectedConnectionId]
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (waMenuRef.current && !waMenuRef.current.contains(event.target as Node)) {
        setIsWaConnectionMenuOpen(false);
      }
      if (flowsMenuRef.current && !flowsMenuRef.current.contains(event.target as Node)) {
        setIsFlowsMenuOpen(false);
      }
    };
    if (isWaConnectionMenuOpen || isFlowsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isWaConnectionMenuOpen, isFlowsMenuOpen]);

  const toggleFlowsMenu = async () => {
    const next = !isFlowsMenuOpen;
    setIsFlowsMenuOpen(next);
    setIsWaConnectionMenuOpen(false);
    setIsFilterOpen(false);
    setIsMenuOpen(false);
    if (next) {
      setFlowsLoading(true);
      try {
        setFlowsList(await flowService.getFlows());
      } catch {
        setFlowsList([]);
      } finally {
        setFlowsLoading(false);
      }
    }
  };

  const handleToggleFlowStatus = async (flow: FlowBot, e: React.MouseEvent) => {
    e.stopPropagation();
    const flowId = flow.id || flow._id;
    if (!flowId || togglingFlowId) return;
    setTogglingFlowId(flowId);
    try {
      const updated = await flowService.toggleFlowStatus(flowId);
      setFlowsList(prev => prev.map(f => ((f.id || f._id) === flowId ? { ...f, ...updated } : f)));
      addNotification({
        type: 'success',
        title: updated.status === 'active' ? 'Automatización activada' : 'Automatización desactivada',
        message: flow.name,
      });
    } catch (err: any) {
      addNotification({
        type: 'error',
        title: 'No se pudo actualizar la automatización',
        message: err?.response?.data?.error || 'Inténtalo de nuevo.',
      });
    } finally {
      setTogglingFlowId(null);
    }
  };

  const openNewConversationModal = async () => {
    setShowStartModal(true);
    setStartPhone('');
    setStartText('');
    setSelectedTemplateName('');
    setTemplateParamValues({});
    setStartBaileysConnId(selectedConnectionId || (whatsappConnections.find(c => c.type === 'baileys')?.id || ''));
    try {
      const res = await api.get('/platform/connections');
      const conns = (res.data || []).filter((c: any) => c.platform_type === 'whatsapp');
      setCloudConnections(conns);
      const preferred = conns.find((c: any) => c.status === 'connected') || conns[0];
      if (preferred) {
        setStartCloudConnId(preferred.id);
        fetchMetaTemplates(preferred.id);
      }
    } catch {
      setCloudConnections([]);
    }
  };

  const fetchMetaTemplates = async (connId: string) => {
    if (!connId) return;
    setLoadingMetaTemplates(true);
    setMetaTemplatesError('');
    try {
      const res = await api.get(`/platform/connections/${connId}/templates`);
      setMetaTemplates(res.data || []);
      setSelectedTemplateName('');
      setSelectedTemplateLang('es');
      setTemplateParamValues({});
      if (res.data?.length > 0) {
        setSelectedTemplateName(res.data[0].name);
        setSelectedTemplateLang(res.data[0].language || 'es');
      }
    } catch (err: any) {
      console.error('Error loading Meta templates', err);
      setMetaTemplates([]);
      setMetaTemplatesError(err?.response?.data?.error || 'No se pudieron cargar las plantillas de Meta.');
    } finally {
      setLoadingMetaTemplates(false);
    }
  };

  // Extrae las variables del BODY de una plantilla Meta (nombradas {{nombre}} o posicionales {{1}})
  const getMetaTemplateVars = (tpl: any): { names: string[]; named: boolean } => {
    const body = (tpl?.components || []).find((c: any) => c.type === 'BODY');
    const rawVars: any[] = body?.variables || [];
    let names: string[] = [];
    let named = false;
    if (rawVars.length > 0) {
      names = rawVars.map((v: any) => String(v?.name ?? '')).filter(Boolean);
      named = names.some((n) => !/^\d+$/.test(n));
    } else {
      const text = String(body?.text || '');
      names = [...new Set([...text.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1].trim()))].filter(Boolean);
      named = names.some((n) => /[A-Za-z_]/.test(n));
    }
    if (!named) {
      names = names.map((n) => String(parseInt(n, 10))).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    }
    return { names, named };
  };

  const buildTemplateComponents = (tpl: any) => {
    const { names, named } = getMetaTemplateVars(tpl);
    if (names.length === 0) return [];
    const parameters = names.map((name, i) => ({
      type: 'text',
      text: templateParamValues[name] ?? '',
      ...(named ? { parameter_name: name } : { index: i + 1 }),
    }));
    return [{ type: 'body', parameters }];
  };

  const refreshConversationsList = () =>
    queryClient.invalidateQueries({ queryKey: conversationsListKey });

  const handleStartConversationSubmit = async () => {
    if (!startPhone.trim()) {
      addNotification({ type: 'error', title: 'Teléfono requerido', message: 'Ingresa el número de teléfono.' });
      return;
    }

    if (startProvider === 'whatsapp_cloud' && !selectedTemplateName) {
      addNotification({ type: 'error', title: 'Template requerido', message: 'Selecciona una plantilla aprobada por Meta.' });
      return;
    }

    let templateComponents: any[] = [];
    if (startProvider === 'whatsapp_cloud') {
      const tpl = metaTemplates.find((t: any) => t.name === selectedTemplateName);
      const { names } = getMetaTemplateVars(tpl);
      const missing = names.filter((n) => !(templateParamValues[n] || '').trim());
      if (missing.length > 0) {
        addNotification({ type: 'error', title: 'Variables incompletas', message: `Completa: ${missing.join(', ')}` });
        return;
      }
      templateComponents = buildTemplateComponents(tpl);
    }

    if (startProvider === 'baileys' && !startText.trim()) {
      addNotification({ type: 'error', title: 'Mensaje requerido', message: 'Escribe un mensaje inicial.' });
      return;
    }

    setSubmittingStart(true);
    try {
      const payload = {
        phoneNumber: startPhone.trim(),
        text: startText.trim(),
        templateName: selectedTemplateName,
        languageCode: selectedTemplateLang,
        components: templateComponents.length > 0 ? templateComponents : undefined,
        connectionId: startProvider === 'whatsapp_cloud' ? startCloudConnId : (startBaileysConnId || selectedConnectionId || undefined),
        provider: startProvider
      };

      const res = await api.post('/conversations/start', payload);
      addNotification({ type: 'success', title: 'Conversación iniciada', message: 'El mensaje ha sido enviado correctamente.' });
      setShowStartModal(false);

      if (res.data?.conversation) {
        setSelectedConv(res.data.conversation);
        setShowMobileChat(true);
      }
      refreshConversationsList();
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error al iniciar', message: err.response?.data?.error || err.message });
    } finally {
      setSubmittingStart(false);
    }
  };

  const scrollToBottom = () => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  };

  const isNearBottom = () => {
    const el = messagesContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 100;
  };

  const formatPhoneNumber = (phone: string) => {
    if (!phone) return { prefix: '', number: '' };

    // Convertir a string y limpiar espacios y caracteres especiales
    let cleanPhone = String(phone).trim();

    // Eliminar caracteres comunes de WhatsApp (como @c.us, @s.whatsapp.net, etc.)
    cleanPhone = cleanPhone.replace(/@c\.us$/i, '');
    cleanPhone = cleanPhone.replace(/@s\.whatsapp\.net$/i, '');
    cleanPhone = cleanPhone.replace(/@g\.us$/i, '');
    cleanPhone = cleanPhone.replace(/@whatsapp\.net$/i, '');

    // Eliminar cualquier otro carácter no numérico excepto el +
    cleanPhone = cleanPhone.replace(/[^\d+]/g, '');

    // Si el número está vacío después de limpiar
    if (!cleanPhone) return { prefix: '', number: '' };

    // Códigos de país comunes (ISO 3166-1)
    const countryCodes = ['1', '7', '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44', '45', '46', '47', '48', '49', '51', '52', '53', '54', '55', '56', '57', '58', '60', '61', '62', '63', '64', '65', '66', '81', '82', '84', '86', '88', '91', '92', '93', '94', '95', '98'];

    // Detectar si tiene prefijo internacional (+)
    if (cleanPhone.startsWith('+')) {
      const match = cleanPhone.match(/^\+(\d{1,3})(.*)$/);
      if (match) {
        const potentialPrefix = match[1];
        // Verificar si es un código de país válido
        if (countryCodes.includes(potentialPrefix)) {
          return {
            prefix: '+' + potentialPrefix,
            number: match[2].trim()
          };
        }
        // Si no es código de país conocido, intentar con 2 dígitos
        if (potentialPrefix.length === 3) {
          const twoDigitPrefix = potentialPrefix.substring(0, 2);
          if (countryCodes.includes(twoDigitPrefix)) {
            return {
              prefix: '+' + twoDigitPrefix,
              number: potentialPrefix.substring(2) + match[2].trim()
            };
          }
        }
      }
    }

    // Intentar detectar prefijo sin + (ej: 51 para Perú, 1 para USA, etc.)
    const digitsOnly = cleanPhone.replace(/\D/g, '');
    if (digitsOnly.length >= 10) {
      // Intentar coincidir con códigos de país conocidos
      for (const code of countryCodes.sort((a, b) => b.length - a.length)) {
        if (digitsOnly.startsWith(code)) {
          const remainingLength = digitsOnly.length - code.length;
          // Verificar que el número restante tenga longitud razonable (8-10 dígitos)
          if (remainingLength >= 8 && remainingLength <= 10) {
            return {
              prefix: '+' + code,
              number: digitsOnly.substring(code.length)
            };
          }
        }
      }
    }

    // Si no tiene prefijo detectado, asumir formato local
    return {
      prefix: '',
      number: cleanPhone
    };
  };

  const getRealPhoneNumber = (contact: any) => {
    // Intentar obtener el número real de múltiples campos posibles
    let realPhone = contact.phoneNumber;

    // Si phoneNumber parece un ID (muy largo), buscar en otros campos
    if (!realPhone || realPhone.length > 15) {
      realPhone = contact.phone || contact.contactPhone || contact.mobile || contact.cell || contact.whatsappNumber || contact.waNumber;
    }

    // Si aún no hay número válido, usar el ID como fallback
    if (!realPhone) {
      realPhone = contact.phoneNumber || contact.id;
    }

    // Si parece un ID largo (LID de WhatsApp @lid) y no corresponde a un número real, no mostrarlo
    const digitsOnly = (realPhone || '').replace(/\D/g, '');
    const looksLikeLid = digitsOnly.length > 15 || (realPhone || '').length > 15;
    if (looksLikeLid) return '';

    return realPhone;
  };

  const conversations = useMemo(() => {
    let filtered = allConversations;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(conv => {
        const realPhone = getRealPhoneNumber(conv.contactId);
        const lastMessage = conv.lastMessageContent || conv.lastMessage || '';
        return (conv.contactId?.name || '').toLowerCase().includes(term) ||
          (realPhone || '').includes(term) ||
          lastMessage.toLowerCase().includes(term);
      });
    }

    if (filterStatus !== 'all') {
      filtered = filtered.filter(conv => {
        if (filterStatus === 'unread') return (conv.unreadCount || 0) > 0;
        if (filterStatus === 'groups') return Boolean(conv.contactId?.isGroup);
        return true;
      });
    }

    if (filterChannels.length > 0) {
      filtered = filtered.filter(conv => filterChannels.includes(normalizeChannel(conv.channel)));
    }

    return filtered;
  }, [allConversations, searchTerm, filterStatus, filterChannels]);

  useEffect(() => {
    if (messages.length > lastMessagesLength.current || isNearBottom()) {
      scrollToBottom();
    }
    lastMessagesLength.current = messages.length;
  }, [messages]);

  useEffect(() => {
    lastMessagesLength.current = 0;
    setChatSearchTerm('');
    setChatSearchIndex(0);
    setIsChatSearchOpen(false);
  }, [selectedConv]);

  // Deep links: si la conversación no está en las páginas cargadas, se pide al
  // backend (GET /conversations/:id). Se intenta una sola vez por id.
  const deepLinkFetchedRef = useRef(new Set<string>());
  // Devuelve: conversación | null (404, no existe) | undefined (error transitorio).
  const fetchConversationById = async (convId: string): Promise<any | null | undefined> => {
    if (!organizationId) return null;
    try {
      return await queryClient.fetchQuery({
        queryKey: queryKeys.conversations.detail(organizationId, convId),
        queryFn: () => getConversationById(convId),
        staleTime: 30 * 1000,
        retry: 1,
      });
    } catch (err: any) {
      if (err?.response?.status === 404) return null;
      return undefined;
    }
  };

  useEffect(() => {
    if (!id || selectedConv?._id === id) return;
    // Busca en TODAS las páginas cargadas (no en la lista filtrada).
    const loaded = allConversations.find(c => c._id === id || c.id === id);
    if (loaded) {
      setSelectedConv(loaded);
      setShowMobileChat(true);
      return;
    }
    if (conversationsQuery.isLoading || deepLinkFetchedRef.current.has(id)) return;
    let cancelled = false;
    deepLinkFetchedRef.current.add(id);
    void (async () => {
      const conv = await fetchConversationById(id);
      if (cancelled) return;
      if (conv === undefined) {
        deepLinkFetchedRef.current.delete(id);
        return;
      }
      if (conv) {
        setSelectedConv(conv);
        setShowMobileChat(true);
      } else {
        addNotification({
          type: 'error',
          title: 'Conversación no encontrada',
          message: 'No se encontró un chat activo para este cliente.'
        });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, allConversations, conversationsQuery.isLoading, selectedConv?._id]);

  useEffect(() => {
    const conversationId = searchParams.get('conversationId');
    if (!conversationId) return;
    const conv = allConversations.find(c => c._id === conversationId || c.id === conversationId);
    const cleanParam = () => {
      searchParams.delete('conversationId');
      navigate('/conversations', { replace: true });
    };
    if (conv) {
      setSelectedConv(conv);
      setShowMobileChat(true);
      cleanParam();
      return;
    }
    if (conversationsQuery.isLoading || deepLinkFetchedRef.current.has(conversationId)) return;
    let cancelled = false;
    deepLinkFetchedRef.current.add(conversationId);
    void (async () => {
      const fetched = await fetchConversationById(conversationId);
      if (cancelled) return;
      if (fetched === undefined) {
        deepLinkFetchedRef.current.delete(conversationId);
        return;
      }
      if (fetched) {
        setSelectedConv(fetched);
        setShowMobileChat(true);
      } else {
        addNotification({
          type: 'error',
          title: 'Conversación no encontrada',
          message: 'No se encontró un chat activo para este cliente.'
        });
      }
      cleanParam();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, allConversations, conversationsQuery.isLoading, navigate, addNotification]);

  const toggleCatalog = () => {
    setIsCatalogOpen(!isCatalogOpen);
  };

  const handleSelectProduct = async (item: any) => {
    if (!selectedConv || sending) return;
    setIsCatalogOpen(false);

    const productText = `*${item.title}*\n${item.description ? item.description + '\n' : ''}${item.price ? 'Precio: ' + item.price + '\n' : ''}${item.url ? 'Enlace: ' + item.url : ''}`;

    setSending(true);

    const optimistic = {
      _id: `tmp-${Date.now()}`,
      direction: 'outbound',
      content: item.media_url ? { url: item.media_url, caption: productText } : productText,
      createdAt: new Date().toISOString(),
      type: item.media_url ? 'image' : 'text',
      status: 'sending'
    };

    try {
      await sendChatMessage(
        {
          text: productText,
          mediaUrl: item.media_url,
          mediaType: 'image',
        },
        optimistic,
        { errorMessage: 'Error al enviar el producto. Verifica la conexión.' }
      );
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // Grabar en el mejor formato de CAPTURA del navegador (webm/opus es el
      // más fiable en Chrome; ogg/opus en Firefox). El backend convierte después
      // a ogg/opus, que es el formato que WhatsApp entrega como nota de voz.
      // No forcemos audio/mp4 para grabar: en algunos navegadores captura audio
      // casi vacío (header válido pero duración ~0s).
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/mp4;codecs=mp4a.40.2']
        .find(t => MediaRecorder.isTypeSupported(t));
      const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType || 'audio/webm' });
        if (!selectedConv) return;

        // Evitar notas de voz vacías: WhatsApp descarta (failed) audios que
        // duran menos de ~500ms. No enviar y avisar al usuario.
        const elapsedMs = Date.now() - recordingStartedAtRef.current;
        if (elapsedMs < 500) {
          audioChunksRef.current = [];
          addNotification({ type: 'error', title: 'Audio demasiado corto', message: 'Mantén la grabación al menos un segundo.' });
          return;
        }
        if (audioBlob.size === 0) return;

        const optimistic = {
          _id: `tmp-${Date.now()}`,
          direction: 'outbound',
          content: JSON.stringify({ url: URL.createObjectURL(audioBlob), type: 'audio' }),
          createdAt: new Date().toISOString(),
          type: 'audio',
          status: 'sending'
        };
        const tracked = addPendingChatMessage(optimistic);

        // Leer el audio como base64 (data URL) y enviarlo por JSON, igual que
        // fotos/documentos. El backend lo sube a Graph API y lo envía por id.
        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = reader.result as string;
          if (!tracked) return;
          await sendPendingChatMessage(
            tracked,
            {
              mediaUrl: dataUrl,
              mediaType: 'audio',
              caption: '',
            },
            { errorMessage: 'Error al enviar el audio.' }
          );
        };
        reader.onerror = () => {
          if (tracked) clearPendingChatMessage(tracked.tmpId);
          addNotification({ type: 'error', title: 'Error', message: 'No se pudo leer el audio.' });
        };
        reader.readAsDataURL(audioBlob);
      };

      mediaRecorder.start();
      recordingStartedAtRef.current = Date.now();
      setIsRecording(true);
      setRecordingDuration(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo acceder al micrófono.' });
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stream.getTracks().forEach(t => t.stop());
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    audioChunksRef.current = [];
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const getTagColor = (tag: string) => {
    const colors = [
      'bg-accent-500/10 text-accent-600 dark:text-accent-400',
      'bg-blue-500/10 text-blue-600 dark:text-blue-400',
      'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      'bg-violet-500/10 text-violet-600 dark:text-violet-400',
      'bg-amber-500/10 text-amber-600 dark:text-amber-400',
      'bg-rose-500/10 text-rose-600 dark:text-rose-400',
      'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400',
    ];
    let hash = 0;
    for (let i = 0; i < tag.length; i++) hash = tag.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
  };

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [recentEmojis, setRecentEmojis] = useState<string[]>(loadRecentEmojis);
  const [stickers, setStickers] = useState<ChatSticker[]>(loadStickers);
  const messageInputRef = useRef<HTMLInputElement>(null);

  const [quickReplies, setQuickReplies] = useState<string[]>(loadQuickReplies);
  const [isQuickRepliesOpen, setIsQuickRepliesOpen] = useState(false);
  const [isComposerMenuOpen, setIsComposerMenuOpen] = useState(false);
  const [newQuickReply, setNewQuickReply] = useState('');
  const [editingQuickReplyIndex, setEditingQuickReplyIndex] = useState<number | null>(null);
  const [editingQuickReplyValue, setEditingQuickReplyValue] = useState('');

  const [chatThemeId, setChatThemeId] = useState<string>(() => {
    const stored = localStorage.getItem(CHAT_THEME_STORAGE_KEY);
    return stored && CHAT_THEMES.some(t => t.id === stored) ? stored : 'hex';
  });
  const [isChatThemeOpen, setIsChatThemeOpen] = useState(false);
  const [solidChatColor, setSolidChatColor] = useState<string>(() => localStorage.getItem(CHAT_SOLID_COLOR_STORAGE_KEY) || '#efeae2');
  const [themeColorOverrides, setThemeColorOverrides] = useState<Record<string, ChatColorOverride>>(() => {
    try {
      return JSON.parse(localStorage.getItem(CHAT_THEME_COLORS_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_THEME_STORAGE_KEY, chatThemeId);
    } catch {
      // ignora cuota/almacenamiento no disponible
    }
  }, [chatThemeId]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_SOLID_COLOR_STORAGE_KEY, solidChatColor);
    } catch {
      // ignora cuota/almacenamiento no disponible
    }
  }, [solidChatColor]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_THEME_COLORS_STORAGE_KEY, JSON.stringify(themeColorOverrides));
    } catch {
      // ignora cuota/almacenamiento no disponible
    }
  }, [themeColorOverrides]);

  const shadeHex = (key: string) => rgbTripletToHex(accentRgb?.[key] || '120 120 120');
  const resolveColor = (c: string) => (c.startsWith('#') ? c : shadeHex(c));

  const getThemeColors = (t: ChatTheme, isDark: boolean): { bg: string; color?: string } => {
    if (t.solid) return { bg: solidChatColor };
    const cfg = isDark ? t.dark : t.light;
    const ov = themeColorOverrides[t.id];
    return {
      bg: ov?.bg ?? resolveColor(cfg.bg),
      color: cfg.build ? ov?.color ?? (cfg.color ? resolveColor(cfg.color) : '') : undefined,
    };
  };

  const getThemeAppearance = (t: ChatTheme, isDark: boolean): { bg: string; image?: string; opacity: number; blend?: CSSProperties['mixBlendMode'] } => {
    const colors = getThemeColors(t, isDark);
    if (t.solid) return { bg: colors.bg, image: undefined, opacity: 1, blend: undefined };
    const cfg = isDark ? t.dark : t.light;
    const image = cfg.build ? cfg.build(colors.color || '') : undefined;
    return { bg: colors.bg, image, opacity: cfg.opacity ?? 1, blend: cfg.blend };
  };

  const setThemeBg = (id: string, value: string) =>
    setThemeColorOverrides(prev => ({ ...prev, [id]: { ...prev[id], bg: value } }));
  const setThemePatternColor = (id: string, value: string) =>
    setThemeColorOverrides(prev => ({ ...prev, [id]: { ...prev[id], color: value } }));
  const resetThemeColors = (id: string) =>
    setThemeColorOverrides(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

  const chatTheme = CHAT_THEMES.find(t => t.id === chatThemeId) || CHAT_THEMES[0];
  const chatThemeMode = getThemeAppearance(chatTheme, isDark);
  const chatThemeColors = getThemeColors(chatTheme, false);

  useEffect(() => {
    try {
      localStorage.setItem(QUICK_REPLIES_STORAGE_KEY, JSON.stringify(quickReplies));
    } catch {
      // ignora cuota/almacenamiento no disponible
    }
  }, [quickReplies]);

  useEffect(() => {
    persistRecentEmojis(recentEmojis);
  }, [recentEmojis]);

  useEffect(() => {
    persistStickers(stickers);
  }, [stickers]);

  const addQuickReply = () => {
    const value = newQuickReply.trim();
    if (!value) return;
    setQuickReplies(prev => [...prev, value]);
    setNewQuickReply('');
  };

  const saveQuickReply = (index: number) => {
    const value = editingQuickReplyValue.trim();
    if (value) {
      setQuickReplies(prev => prev.map((r, i) => (i === index ? value : r)));
    }
    setEditingQuickReplyIndex(null);
    setEditingQuickReplyValue('');
  };

  const deleteQuickReply = (index: number) => {
    setQuickReplies(prev => prev.filter((_, i) => i !== index));
    if (editingQuickReplyIndex === index) {
      setEditingQuickReplyIndex(null);
      setEditingQuickReplyValue('');
    }
  };

  const handleEmojiSelect = (emoji: string) => {
    const input = messageInputRef.current;
    const start = input?.selectionStart ?? messageText.length;
    const end = input?.selectionEnd ?? start;
    setMessageText(prev => prev.slice(0, start) + emoji + prev.slice(end));
    setRecentEmojis(prev => [emoji, ...prev.filter(e => e !== emoji)].slice(0, MAX_RECENT_EMOJIS));
    // Mantiene el foco en el mensaje para insertar varios emojis seguidos.
    requestAnimationFrame(() => {
      const el = messageInputRef.current;
      if (!el) return;
      el.focus();
      const caret = start + emoji.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const addStickerToCollection = (sticker: ChatSticker) => {
    if (stickers.some(s => s.url === sticker.url)) {
      addNotification({ type: 'info', title: 'Sticker ya guardado', message: '' });
      return false;
    }
    if (stickers.length >= MAX_STICKERS) {
      addNotification({ type: 'warning', title: 'Límite alcanzado', message: `Puedes guardar hasta ${MAX_STICKERS} stickers.` });
      return false;
    }
    setStickers(prev => [sticker, ...prev]);
    return true;
  };

  const handleAddStickerFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      addNotification({ type: 'error', title: 'Archivo no compatible', message: 'Selecciona una imagen para crear el sticker.' });
      return;
    }
    try {
      const sticker = await fileToSticker(file);
      if (addStickerToCollection(sticker)) {
        addNotification({ type: 'success', title: 'Sticker agregado', message: 'Ya puedes enviarlo desde el desplegable.' });
      }
    } catch (err: any) {
      addNotification({ type: 'error', title: 'No se pudo crear el sticker', message: err?.message || 'Intenta con otra imagen.' });
    }
  };

  const handleSaveStickerFromMessage = async (url: string) => {
    try {
      const sticker = await urlToSticker(url);
      if (addStickerToCollection(sticker)) {
        addNotification({ type: 'success', title: 'Sticker guardado', message: 'Está disponible en Emojis → Stickers.' });
      }
    } catch (err: any) {
      addNotification({ type: 'error', title: 'No se pudo guardar el sticker', message: err?.message || 'Intenta de nuevo.' });
    }
  };

  const handleDeleteSticker = (id: string) => {
    setStickers(prev => prev.filter(s => s.id !== id));
  };

  const handleSendSticker = async (sticker: ChatSticker) => {
    if (!selectedConv) return;
    setShowEmojiPicker(false);

    const optimistic = {
      _id: `tmp-sticker-${Date.now()}`,
      direction: 'outbound',
      content: JSON.stringify({ url: sticker.url, type: 'sticker', filename: `${sticker.name || 'sticker'}.webp`, caption: '' }),
      createdAt: new Date().toISOString(),
      type: 'sticker',
      status: 'sending',
    };

    await sendChatMessage(
      {
        mediaUrl: sticker.url,
        mediaType: 'sticker',
        filename: `${sticker.name || 'sticker'}.webp`,
        caption: '',
      },
      optimistic,
      {
        errorTitle: 'No se pudo enviar el sticker',
        errorMessage: 'Verifica la conexión de WhatsApp.',
      }
    );
  };

  const MessageStatus = ({ status, tone = 'light' }: { status?: string; tone?: 'light' | 'dark' }) => {
    const muted = tone === 'dark' ? 'text-white/80' : 'text-gray-400 dark:text-gray-500';
    const read = tone === 'dark' ? 'text-sky-300' : 'text-blue-500 dark:text-blue-400';
    const error = tone === 'dark' ? 'text-red-300' : 'text-red-500';

    if (status === 'error' || status === 'failed') {
      return <span className={`text-[9px] font-bold ${error}`}>Error</span>;
    }
    if (status === 'sending') {
      return <span className={`text-[9px] font-bold ${muted}`}>...</span>;
    }
    if (status === 'read') {
      return <CheckCheck className={`w-4 h-4 ${read}`} />;
    }
    if (status === 'delivered') {
      return <CheckCheck className={`w-4 h-4 ${muted}`} />;
    }
    return <Check className={`w-3.5 h-3.5 ${muted}`} />;
  };

  // Estado de mensaje con acción de reintento para temporales fallidos (tmp-*).
  const MessageStatusWithRetry = ({ message, tone = 'light' }: { message: any; tone?: 'light' | 'dark' }) => {
    const isFailedPending = message?.status === 'failed'
      && typeof message?._id === 'string'
      && message._id.startsWith('tmp-');
    return (
      <span className="inline-flex items-center gap-1">
        <MessageStatus status={message?.status} tone={tone} />
        {isFailedPending && (
          <button
            type="button"
            onClick={() => retryPendingMessage(message._id)}
            title="No se pudo enviar. Toca para reintentar"
            className={`p-0.5 rounded-full transition-colors ${tone === 'dark' ? 'text-red-200 hover:text-white hover:bg-white/15' : 'text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10'}`}
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
      </span>
    );
  };

  const handleAttachFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConv || sending) return;

    const localUrl = URL.createObjectURL(file);
    const isImage = file.type.startsWith('image/');
    const mediaType = isImage ? 'image' : 'document';

    setSending(true);

    const optimistic = {
      _id: `tmp-${Date.now()}`,
      direction: 'outbound',
      content: JSON.stringify({ url: localUrl, type: mediaType, filename: file.name }),
      createdAt: new Date().toISOString(),
      type: mediaType,
      status: 'sending'
    };
    const tracked = addPendingChatMessage(optimistic);

    try {
      // Leer el archivo como base64 (data URL) y enviarlo por JSON.
      // Cloud API no acepta base64 como URL, así que el backend lo sube a
      // Graph API para obtener un media_id y lo envía.
      const reader = new FileReader();
      reader.onloadend = async () => {
        const dataUrl = reader.result as string;
        if (!tracked) return;
        await sendPendingChatMessage(
          tracked,
          {
            mediaUrl: dataUrl,
            mediaType,
            caption: '',
            filename: file.name || `archivo-${Date.now()}`,
          },
          { errorMessage: 'Error al enviar el archivo. Verifica la conexión.' }
        );
      };
      reader.onerror = () => {
        if (tracked) clearPendingChatMessage(tracked.tmpId);
        addNotification({ type: 'error', title: 'Error', message: 'No se pudo leer el archivo.' });
      };
      reader.readAsDataURL(file);
    } finally {
      setSending(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateConversationMetaLocal = (convId: string, patch: { tags?: string[]; isPotential?: boolean }) => {
    updateConversationCache(convId, (c: any) => ({ ...c, ...patch }));
    setSelectedConv((prev: any) => prev && prev._id === convId ? { ...prev, ...patch } : prev);
  };

  const handleTogglePotential = async () => {
    if (!selectedConv?._id || savingConversationMeta) return;
    const next = !selectedConv.isPotential;
    updateConversationMetaLocal(selectedConv._id, { isPotential: next });
    setSavingConversationMeta(true);
    try {
      const res = await api.patch(`/conversations/${selectedConv._id}`, { isPotential: next });
      updateConversationMetaLocal(selectedConv._id, { tags: res.data.tags, isPotential: res.data.isPotential });
    } catch (err) {
      console.error('Error updating potential:', err);
      updateConversationMetaLocal(selectedConv._id, { isPotential: !next });
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo actualizar el estado de potencial.' });
    } finally {
      setSavingConversationMeta(false);
    }
  };

  const handleAddTag = async () => {
    if (!selectedConv?._id || savingConversationMeta) return;
    const value = tagInput.trim();
    if (!value) return;
    const currentTags: string[] = Array.isArray(selectedConv.tags) ? selectedConv.tags : [];
    if (currentTags.some(t => t.toLowerCase() === value.toLowerCase())) {
      setTagInput('');
      return;
    }
    const nextTags = [...currentTags, value].slice(0, 20);
    setTagInput('');
    updateConversationMetaLocal(selectedConv._id, { tags: nextTags });
    setSavingConversationMeta(true);
    try {
      const res = await api.patch(`/conversations/${selectedConv._id}`, { tags: nextTags });
      updateConversationMetaLocal(selectedConv._id, { tags: res.data.tags, isPotential: res.data.isPotential });
    } catch (err) {
      console.error('Error adding tag:', err);
      updateConversationMetaLocal(selectedConv._id, { tags: currentTags });
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo agregar la etiqueta.' });
    } finally {
      setSavingConversationMeta(false);
    }
  };

  const handleRemoveTag = async (tag: string) => {
    if (!selectedConv?._id || savingConversationMeta) return;
    const currentTags: string[] = Array.isArray(selectedConv.tags) ? selectedConv.tags : [];
    const nextTags = currentTags.filter(t => t !== tag);
    updateConversationMetaLocal(selectedConv._id, { tags: nextTags });
    setSavingConversationMeta(true);
    try {
      const res = await api.patch(`/conversations/${selectedConv._id}`, { tags: nextTags });
      updateConversationMetaLocal(selectedConv._id, { tags: res.data.tags, isPotential: res.data.isPotential });
    } catch (err) {
      console.error('Error removing tag:', err);
      updateConversationMetaLocal(selectedConv._id, { tags: currentTags });
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo eliminar la etiqueta.' });
    } finally {
      setSavingConversationMeta(false);
    }
  };

  const handleMuteConversation = (convId: string) => {
    const isMuted = mutedConversations.has(convId);
    setMutedConversations(prev => {
      const next = new Set(prev);
      if (next.has(convId)) next.delete(convId);
      else next.add(convId);
      return next;
    });
    setIsChatMenuOpen(false);
    setIsMenuOpen(false);
    addNotification({ type: 'success', title: isMuted ? 'Silencio desactivado' : 'Conversación silenciada', message: '' });
  };

  const [blockedContacts, setBlockedContacts] = useState<Set<string>>(new Set());

  const handleBlockContact = (contactId?: string) => {
    if (!contactId) return;
    setBlockedContacts(prev => {
      const next = new Set(prev);
      if (next.has(contactId)) {
        next.delete(contactId);
        return next;
      }
      next.add(contactId);
      return next;
    });
    setIsChatMenuOpen(false);
    setIsMenuOpen(false);
    const isBlocked = blockedContacts.has(contactId || '');
    addNotification({ type: 'success', title: isBlocked ? 'Contacto desbloqueado' : 'Contacto bloqueado', message: '' });
  };

  const handleSearchInChat = () => {
    setIsChatSearchOpen(true);
    setChatSearchTerm('');
    setChatSearchIndex(0);
    setIsChatMenuOpen(false);
    setIsMenuOpen(false);
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('input[placeholder="Buscar..."]');
      input?.focus();
    }, 100);
  };

  const parseMessage = (content: any): string => {
    if (!content) return '';
    try {
      let parsed = content;
      if (typeof parsed === 'string') {
        try {
          parsed = JSON.parse(parsed);
          // Handle double stringification
          if (typeof parsed === 'string') {
            parsed = JSON.parse(parsed);
          }
        } catch {
          // If it fails to parse, it's likely just plain text
          // (or a very malformed JSON string, which we just return as is)
        }
      }

      if (typeof parsed === 'string') {
        if (parsed.startsWith('data:image/') || parsed.startsWith('data:video/') || parsed.startsWith('data:audio/') || parsed.startsWith('data:application/')) {
          return '';
        }
        return parsed;
      }

      if (parsed && typeof parsed === 'object') {
        if (parsed.deleted) return 'Mensaje eliminado';

        // La ubicación se muestra como tarjeta; solo devolvemos un caption
        // explícito para no duplicar nombre/dirección como texto.
        if (parsed.type === 'location' || parsed.location || parsed.locationMessage || parsed.liveLocationMessage) {
          return parsed.caption || parsed.location?.caption || '';
        }

        const body = parsed.caption ||
          parsed.media?.caption ||
          parsed.imageMessage?.caption ||
          parsed.videoMessage?.caption ||
          parsed.documentMessage?.caption ||
          parsed.body ||
          parsed.bodyText ||
          (typeof parsed.text === 'string' ? parsed.text : parsed.text?.body) ||
          parsed.conversation ||
          parsed.extendedTextMessage?.text ||
          parsed.interactive?.button_reply?.title ||
          parsed.interactive?.list_reply?.title ||
          (typeof parsed.message === 'string' ? parsed.message : parsed.message?.conversation || parsed.message?.extendedTextMessage?.text) ||
          parsed.response ||
          parsed.answer ||
          parsed.botMessage ||
          parsed.msg ||
          parsed.content;

        if (body && typeof body === 'string') return body;

        // If it's a media message without a text body
        if (parsed.url || parsed.media_url || parsed.mediaUrl || parsed.imageMessage || parsed.videoMessage || parsed.documentMessage || parsed.audioMessage || parsed.media) return '';

        // Fallback for simple single-key objects from bot
        const keys = Object.keys(parsed);
        if (keys.length === 1 && typeof parsed[keys[0]] === 'string') {
          return parsed[keys[0]];
        }
      }

      return '';
    } catch {
      return typeof content === 'string' ? content : '';
    }
  };

  const getMessageMedia = (content: any): { url: string; type: 'image' | 'video' | 'document' | 'audio' | 'sticker'; filename?: string } | null => {
    if (!content) return null;
    try {
      if (typeof content === 'string' && content.startsWith('data:')) {
        const isImage = content.startsWith('data:image/');
        const isVideo = content.startsWith('data:video/');
        const isAudio = content.startsWith('data:audio/');
        return {
          url: content,
          type: isImage ? 'image' : isVideo ? 'video' : isAudio ? 'audio' : 'document'
        };
      }

      let parsed = content;
      if (typeof content === 'string') {
        try {
          parsed = JSON.parse(content);
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
        } catch {
          // plain text
        }
      }

      if (parsed && typeof parsed === 'object') {
        const media =
          parsed.imageMessage ||
          parsed.videoMessage ||
          parsed.documentMessage ||
          parsed.audioMessage ||
          parsed.stickerMessage ||
          parsed.media;

        if (media?.url) {
          const declaredType = media.type || parsed.type || (parsed.stickerMessage ? 'sticker' : undefined);
          const type = declaredType === 'sticker' ? 'sticker'
            : media.mimetype?.startsWith('video') ? 'video'
              : media.mimetype?.startsWith('image') ? 'image'
                : media.mimetype?.startsWith('audio') ? 'audio'
                  : (declaredType === 'image' || declaredType === 'video' || declaredType === 'audio' || declaredType === 'document')
                    ? declaredType
                    : 'document';

          return {
            url: media.url,
            type,
            filename: media.fileName || media.filename
          };
        }

        const url = parsed.url || parsed.media_url || parsed.mediaUrl;
        if (url && typeof url === 'string') {
          const mimeOrType = parsed.type || parsed.mediaType || parsed.mimetype || '';
          if (mimeOrType === 'sticker' || (parsed.stickerMessage && !parsed.media)) {
            return { url, type: 'sticker', filename: parsed.filename };
          }
          if (mimeOrType === 'audio' || String(mimeOrType).startsWith('audio') || url.match(/\.(mp3|ogg|wav|m4a|aac)/i)) {
            return { url, type: 'audio', filename: parsed.filename };
          }
          if (mimeOrType === 'video' || String(mimeOrType).startsWith('video') || url.match(/\.(mp4|webm|mov|avi)/i)) {
            return { url, type: 'video', filename: parsed.filename };
          }
          if (mimeOrType === 'document' || String(mimeOrType).startsWith('application') || url.match(/\.(pdf|doc|docx|xls|xlsx|csv|zip)/i)) {
            return { url, type: 'document', filename: parsed.filename };
          }
          return { url, type: 'image', filename: parsed.filename };
        }
      }

      if (typeof content === 'string') {
        const match = content.match(/https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp|svg)/i);
        if (match) return { url: match[0], type: 'image' };
      }

      return null;
    } catch {
      if (typeof content === 'string') {
        if (content.startsWith('data:image/')) return { url: content, type: 'image' };
        if (content.startsWith('data:audio/')) return { url: content, type: 'audio' };
        if (content.startsWith('data:video/')) return { url: content, type: 'video' };
        if (content.startsWith('data:application/')) return { url: content, type: 'document' };
        const match = content.match(/https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp|svg)/i);
        if (match) return { url: match[0], type: 'image' };
      }
      return null;
    }
  };

  // Detecta el tipo de media aunque no haya URL (p.ej. mensajes viejos que se
  // guardaron sin archivo). Así el preview puede mostrar "Foto" en vez de
  // "Sin mensajes".
  const getMediaKind = (content: any): 'image' | 'video' | 'audio' | 'document' | 'sticker' | null => {
    if (!content) return null;

    let parsed = content;
    if (typeof content === 'string') {
      try {
        parsed = JSON.parse(content);
        if (typeof parsed === 'string') parsed = JSON.parse(parsed);
      } catch {
        return null;
      }
    }

    if (!parsed || typeof parsed !== 'object') return null;

    const media = parsed.media || parsed.imageMessage || parsed.videoMessage || parsed.audioMessage || parsed.documentMessage || parsed.stickerMessage;
    const explicitType = media?.type || parsed.type;
    if (explicitType === 'image' || explicitType === 'video' || explicitType === 'audio' || explicitType === 'document' || explicitType === 'sticker') {
      return explicitType;
    }

    if (!media) return null;

    const mime = media.mimetype || media.mime_type || '';
    if (typeof mime === 'string') {
      if (mime.startsWith('image')) return 'image';
      if (mime.startsWith('video')) return 'video';
      if (mime.startsWith('audio')) return 'audio';
    }

    if (parsed.imageMessage) return 'image';
    if (parsed.videoMessage) return 'video';
    if (parsed.audioMessage) return 'audio';
    if (parsed.documentMessage) return 'document';

    return null;
  };

  const getMessageLocation = (content: any): { latitude: number; longitude: number; name?: string; address?: string; url?: string } | null => {
    if (!content) return null;

    let parsed = content;
    if (typeof content === 'string') {
      try {
        parsed = JSON.parse(content);
        if (typeof parsed === 'string') parsed = JSON.parse(parsed);
      } catch {
        return null;
      }
    }

    if (!parsed || typeof parsed !== 'object') return null;

    const raw = parsed.location
      || parsed.locationMessage
      || parsed.liveLocationMessage
      || parsed.raw?.location
      || parsed.raw?.locationMessage
      || parsed;
    const latitude = Number(raw?.latitude ?? raw?.degreesLatitude ?? parsed.latitude);
    const longitude = Number(raw?.longitude ?? raw?.degreesLongitude ?? parsed.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    return {
      latitude,
      longitude,
      name: raw?.name || parsed.name || undefined,
      address: raw?.address || parsed.address || undefined,
      url: raw?.url || parsed.url || undefined,
    };
  };

  const getConversationPreview = (content: any): { text: string; kind: 'text' | 'image' | 'video' | 'audio' | 'document' | 'location' | 'empty' | 'buttons' } => {
    // Check for buttons/options first
    try {
      const parsed = typeof content === 'string' ? JSON.parse(content) : content;
      if (parsed?.buttons && Array.isArray(parsed.buttons) && parsed.buttons.length > 0) {
        return { text: 'Opciones', kind: 'buttons' };
      }
      if (parsed?.buttonMapping && Object.keys(parsed.buttonMapping).length > 0) {
        return { text: 'Opciones', kind: 'buttons' };
      }
    } catch (e) {
      // If parsing fails, continue with other checks
    }

    const media = getMessageMedia(content);
    const labels: Record<string, string> = { image: 'Foto', video: 'Video', audio: 'Audio', document: 'Documento', sticker: 'Sticker' };
    if (media) {
      const caption = parseMessage(content);
      return { text: caption || labels[media.type] || 'Archivo', kind: media.type };
    }

    const mediaKind = getMediaKind(content);
    if (mediaKind) {
      const caption = parseMessage(content);
      return { text: caption || labels[mediaKind] || 'Archivo', kind: mediaKind };
    }

    const location = getMessageLocation(content);
    if (location) {
      const text = parseMessage(content) || location.name || location.address || 'Ubicación';
      return { text, kind: 'location' };
    }

    const text = parseMessage(content);
    if (text) return { text, kind: 'text' };
    return { text: '', kind: 'empty' };
  };

  const parseButtons = (content: any): { id: string; text: string }[] => {
    if (!content) return [];
    try {
      const parsed = typeof content === 'string' ? JSON.parse(content) : content;
      let buttons: { id: string; text: string }[] = [];
      if (parsed?.buttons && Array.isArray(parsed.buttons) && parsed.buttons.length > 0) {
        buttons = parsed.buttons.map((b: any, i: number) => ({
          id: b.id || `btn_${i}`,
          text: b.text || b.title || `Opción ${i + 1}`,
        }));
      }
      // Mostrar la opción automática "↩ Volver" cuando el bot la incluye
      if (parsed?.buttonMapping?.btn_back && !buttons.some((b) => b.id === 'btn_back')) {
        buttons.push({ id: 'btn_back', text: '↩ Volver' });
      }
      return buttons;
    } catch {
      return [];
    }
  };

  const isNumericButtons = (content: any): boolean => {
    if (!content) return false;
    try {
      const parsed = typeof content === 'string' ? JSON.parse(content) : content;
      return !!parsed?.isNumericButtons;
    } catch {
      return false;
    }
  };

  // WhatsApp devuelve en list_reply/button_reply el título de la fila, que la
  // API trunca (24/20 chars). Aquí reconstruimos el mapa id → etiqueta completa
  // desde los botones guardados en los mensajes salientes del bot.
  const buttonLabelById = useMemo(() => {
    const map = new Map<string, string>();
    map.set('btn_back', '↩ Volver');
    for (const m of messages) {
      if (m.direction !== 'outbound') continue;
      try {
        const parsed = typeof m.content === 'string' ? JSON.parse(m.content) : m.content;
        if (Array.isArray(parsed?.buttons)) {
          for (const b of parsed.buttons) {
            const id = b?.id || b?.rowId;
            const text = b?.text || b?.title;
            if (id && text) map.set(String(id), String(text));
          }
        }
      } catch { }
    }
    return map;
  }, [messages]);

  const getInteractiveReply = (content: any): { id?: string; title?: string } | null => {
    if (!content) return null;
    try {
      const parsed = typeof content === 'string' ? JSON.parse(content) : content;
      return parsed?.interactive?.button_reply || parsed?.interactive?.list_reply || null;
    } catch {
      return null;
    }
  };

  const resolveInteractiveLabel = (content: any, fallbackBody: string): string => {
    const reply = getInteractiveReply(content);
    if (reply?.id && buttonLabelById.has(String(reply.id))) {
      return buttonLabelById.get(String(reply.id))!;
    }
    return fallbackBody;
  };

  const handleBotButtonClick = async (button: { id: string; text: string; number?: string }) => {
    if (!selectedConv || sending) return;
    setMessageText('');
    setSending(true);

    // Cuando el bot envió opciones numeradas como texto (>3), el cliente
    // responde con el número de la opción, no con el texto.
    const replyText = button.number ?? button.text;

    const optimistic = {
      _id: `tmp-${Date.now()}`,
      direction: 'outbound',
      content: replyText,
      createdAt: new Date().toISOString(),
      type: 'text',
      status: 'sending',
    };

    try {
      await sendChatMessage({ text: replyText }, optimistic, { errorMessage: 'No se pudo enviar la respuesta.' });
    } finally {
      setSending(false);
    }
  };

  const chatSearchResults = useMemo(() => {
    if (!chatSearchTerm) return [];
    return messages
      .map((m, i) => ({ m, i, body: parseMessage(m.content) }))
      .filter(({ body }) => body?.toLowerCase().includes(chatSearchTerm.toLowerCase()));
  }, [messages, chatSearchTerm]);

  const goToChatSearchResult = (dir: 'next' | 'prev') => {
    if (chatSearchResults.length === 0) return;
    const next = dir === 'next'
      ? (chatSearchIndex + 1) % chatSearchResults.length
      : (chatSearchIndex - 1 + chatSearchResults.length) % chatSearchResults.length;
    setChatSearchIndex(next);
    const idx = chatSearchResults[next]?.i;
    if (idx !== undefined && chatSearchRefs.current[idx]) {
      chatSearchRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  useEffect(() => {
    chatSearchRefs.current = chatSearchRefs.current.slice(0, messages.length);
  }, [messages]);

  const handleSendMessage = async () => {
    if (!messageText.trim() || !selectedConv || sending) return;
    const text = messageText.trim();
    setMessageText('');
    setSending(true);

    const optimistic = {
      _id: `tmp-${Date.now()}`,
      direction: 'outbound',
      content: text,
      createdAt: new Date().toISOString(),
      type: 'text',
      status: 'sending'
    };

    try {
      await sendChatMessage({ text }, optimistic);
    } finally {
      setSending(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      addNotification({ type: 'error', title: 'Ubicación no disponible', message: 'Tu navegador no permite obtener la ubicación.' });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocationLat(position.coords.latitude.toFixed(6));
        setLocationLng(position.coords.longitude.toFixed(6));
        setLocating(false);
      },
      (error) => {
        setLocating(false);
        addNotification({ type: 'error', title: 'No se pudo obtener la ubicación', message: error.message });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSendLocation = async () => {
    if (!selectedConv || sending) return;

    const latitude = Number(locationLat);
    const longitude = Number(locationLng);
    if (
      !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90
      || longitude < -180 || longitude > 180
    ) {
      addNotification({ type: 'error', title: 'Ubicación inválida', message: 'Ingresa una latitud (-90 a 90) y longitud (-180 a 180) válidas.' });
      return;
    }

    const locationPayload = {
      latitude,
      longitude,
      name: locationName.trim() || undefined,
      address: locationAddress.trim() || undefined,
    };

    setSending(true);
    setShowLocationModal(false);

    const optimistic = {
      _id: `tmp-${Date.now()}`,
      direction: 'outbound',
      content: JSON.stringify({ type: 'location', location: locationPayload }),
      createdAt: new Date().toISOString(),
      type: 'location',
      status: 'sending',
    };

    try {
      const sent = await sendChatMessage(
        { location: locationPayload },
        optimistic,
        { errorMessage: 'Error al enviar la ubicación. Verifica la conexión.' }
      );
      if (sent) {
        setLocationLat('');
        setLocationLng('');
        setLocationName('');
        setLocationAddress('');
      }
    } finally {
      setSending(false);
    }
  };

  const handleDeleteConversation = async (e: React.MouseEvent, conversationId: string, _contactId?: string) => {
    e.stopPropagation();
    try {
      // Solo se elimina la conversación; el contacto/cliente se conserva.
      await deleteConversation(conversationId);
      removeConversationCache(conversationId);
      if (selectedConv?._id === conversationId) setSelectedConv(null);
      addNotification({ type: 'success', title: 'Conversación eliminada', message: 'La conversación ha sido eliminada exitosamente.' });
    } catch (err) {
      console.error('Failed to delete', err);
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo eliminar. Inténtalo de nuevo.' });
    }
  };

  const handleConfirmDeleteConv = async () => {
    if (!confirmDeleteConv) return;
    try {
      // Solo se elimina la conversación; el contacto/cliente se conserva.
      await deleteConversation(confirmDeleteConv.id);
      removeConversationCache(confirmDeleteConv.id);
      if (selectedConv?._id === confirmDeleteConv.id) setSelectedConv(null);
      addNotification({ type: 'success', title: 'Conversación eliminada', message: 'La conversación ha sido eliminada exitosamente.' });
    } catch (err) {
      console.error('Failed to delete', err);
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo eliminar. Inténtalo de nuevo.' });
    } finally {
      setConfirmDeleteConv(null);
    }
  };

  // Estado del bot para este contacto: 'handoff' | 'capture' | 'active'
  const getBotStatus = (conv: any): 'handoff' | 'capture' | 'active' => {
    const state = conv?.contactId?.bot_state || conv?.contactId?.botState || conv?.botState;
    if (state === 'handoff') return 'handoff';
    if (typeof state === 'string' && state.startsWith('capture_')) return 'capture';
    return 'active';
  };

  const isBotPaused = (conv: any) => getBotStatus(conv) !== 'active';

  // Icono de estado del bot/persona con tooltip propio al pasar el mouse.
  const BotStatusIndicator = ({ conv, sizeClass = 'w-3.5 h-3.5' }: { conv: any; sizeClass?: string }) => {
    const status = getBotStatus(conv);
    let icon: React.ReactNode;
    let label: string;
    if (status === 'handoff') {
      icon = <User className={`${sizeClass} text-red-500`} />;
      label = 'Agente humano atendiendo';
    } else if (status === 'capture') {
      icon = <Bot className={`${sizeClass} text-red-500`} />;
      label = 'Bot en pausa';
    } else {
      icon = <Bot className={`${sizeClass} text-yellow-400`} />;
      label = 'Bot atendiendo';
    }
    return (
      <span className="relative group inline-flex items-center shrink-0">
        {icon}
        <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 whitespace-nowrap bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-[9px] font-bold px-2 py-1 rounded-md shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-150">
          {label}
        </span>
      </span>
    );
  };

  const handleReactivateBot = async () => {
    if (!selectedConv) return;
    setIsChatMenuOpen(false);
    setIsMenuOpen(false);
    try {
      await api.post(`/conversations/${selectedConv._id}/reactivate-bot`);
      if (selectedConv.contactId) {
        selectedConv.contactId.bot_state = null;
        selectedConv.contactId.botState = null;
        selectedConv.contactId.custom_attributes = { ...(selectedConv.contactId.custom_attributes || {}), flow_history: [] };
      }
      addNotification({ type: 'success', title: 'Bot reactivado', message: 'El bot volverá a responder a este contacto.' });
      // Actualizar de inmediato el listado y el header (el bot queda "atendiendo" → amarillo)
      updateConversationCache(selectedConv._id, (c: any) => ({
        ...c,
        botState: 'main_menu',
        contactId: { ...(c.contactId || {}), bot_state: null, botState: null },
      }));
      setSelectedConv({ ...selectedConv, botState: 'main_menu', bot_state: null, contactId: { ...(selectedConv.contactId || {}), bot_state: null, botState: null } });
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo reactivar el bot.' });
    }
  };


  const getAgentName = (agent: any) => {
    return agent?.full_name || agent?.name || agent?.email || 'Agente';
  };

  const handleAssignAgent = async (agentId: string) => {
    if (!selectedConv) return;
    setIsAssignOpen(false);
    setAssignLoading(true);
    try {
      await assignAgentToConversation(selectedConv._id, agentId);
      const selectedAgent = systemAgents.find(a => a.id === agentId);
      const assignedAgent = selectedAgent
        ? { id: agentId, name: getAgentName(selectedAgent) }
        : null;
      // Actualizar de inmediato el listado y el header
      updateConversationCache(selectedConv._id, (c: any) => ({ ...c, assignedTo: agentId, assignedAgent }));
      setSelectedConv((prev: any) => prev ? { ...prev, assignedTo: agentId, assignedAgent } : prev);
      addNotification({ type: 'success', title: 'Conversación asignada', message: `Asignada a ${getAgentName(selectedAgent)}.` });
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo asignar la conversación.' });
    } finally {
      setAssignLoading(false);
    }
  };

  const handleUnassignAgent = async () => {
    if (!selectedConv) return;
    setIsAssignOpen(false);
    setAssignLoading(true);
    try {
      await api.post('/assignment/unassign', { conversationId: selectedConv._id });
      updateConversationCache(selectedConv._id, (c: any) => ({ ...c, assignedTo: null, assignedAgent: null }));
      setSelectedConv((prev: any) => prev ? { ...prev, assignedTo: null, assignedAgent: null } : prev);
      addNotification({ type: 'success', title: 'Conversación sin asignar', message: 'Ningún agente asignado.' });
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo quitar la asignación.' });
    } finally {
      setAssignLoading(false);
    }
  };

  const formatTime = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const timeStr = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const diff = now.getTime() - date.getTime();
    const diffDays = Math.floor(diff / (1000 * 60 * 60 * 24));

    if (diffDays === 0 && date.getDate() === now.getDate()) {
      return timeStr;
    } else if (diffDays === 1 || (diffDays === 0 && date.getDate() !== now.getDate())) {
      return `Ayer ${timeStr}`;
    } else if (diffDays < 7) {
      const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
      return `${days[date.getDay()]} ${timeStr}`;
    } else {
      return `${date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' })} ${timeStr}`;
    }
  };

  const generateAvatar = (contact: any) => {
    const isGroup = contact?.isGroup;
    const name = contact?.name || 'U';
    const firstLetter = name.charAt(0).toUpperCase();
    const colors = isGroup ? 'bg-indigo-600' : 'bg-slate-500';
    return { content: firstLetter, bgColor: colors, isGroup };
  };

  const getChannelBadge = (channel: string) => {
    const channelMap: Record<string, { icon: any; color: string; label: string }> = {
      whatsapp: { icon: FaWhatsapp, color: 'bg-green-500', label: 'WhatsApp' },
      instagram: { icon: FaInstagram, color: 'bg-gradient-to-br from-pink-500 to-purple-600', label: 'Instagram' },
      tiktok: { icon: FaTiktok, color: 'bg-black', label: 'TikTok' },
      telegram: { icon: FaTelegram, color: 'bg-blue-500', label: 'Telegram' },
      messenger: { icon: FaFacebookMessenger, color: 'bg-blue-600', label: 'Messenger' }
    };
    return channelMap[channel] || { icon: null, color: 'bg-gray-500', label: channel };
  };

  const activeSelectedConversation = selectedConv
    ? allConversations.find((conversation) => conversation._id === selectedConv._id) || selectedConv
    : null;
  const selectedWindowStatus = getWhatsAppWindowStatus(activeSelectedConversation, windowClock);

  if (loading) return <PageLoader sectionName="Conversaciones" />;
  if (conversationsQuery.isError) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <ErrorState
          message="No se pudieron cargar las conversaciones."
          onRetry={() => conversationsQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 flex overflow-hidden antialiased">

      {/* --- SIDEBAR: Chat List --- */}
      <div className={`w-[340px] lg:w-[400px] xl:w-[440px] h-full flex flex-col bg-white dark:bg-dark-card border-r border-gray-100 dark:border-white/5 z-20 shadow-2xl relative transition-all duration-500 ${showMobileChat ? 'hidden md:flex' : 'flex'}`}>

        {/* Sidebar Header */}
        <div className="pt-6 px-5 md:px-6 pb-3">
          <div data-tour="conversations-header" className="flex items-center justify-between mb-5">
            <div>
              <h1 className="text-xl font-black text-gray-900 dark:text-white tracking-tight">Conversaciones</h1>
              <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mt-0.5">
                {pendingReplyCount === 0
                  ? 'Sin chats pendientes'
                  : `${pendingReplyCount} chat${pendingReplyCount !== 1 ? 's' : ''} pendiente${pendingReplyCount !== 1 ? 's' : ''} de respuesta`}
              </p>
            </div>
            <div data-tour="conversation-actions" className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Nueva conversación"
                onClick={openNewConversationModal}
                className="w-10 h-10 flex items-center justify-center rounded-xl text-gray-400 text-[9px] font-black uppercase hover:bg-accent-50 hover:text-accent-500 transition-all group relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
              >
                <Tooltip content="Nueva conversación">
                  <TbMessageCirclePlus className="w-5 h-5" />
                </Tooltip>
              </button>

              <div className="relative" ref={waMenuRef}>
                <button
                  type="button"
                  aria-label="Gestionar conexiones"
                  onClick={() => {
                    setIsWaConnectionMenuOpen(!isWaConnectionMenuOpen);
                    setIsFilterOpen(false);
                    setIsMenuOpen(false);
                  }}
                  className={`w-10 h-10 flex items-center justify-center rounded-xl transition-all relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${isWaConnectionMenuOpen
                    ? 'bg-accent-500 text-white shadow-md shadow-accent-500/30'
                    : 'text-gray-400 hover:bg-accent-50 hover:text-accent-500'
                    }`}
                >
                  <Tooltip content="Gestionar conexiones">
                    <TbPlugConnected className="w-5 h-5" />
                  </Tooltip>
                </button>

                {isWaConnectionMenuOpen && (
                  <div className="absolute top-full left-0 mt-2 w-80 bg-white dark:bg-dark-card rounded-2xl shadow-2xl border border-gray-100 dark:border-white/10 p-2 z-50 animate-in fade-in zoom-in-95 duration-200">
                    <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100 dark:border-white/5 mb-1.5">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-[#25D366]/15 text-[#25D366] flex items-center justify-center">
                          <FaWhatsapp className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-[11px] font-black text-gray-900 dark:text-white leading-tight">Conexión de WhatsApp</p>
                          <p className="text-[9px] text-gray-400 font-medium">Línea activa para responder</p>
                        </div>
                      </div>
                      <div className="flex items-center">
                        <button
                          type="button"
                          aria-label="Conexión automática"
                          title="Automático: usa la línea predeterminada"
                          onClick={() => {
                            setSelectedConnectionId('');
                            setIsWaConnectionMenuOpen(false);
                            addNotification({
                              type: 'info',
                              title: 'Conexión automática',
                              message: 'Se usará la línea predeterminada de WhatsApp.'
                            });
                          }}
                          className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors ${!selectedConnectionId
                            ? 'text-amber-500 bg-amber-500/10'
                            : 'text-gray-400 hover:text-accent-500 hover:bg-accent-500/10'
                            }`}
                        >
                          <Zap className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Gestionar conexión"
                          title="Gestionar"
                          onClick={() => {
                            setIsWaConnectionMenuOpen(false);
                            navigate('/whatsapp');
                          }}
                          className="w-7 h-7 -mr-2.5 flex items-center justify-center rounded-lg text-gray-400 hover:text-accent-500 hover:bg-accent-500/10 transition-colors"
                        >
                          <Settings className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto space-y-1 py-1 custom-scrollbar">
                      {whatsappConnections.length === 0 ? (
                        <div className="p-3 text-center">
                          <p className="text-xs text-gray-400 mb-2">No hay líneas de WhatsApp conectadas</p>
                          <button
                            type="button"
                            onClick={() => {
                              setIsWaConnectionMenuOpen(false);
                              navigate('/whatsapp');
                            }}
                            className="px-3 py-1.5 bg-[#25D366] text-white text-xs font-bold rounded-xl hover:bg-[#128C7E] transition-all shadow-sm"
                          >
                            Conectar WhatsApp
                          </button>
                        </div>
                      ) : (
                        whatsappConnections.map((conn) => {
                          const isSelected = selectedConnectionId === conn.id;
                          const isConn = conn.status === 'connected' || conn.status === 'active';
                          return (
                            <button
                              key={conn.id}
                              type="button"
                              onClick={() => {
                                setSelectedConnectionId(conn.id);
                                setIsWaConnectionMenuOpen(false);
                                addNotification({
                                  type: 'success',
                                  title: 'Línea de WhatsApp seleccionada',
                                  message: `Línea activa: ${conn.displayName || conn.phoneNumber || 'WhatsApp'}`
                                });
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all ${isSelected
                                ? 'bg-[#25D366]/10 text-[#25D366] border border-[#25D366]/30'
                                : 'hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-gray-300'
                                }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${isConn ? 'bg-emerald-500 shadow-sm shadow-emerald-500/50' : 'bg-red-400'
                                    }`}
                                />
                                <div className="truncate">
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-bold leading-tight truncate">
                                      {conn.displayName || 'Línea WhatsApp'}
                                    </p>
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/10 text-gray-500 dark:text-gray-400 uppercase font-bold shrink-0">
                                      {conn.type === 'cloud' ? 'Cloud' : 'QR'}
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-gray-400 truncate">
                                    {conn.phoneNumber ? conn.phoneNumber : (isConn ? '🟢 Conectado' : 'Desconectado')}
                                  </p>
                                </div>
                              </div>
                              {isSelected && <Check className="w-3.5 h-3.5 text-accent-500 shrink-0 ml-2" />}
                            </button>
                          );
                        })
                      )}
                    </div>

                    {selectedConnection && (
                      <div className="mt-1 pt-2 border-t border-gray-100 dark:border-white/5 px-3 flex items-center justify-between text-[10px] text-gray-400">
                        <span>Línea seleccionada:</span>
                        <span className="font-bold text-accent-500 truncate max-w-[150px]">
                          {selectedConnection.displayName || selectedConnection.phoneNumber}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {canManageFlows && (
                <div className="relative" ref={flowsMenuRef}>
                  <button
                    type="button"
                    aria-label="Gestionar automatizaciones"
                    onClick={() => { void toggleFlowsMenu(); }}
                    className={`w-10 h-10 flex items-center justify-center rounded-xl transition-all relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 ${isFlowsMenuOpen
                      ? 'bg-accent-500 text-white shadow-md shadow-accent-500/30'
                      : 'text-gray-400 hover:bg-accent-50 hover:text-accent-500'
                      }`}
                  >
                    <Tooltip content="Gestionar automatizaciones">
                      <Bot className="w-5 h-5" />
                    </Tooltip>
                  </button>

                  {isFlowsMenuOpen && (
                    <div className="absolute top-full left-0 mt-2 w-72 bg-white dark:bg-dark-card rounded-2xl shadow-2xl border border-gray-100 dark:border-white/10 p-2 z-50 animate-in fade-in zoom-in-95 duration-200">
                      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100 dark:border-white/5 mb-1.5">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-accent-500/15 text-accent-500 flex items-center justify-center">
                            <Bot className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-[11px] font-black text-gray-900 dark:text-white leading-tight">Automatizaciones</p>
                            <p className="text-[9px] text-gray-400 font-medium">Automatizaciones de la organización</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label="Gestionar automatizaciones"
                          title="Gestionar"
                          onClick={() => {
                            setIsFlowsMenuOpen(false);
                            navigate('/flow-manager');
                          }}
                          className="w-7 h-7 -mr-2.5 flex items-center justify-center rounded-lg text-gray-400 hover:text-accent-500 hover:bg-accent-500/10 transition-colors"
                        >
                          <Settings className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="max-h-60 overflow-y-auto space-y-1 py-1 custom-scrollbar">
                        {flowsLoading ? (
                          <div className="p-3 text-center">
                            <Loader size="sm" />
                          </div>
                        ) : flowsList.length === 0 ? (
                          <div className="p-3 text-center">
                            <p className="text-xs text-gray-400 mb-2">No hay automatizaciones creadas</p>
                            <button
                              type="button"
                              onClick={() => {
                                setIsFlowsMenuOpen(false);
                                navigate('/flow-manager');
                              }}
                              className="px-3 py-1.5 bg-accent-500 text-white text-xs font-bold rounded-xl hover:bg-accent-600 transition-all shadow-sm"
                            >
                              Crear automatización
                            </button>
                          </div>
                        ) : (
                          flowsList.map((flow) => {
                            const statusMeta: Record<string, { dot: string; label: string }> = {
                              active: { dot: 'bg-emerald-500', label: 'Activo' },
                              draft: { dot: 'bg-slate-400', label: 'Borrador' },
                              inactive: { dot: 'bg-slate-400', label: 'Inactivo' },
                            };
                            const meta = statusMeta[flow.status] || statusMeta.inactive;
                            const flowKey = flow.id || flow._id || '';
                            const isActive = flow.status === 'active';
                            const isToggling = togglingFlowId === flowKey;
                            return (
                              <div
                                key={flowKey}
                                className="w-full flex items-center gap-1 px-2 py-1.5 rounded-xl transition-all hover:bg-gray-50 dark:hover:bg-white/5"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsFlowsMenuOpen(false);
                                    navigate('/flow-manager');
                                  }}
                                  className="flex-1 flex items-center gap-2.5 min-w-0 px-1 py-0.5 text-left rounded-lg transition-colors hover:bg-gray-100/70 dark:hover:bg-white/5"
                                >
                                  {(() => { const FlowIcon = getFlowIcon(flow); return <FlowIcon className="w-4 h-4 shrink-0 text-slate-400" />; })()}
                                  <div className="truncate">
                                    <p className="text-xs font-bold leading-tight truncate"><EmojiText>{flow.name}</EmojiText></p>
                                    <p className="text-[10px] text-gray-400 truncate">
                                      {flow.isDefault ? 'Predeterminado · ' : ''}{meta.label}
                                    </p>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isActive}
                                  aria-label={isActive ? `Desactivar ${flow.name}` : `Activar ${flow.name}`}
                                  title={isActive ? 'Desactivar automatización' : 'Activar automatización'}
                                  disabled={isToggling}
                                  onClick={(e) => { void handleToggleFlowStatus(flow, e); }}
                                  className={`relative w-9 h-5 rounded-full transition-colors shrink-0 disabled:opacity-50 ${isActive ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                                >
                                  <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${isActive ? 'left-[18px]' : 'left-0.5'}`} />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

            </div>
          </div>

          {/* Search Bar */}
          <div className="relative group mb-2">
            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-accent-500 transition-colors">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              placeholder="Buscar por nombre, teléfono o mensaje..."
              className="w-full h-10 pl-10 pr-11 bg-gray-50/50 dark:bg-white/5 border border-gray-200 dark:border-white/10 focus:border-accent-500/50 focus:bg-white focus:ring-4 focus:ring-accent-500/10 rounded-xl outline-none text-[13px] text-gray-900 dark:text-white placeholder:text-gray-400 transition-all font-bold shadow-sm"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); }}
            />
            <button
              type="button"
              aria-label="Filtros"
              onClick={() => { setIsFilterOpen(!isFilterOpen); setIsMenuOpen(false); setIsFlowsMenuOpen(false); setIsWaConnectionMenuOpen(false); }}
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg transition-all ${isFilterOpen ? 'text-accent-500 bg-accent-500/10' : 'text-gray-400 hover:text-accent-500 hover:bg-accent-500/10'}`}
            >
              <Filter className="w-4 h-4" />
            </button>
            {isFilterOpen && (
              <div className="absolute top-full right-0 mt-2 w-48 bg-white dark:bg-dark-card rounded-2xl shadow-2xl border border-gray-100 dark:border-white/5 py-1 z-50 animate-in fade-in zoom-in-95 duration-200">
                <div className="px-3 py-1.5 border-b border-gray-100 dark:border-white/5 mb-1">
                  <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest">Estado</p>
                </div>
                {[
                  { id: 'all', label: 'Todos', icon: MessageCircle },
                  { id: 'unread', label: 'No leídos', icon: Star },
                  { id: 'groups', label: 'Grupos', icon: Users }
                ].map(f => (
                  <button
                    key={f.id}
                    onClick={() => { setFilterStatus(f.id); }}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest transition-all ${filterStatus === f.id ? 'text-accent-500 bg-accent-500/5' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5'}`}
                  >
                    <f.icon className="w-3 h-3" />
                    {f.label}
                  </button>
                ))}
                <div className="px-3 py-1.5 border-t border-gray-100 dark:border-white/5 mt-1 mb-1 flex items-center justify-between">
                  <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest">Canal</p>
                  {filterChannels.length > 0 && (
                    <button
                      onClick={() => { setFilterChannels([]); }}
                      className="text-[8px] font-black uppercase tracking-widest text-accent-500 hover:underline"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                <button
                  onClick={() => { setFilterChannels([]); }}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest transition-all ${filterChannels.length === 0 ? 'text-accent-500 bg-accent-500/5' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5'}`}
                >
                  <MessageCircle className="w-3 h-3" />
                  <span className="flex-1 text-left">Todos</span>
                </button>
                {[
                  { id: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp },
                  { id: 'instagram', label: 'Instagram', icon: FaInstagram },
                  { id: 'tiktok', label: 'TikTok', icon: FaTiktok },
                  { id: 'telegram', label: 'Telegram', icon: FaTelegram },
                  { id: 'messenger', label: 'Messenger', icon: FaFacebookMessenger }
                ].map(f => {
                  const active = filterChannels.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      onClick={() => {
                        setFilterChannels(prev => prev.includes(f.id) ? prev.filter(c => c !== f.id) : [...prev, f.id]);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest transition-all ${active ? 'text-accent-500 bg-accent-500/5' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5'}`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 transition-all ${active ? 'bg-accent-500 border-accent-500' : 'border-gray-300 dark:border-gray-600'}`}>
                        {active && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                      </span>
                      {f.icon ? <f.icon className="w-3 h-3" /> : <span className="w-3 h-3 flex items-center justify-center text-[9px] font-bold">T</span>}
                      <span className="flex-1 text-left">{f.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Chat Items List */}
        <div
          data-tour="conversation-list"
          className={`flex-1 overflow-y-auto px-2 md:px-3 pb-4 space-y-1 custom-scrollbar ${!isScrolling ? 'hide-scrollbar' : ''}`}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
              void loadMoreConversations();
            }
          }}
        >
          {conversations.map((conv) => {
            const isSelected = selectedConv?._id === conv._id;
            const contact = conv.contactId || {};
            const avatar = generateAvatar(contact);
            const channelBadge = getChannelBadge(normalizeChannel(conv.channel));
            const ChannelIcon = channelBadge.icon;
            const preview = getConversationPreview(conv.lastMessageContent);

            const windowStatus = getWhatsAppWindowStatus(conv, windowClock);
            const isWindowClosed = windowStatus.isWhatsApp && windowStatus.hasTimestamp && !windowStatus.isOpen;
            const windowLabel = windowStatus.isOpen && windowStatus.windowEndsAt
              ? `Ventana de 24 horas abierta · ${formatWindowRemaining(windowStatus.hoursRemaining!)} restantes · cierra ${formatWindowDateTime(windowStatus.windowEndsAt)}`
              : windowStatus.windowEndsAt
                ? `Ventana de 24 horas cerrada el ${formatWindowDateTime(windowStatus.windowEndsAt)}`
                : 'Ventana de 24 horas cerrada';

            return (
              <div
                key={conv._id}
                onClick={() => {
                  if (selectedConv?._id !== conv._id) {
                    setMessageText('');
                    setShowMobileChat(true);
                    navigate(`/conversations/${conv._id}`);
                  }
                }}
                className={`flex items-start gap-2.5 md:gap-3 p-2 md:p-2.5 cursor-pointer transition-all duration-300 relative group rounded-2xl border ${isSelected
                  ? isWindowClosed
                    ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/30 shadow-md scale-[1.01] z-10'
                    : 'bg-white dark:bg-dark-card border-accent-500/10 shadow-md scale-[1.01] z-10'
                  : isWindowClosed
                    ? 'bg-rose-50/70 dark:bg-rose-500/5 border-rose-200/70 dark:border-rose-500/20 shadow-sm md:shadow-none hover:border-rose-300 dark:hover:border-rose-500/30'
                    : 'bg-white dark:bg-dark-card border-gray-50 dark:border-white/5 md:bg-transparent md:border-transparent shadow-sm md:shadow-none hover:shadow-sm md:hover:shadow-none hover:border-gray-100 dark:hover:border-white/10 md:hover:bg-gray-50 dark:hover:bg-white/5'
                  }`}
              >
                {/* Active Indicator */}
                {isSelected && (
                  <div className="absolute -left-0.5 top-1/2 -translate-y-1/2 w-1 h-8 bg-accent-500 rounded-r-full shadow-[0_0_8px_rgba(249,115,22,0.4)]" />
                )}

                {/* Avatar */}
                <div className="relative flex-shrink-0 mt-0.5">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-base shadow-sm ${avatar.bgColor}`}>
                    {avatar.isGroup ? <Users className="w-4 h-4" /> : avatar.content}
                  </div>
                  <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-dark-card rounded-full" />
                </div>

                {/* Info Container */}
                <div className="flex-1 min-w-0 pt-0.5">
                  <div className="flex justify-between items-center mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-gray-900 dark:text-gray-100 truncate text-[13px] tracking-tight">
                        <EmojiText>{contact.name || (() => {
                          const realPhone = getRealPhoneNumber(contact);
                          const { prefix, number } = formatPhoneNumber(realPhone);
                          return prefix && number ? `${prefix} ${number}` : number || realPhone || 'Sin número guardado';
                        })()}</EmojiText>
                      </span>
                      <Tooltip content={channelBadge.label}>
                        <div className={`w-4 h-4 rounded flex items-center justify-center text-white shrink-0 ${channelBadge.color}`}>
                          {ChannelIcon ? <ChannelIcon className="w-2.5 h-2.5" /> : <span className="text-[8px] font-bold">T</span>}
                        </div>
                      </Tooltip>
                      {conv.isPotential && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider shrink-0 bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400">
                          <Star className="w-2.5 h-2.5 fill-current" /> Potencial
                        </span>
                      )}
                      <SlaBadge sla={slaStatesByConv.get(conv._id)} />
                      {conv.tags?.map((tag: string, i: number) => (
                        <span key={i} className={`px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider shrink-0 ${getTagColor(tag)}`}>
                          <EmojiText>{tag}</EmojiText>
                        </span>
                      ))}
                      {contact.tags?.map((tag: string, i: number) => (
                        <span key={`c-${i}`} className={`px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider shrink-0 ${getTagColor(tag)}`}>
                          <EmojiText>{tag}</EmojiText>
                        </span>
                      ))}
                    </div>
                    <span className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase flex items-center gap-1">
                      {mutedConversations.has(conv._id) && (
                        <BellOff className="w-3 h-3 text-gray-400 dark:text-gray-500" />
                      )}
                      {formatTime(conv.lastMessageAt)}
                      {windowStatus.isWhatsApp && windowStatus.hasTimestamp && (
                        <Tooltip content={windowLabel}>
                          <span
                            aria-label={windowLabel}
                            className={`inline-flex h-4 w-4 items-center justify-center rounded-full ${
                              windowStatus.isOpen
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {windowStatus.isOpen
                              ? <CheckCircle2 className="h-2.5 w-2.5" />
                              : <XCircle className="h-2.5 w-2.5" />}
                          </span>
                        </Tooltip>
                      )}
                    </span>
                  </div>

                  <div className="flex justify-between items-center">
                    <p className={`text-[12px] truncate w-full pr-4 flex items-center gap-1 ${isSelected ? 'text-gray-600 dark:text-gray-400' : 'text-gray-400 dark:text-gray-500'}`}>
                      {preview.kind === 'image' && <Camera className="w-3 h-3 shrink-0" />}
                      {preview.kind === 'video' && <Video className="w-3 h-3 shrink-0" />}
                      {preview.kind === 'audio' && <Mic className="w-3 h-3 shrink-0" />}
                      {preview.kind === 'document' && <FileText className="w-3 h-3 shrink-0" />}
                      {preview.kind === 'location' && <MapPin className="w-3 h-3 shrink-0" />}
                      {preview.kind === 'buttons' && <ListFilter className="w-3 h-3 shrink-0" />}
                      <span className="min-w-0 truncate leading-5"><EmojiText compact>{preview.text || 'Sin mensajes'}</EmojiText></span>
                    </p>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {conv.unreadCount > 0 && (
                        <Tooltip content={`${conv.unreadCount} mensaje${conv.unreadCount > 1 ? 's' : ''} sin leer`}>
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[9px] font-black leading-none text-white shadow-sm">
                            {conv.unreadCount > 9 ? '9+' : conv.unreadCount}
                          </span>
                        </Tooltip>
                      )}

                      {canAssignConversations && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteConv({ id: conv._id, contactId: conv.contactId?._id });
                        }}
                        className="md:opacity-0 md:group-hover:opacity-100 p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-all"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {loadingMoreConversations && (
            <div className="flex items-center justify-center gap-2 py-3 text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500">
              <Loader size="xs" /> Cargando chats...
            </div>
          )}
          {!loadingMoreConversations && !hasMoreConversations && conversations.length > 0 && (
            <p className="text-center py-3 text-[10px] font-bold uppercase tracking-widest text-gray-300 dark:text-gray-600">
              No hay más chats
            </p>
          )}
        </div>

      </div>

      {/* --- MAIN PANE --- */}
      <div className={`flex-1 flex flex-col min-h-0 overflow-hidden h-full relative ${showMobileChat ? 'flex' : 'hidden md:flex'} ${selectedConv ? '' : 'bg-white dark:bg-dark-bg'}`} style={selectedConv ? { backgroundColor: chatThemeMode.bg } : undefined}>
        {/* Chat Background Pattern (solo dentro de una conversación) */}
        {selectedConv && chatThemeMode.image && (
          <div
            className="absolute inset-0 z-0 pointer-events-none"
            style={{
              backgroundImage: chatThemeMode.image,
              backgroundSize: 'auto',
              opacity: chatThemeMode.opacity,
              mixBlendMode: chatThemeMode.blend,
            }}
          />
        )}

        {selectedConv ? (
          <>
            {/* Conversation Header */}
            <div className="shrink-0">
              {/* Mobile header (WhatsApp style) */}
              <div className="md:hidden flex items-center gap-3 px-3 py-2.5 bg-white dark:bg-dark-card border-b border-gray-100 dark:border-white/5">
                <button
                  onClick={() => { setSelectedConv(null); setShowMobileChat(false); navigate('/conversations'); }}
                  className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 text-gray-600 dark:text-gray-300 transition-all"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm shadow-sm ${generateAvatar(selectedConv.contactId).bgColor}`}>
                  {selectedConv.contactId?.isGroup ? <Users className="w-4 h-4" /> : generateAvatar(selectedConv.contactId).content}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold text-gray-900 dark:text-white truncate">
                      <EmojiText>{selectedConv.contactId?.name || (() => {
                        const realPhone = getRealPhoneNumber(selectedConv.contactId);
                        const { prefix, number } = formatPhoneNumber(realPhone);
                        return prefix && number ? `${prefix} ${number}` : number || realPhone || 'Sin número guardado';
                      })()}</EmojiText>
                    </h3>
                    {selectedConv.isPotential && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />}
                  </div>
                  {(selectedConv.tags || []).length > 0 && (
                    <div className="flex items-center gap-1 mt-0.5 overflow-hidden">
                      {(selectedConv.tags || []).slice(0, 2).map((tag: string, i: number) => (
                        <span key={i} className={`px-1 py-0.5 rounded text-[7px] font-black uppercase tracking-wider shrink-0 ${getTagColor(tag)}`}><EmojiText>{tag}</EmojiText></span>
                      ))}
                      {(selectedConv.tags || []).length > 2 && <span className="text-[9px] text-gray-400">+{(selectedConv.tags || []).length - 2}</span>}
                    </div>
                  )}
                </div>
                <div className="relative flex items-center">
                  <BotStatusIndicator conv={selectedConv} sizeClass="w-4 h-4 mr-1" />
                  <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="p-2 text-gray-400 hover:text-accent-500 rounded-xl transition-all">
                    <MoreVertical className="w-5 h-5" />
                  </button>
                  {isChatSearchOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => { setIsChatSearchOpen(false); setChatSearchTerm(''); }} />
                      <div className="absolute right-0 top-full mt-1.5 w-56 bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                        <div className="p-1.5">
                          <div className="relative">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                            <input
                              type="text"
                              value={chatSearchTerm}
                              onChange={(e) => { setChatSearchTerm(e.target.value); setChatSearchIndex(0); }}
                              onKeyDown={(e) => { if (e.key === 'Enter') goToChatSearchResult('next'); }}
                              placeholder="Buscar..."
                              className="w-full h-8 pl-8 pr-2 bg-gray-100 dark:bg-white/10 border border-transparent focus:border-accent-500/30 rounded-lg outline-none text-xs font-semibold text-gray-900 dark:text-white placeholder:text-gray-400 transition-all"
                            />
                          </div>
                          <div className="flex items-center justify-between mt-1.5 px-0.5">
                            <span className="text-[10px] font-bold text-gray-400 tabular-nums whitespace-nowrap">
                              {chatSearchTerm ? `${chatSearchIndex + 1}/${chatSearchResults.length}` : 'Escribe para buscar'}
                            </span>
                            <div className="flex items-center gap-0.5">
                              <button onClick={() => goToChatSearchResult('prev')} disabled={!chatSearchTerm || chatSearchResults.length === 0}
                                className="p-1 text-gray-400 hover:text-accent-500 disabled:opacity-30 transition-all">
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => goToChatSearchResult('next')} disabled={!chatSearchTerm || chatSearchResults.length === 0}
                                className="p-1 text-gray-400 hover:text-accent-500 disabled:opacity-30 transition-all">
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => { setIsChatSearchOpen(false); setChatSearchTerm(''); }}
                                className="p-1 text-gray-400 hover:text-red-500 transition-all">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                  {isMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} />
                      <div className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        <button onClick={handleSearchInChat} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <Search className="w-4 h-4 text-gray-400" /> Buscar
                        </button>
                        <button onClick={() => handleMuteConversation(selectedConv._id)} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <Bell className={`w-4 h-4 ${mutedConversations.has(selectedConv._id) ? 'text-accent-500' : 'text-gray-400'}`} /> {mutedConversations.has(selectedConv._id) ? 'Silenciado' : 'Silenciar'}
                        </button>
                        <button onClick={() => { handleTogglePotential(); setIsMenuOpen(false); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <Star className={`w-4 h-4 ${selectedConv.isPotential ? 'text-amber-500 fill-amber-500' : 'text-gray-400'}`} /> {selectedConv.isPotential ? 'Quitar potencial' : 'Marcar como potencial'}
                        </button>
                        <button onClick={() => { setIsMenuOpen(false); setShowProfileModal(true); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <User className="w-4 h-4 text-violet-500" /> Perfil 360°
                        </button>
                        <button onClick={() => { setIsMenuOpen(false); setShowNotesModal(true); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <StickyNote className="w-4 h-4 text-amber-500" /> Notas internas
                        </button>
                        <button onClick={() => { setIsTagEditorOpen(true); setIsMenuOpen(false); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <Tag className="w-4 h-4 text-gray-400" /> Etiquetas
                        </button>
                        {isBotPaused(selectedConv) && (
                          <button onClick={handleReactivateBot} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors">
                            <Bot className="w-4 h-4 text-emerald-500" /> Reactivar bot
                          </button>
                        )}
                        <button onClick={() => handleBlockContact(selectedConv.contactId?._id)} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <Shield className={`w-4 h-4 ${blockedContacts.has(selectedConv.contactId?._id || '') ? 'text-red-500' : 'text-gray-400'}`} /> {blockedContacts.has(selectedConv.contactId?._id || '') ? 'Bloqueado' : 'Bloquear'}
                        </button>
                        <button onClick={() => { setIsMenuOpen(false); setIsChatThemeOpen(true); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                          <Palette className="w-4 h-4 text-gray-400" /> Fondo del chat
                        </button>
                        {canAssignConversations && (
                        <div className="border-t border-gray-100 dark:border-white/5" />
                        )}
                        {canAssignConversations && (
                        <button onClick={() => { setIsMenuOpen(false); setConfirmDeleteConv({ id: selectedConv._id, contactId: selectedConv.contactId?._id }); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors">
                          <Trash2 className="w-4 h-4" /> Eliminar
                        </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
              {isTagEditorOpen && (
                <div className="md:hidden px-3 py-2 bg-white dark:bg-dark-card border-b border-gray-100 dark:border-white/5 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {(selectedConv.tags || []).map((tag: string, i: number) => (
                      <span key={i} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider ${getTagColor(tag)}`}>
                        <EmojiText>{tag}</EmojiText>
                        <button onClick={() => handleRemoveTag(tag)} className="hover:opacity-70"><X className="w-2.5 h-2.5" /></button>
                      </span>
                    ))}
                    {(!selectedConv.tags || selectedConv.tags.length === 0) && <span className="text-[10px] text-gray-400">Sin etiquetas</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddTag(); } }}
                      placeholder="Nueva etiqueta..."
                      className="h-8 px-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-xs outline-none focus:border-accent-500/40 flex-1"
                      maxLength={32}
                    />
                    <button onClick={handleAddTag} disabled={savingConversationMeta || !tagInput.trim()} className="h-8 px-3 rounded-lg bg-accent-500 text-white text-[10px] font-bold disabled:opacity-50">Agregar</button>
                    <button onClick={handleTogglePotential} disabled={savingConversationMeta} className={`h-8 px-2 rounded-lg text-[10px] font-bold border ${selectedConv.isPotential ? 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-400 dark:border-amber-500/30' : 'bg-white text-gray-600 border-gray-200 dark:bg-white/5 dark:text-gray-300 dark:border-white/10'}`}>
                      <Star className={`w-3.5 h-3.5 ${selectedConv.isPotential ? 'fill-current' : ''}`} />
                    </button>
                    <button onClick={() => setIsTagEditorOpen(false)} className="h-8 px-2 rounded-lg text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
                  </div>
                </div>
              )}

              {/* Desktop header (card style) */}
              <div className="hidden md:block px-4 md:px-6 py-2 relative z-20">
                <div className="bg-white/90 dark:bg-[#202020]/90 backdrop-blur-xl px-4 py-2.5 rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm flex items-center justify-between transition-all">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-base shadow-sm ${generateAvatar(selectedConv.contactId).bgColor}`}>
                      {selectedConv.contactId?.isGroup ? <Users className="w-5 h-5" /> : generateAvatar(selectedConv.contactId).content}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-0.5">
                        <h3 className="text-base font-black text-gray-900 dark:text-white tracking-tight leading-none">
                          <EmojiText>{selectedConv.contactId?.name || (() => {
                            const realPhone = getRealPhoneNumber(selectedConv.contactId);
                            const { prefix, number } = formatPhoneNumber(realPhone);
                            return prefix && number ? `${prefix} ${number}` : number || realPhone || 'Sin número guardado';
                          })()}</EmojiText>
                        </h3>
                        {selectedConv.isPotential && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400 text-[9px] font-black uppercase tracking-wider">
                            <Star className="w-3 h-3 fill-current" /> Potencial
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap mt-1">
                        <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide leading-none">{(() => {
                          const realPhone = getRealPhoneNumber(selectedConv.contactId);
                          const { prefix, number } = formatPhoneNumber(realPhone);
                          return prefix && number ? `${prefix} ${number}` : number || realPhone || 'Sin número guardado';
                        })()}</span>
                        {(selectedConv.tags || []).map((tag: string, i: number) => (
                          <span key={i} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider ${getTagColor(tag)}`}>
                            <EmojiText>{tag}</EmojiText>
                            <button onClick={() => handleRemoveTag(tag)} className="hover:opacity-70" title="Quitar etiqueta">
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                        <button
                          onClick={() => setIsTagEditorOpen(v => !v)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-bold text-gray-400 hover:text-accent-500 hover:bg-accent-500/10 transition-colors"
                          title="Gestionar etiquetas"
                        >
                          <Tag className="w-3 h-3" /> Etiqueta
                        </button>
                      </div>
                      {isTagEditorOpen && (
                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                          <input
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddTag(); } if (e.key === 'Escape') setIsTagEditorOpen(false); }}
                            placeholder="Nueva etiqueta..."
                            className="h-7 px-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-xs outline-none focus:border-accent-500/40 w-36"
                            maxLength={32}
                          />
                          <button onClick={handleAddTag} disabled={savingConversationMeta || !tagInput.trim()} className="h-7 px-2 rounded-lg bg-accent-500 text-white text-[10px] font-bold disabled:opacity-50">Agregar</button>
                          <button
                            onClick={handleTogglePotential}
                            disabled={savingConversationMeta}
                            className={`h-7 px-2 rounded-lg text-[10px] font-bold border transition-colors ${selectedConv.isPotential ? 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-400 dark:border-amber-500/30' : 'bg-white text-gray-600 border-gray-200 dark:bg-white/5 dark:text-gray-300 dark:border-white/10'}`}
                          >
                            <span className="inline-flex items-center gap-1"><Star className={`w-3 h-3 ${selectedConv.isPotential ? 'fill-current' : ''}`} /> {selectedConv.isPotential ? 'Potencial' : 'Marcar potencial'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 relative">
                    <div className="flex items-center gap-1.5">
                      <BotStatusIndicator conv={selectedConv} sizeClass="w-4 h-4" />
                      <span className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Atendido:</span>
                      {canAssignConversations && (
                      <div className="relative">
                        <button
                          onClick={() => setIsAssignOpen(!isAssignOpen)}
                          className="flex items-center gap-1.5 text-[10px] font-bold text-gray-900 dark:text-white dark:bg-white/5 px-2.5 py-1 rounded-lg border border-gray-100 dark:border-white/10 hover:border-accent-500/50 hover:bg-white dark:hover:bg-white/10 transition-all shadow-sm"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          {selectedConv.assignedAgent?.name || (selectedConv.assignedTo ? getAgentName(systemAgents.find(a => a.id === selectedConv.assignedTo)) : 'Sin asignar')}
                          <ChevronDown className="w-3.5 h-3.5 opacity-50" />
                        </button>
                        {isAssignOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setIsAssignOpen(false)}></div>
                            <div className="absolute right-0 top-full mt-2 w-48 bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                              <div className="px-3 py-2 border-b border-gray-100 dark:border-white/5 dark:bg-white/5">
                                <span className="text-[9px] font-black uppercase text-gray-400 tracking-widest">Asignar a:</span>
                              </div>
                              <div className="py-1 max-h-64 overflow-y-auto custom-scrollbar">
                                {assignLoading && <div className="px-4 py-2 text-xs text-gray-400">Cargando...</div>}
                                {!assignLoading && systemAgents.length === 0 && (
                                  <div className="px-4 py-2 text-xs text-gray-400">No hay agentes disponibles</div>
                                )}
                                {systemAgents.map(agent => (
                                  <button
                                    key={agent.id}
                                    onClick={() => handleAssignAgent(agent.id)}
                                    className={`w-full text-left px-4 py-2.5 text-xs hover:bg-gray-50 dark:hover:bg-white/5 transition-colors font-bold ${(selectedConv.assignedTo === agent.id || selectedConv.assignedAgent?.id === agent.id)
                                      ? 'text-accent-500 bg-accent-500/5'
                                      : 'text-gray-700 dark:text-gray-300'
                                      }`}
                                  >
                                    {getAgentName(agent)}
                                  </button>
                                ))}
                              </div>
                              {selectedConv.assignedTo && (
                                <>
                                  <div className="border-t border-gray-100 dark:border-white/5" />
                                  <button
                                    onClick={handleUnassignAgent}
                                    className="w-full text-left px-4 py-2.5 text-xs font-bold text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                                  >
                                    Quitar asignación
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                      )}
                    </div>

                    <div className="w-px h-6 bg-gray-200 dark:bg-white/10 mx-1"></div>

                    <div className="flex items-center gap-0">
                      <div className="relative">
                        <button onClick={handleSearchInChat} className={`p-1.5 rounded-lg transition-all hover:bg-accent-500/5 ${isChatSearchOpen ? 'text-accent-500 bg-accent-500/5' : 'text-gray-400 hover:text-accent-500'}`}>
                          <Search className="w-4 h-4" />
                        </button>
                        {isChatSearchOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => { setIsChatSearchOpen(false); setChatSearchTerm(''); }} />
                            <div className="absolute right-0 top-full mt-1.5 w-56 bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                              <div className="p-1.5">
                                <div className="relative">
                                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                                  <input
                                    type="text"
                                    value={chatSearchTerm}
                                    onChange={(e) => { setChatSearchTerm(e.target.value); setChatSearchIndex(0); }}
                                    onKeyDown={(e) => { if (e.key === 'Enter') goToChatSearchResult('next'); }}
                                    placeholder="Buscar..."
                                    className="w-full h-8 pl-8 pr-2 bg-gray-100 dark:bg-white/10 border border-transparent focus:border-accent-500/30 rounded-lg outline-none text-xs font-semibold text-gray-900 dark:text-white placeholder:text-gray-400 transition-all"
                                  />
                                </div>
                                <div className="flex items-center justify-between mt-1.5 px-0.5">
                                  <span className="text-[10px] font-bold text-gray-400 tabular-nums whitespace-nowrap">
                                    {chatSearchTerm ? `${chatSearchIndex + 1}/${chatSearchResults.length}` : 'Escribe para buscar'}
                                  </span>
                                  <div className="flex items-center gap-0.5">
                                    <button onClick={() => goToChatSearchResult('prev')} disabled={!chatSearchTerm || chatSearchResults.length === 0}
                                      className="p-1 text-gray-400 hover:text-accent-500 disabled:opacity-30 transition-all">
                                      <ChevronLeft className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => goToChatSearchResult('next')} disabled={!chatSearchTerm || chatSearchResults.length === 0}
                                      className="p-1 text-gray-400 hover:text-accent-500 disabled:opacity-30 transition-all">
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => { setIsChatSearchOpen(false); setChatSearchTerm(''); }}
                                      className="p-1 text-gray-400 hover:text-red-500 transition-all">
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                      <div className="relative">
                        <button onClick={() => setIsChatMenuOpen(!isChatMenuOpen)} className="p-1.5 text-gray-400 hover:text-accent-500 hover:bg-accent-500/5 rounded-lg transition-all">
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {isChatMenuOpen && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setIsChatMenuOpen(false)} />
                            <div className="absolute right-0 top-full mt-1 w-60 bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                              {/* Conversación */}
                              <button onClick={handleSearchInChat} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                                <Search className="w-4 h-4 shrink-0 text-gray-400" /> Buscar en el chat
                              </button>
                              <button onClick={() => handleMuteConversation(selectedConv._id)} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                                <Bell className={`w-4 h-4 shrink-0 ${mutedConversations.has(selectedConv._id) ? 'text-accent-500' : 'text-gray-400'}`} /> {mutedConversations.has(selectedConv._id) ? 'Conversación silenciada' : 'Silenciar conversación'}
                              </button>
                              <button onClick={() => { handleTogglePotential(); setIsChatMenuOpen(false); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                                <Star className={`w-4 h-4 shrink-0 ${selectedConv.isPotential ? 'text-amber-500 fill-amber-500' : 'text-gray-400'}`} /> {selectedConv.isPotential ? 'Quitar marca de potencial' : 'Marcar como potencial'}
                              </button>
                              <button onClick={() => { setIsTagEditorOpen(true); setIsChatMenuOpen(false); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                                <Tag className="w-4 h-4 shrink-0 text-gray-400" /> Gestionar etiquetas
                              </button>
                              <button onClick={() => { setIsChatMenuOpen(false); setShowProfileModal(true); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                                <User className="w-4 h-4 shrink-0 text-gray-400" /> Perfil 360°
                              </button>

                              {/* Asistente IA */}
                              {aiAvailable && (
                                <>
                                  <div className="border-t border-gray-100 dark:border-white/5" />
                                  <div className="px-4 py-1.5 text-[9px] font-black uppercase tracking-widest text-violet-500 dark:text-violet-400 bg-violet-50/60 dark:bg-violet-500/5 flex items-center gap-1.5">
                                    <BrainCircuit className="w-3 h-3" /> Asistente IA
                                  </div>
                                  <button onClick={handleAiSuggest} disabled={!!aiAction} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-500/10 transition-colors disabled:opacity-50 whitespace-nowrap">
                                    <BrainCircuit className="w-4 h-4 shrink-0" /> {aiAction === 'suggest' ? 'Generando…' : 'Sugerir respuesta'}
                                  </button>
                                  <button onClick={handleAiSummary} disabled={!!aiAction} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-violet-600 dark:text-violet-400 hover:bg-violet-50 dark:hover:bg-violet-500/10 transition-colors disabled:opacity-50 whitespace-nowrap">
                                    <ClipboardList className="w-4 h-4 shrink-0" /> {aiAction === 'summary' ? 'Resumiendo…' : 'Resumir conversación'}
                                  </button>
                                  <button onClick={handleToggleAutoReply} disabled={!!aiAction || autoReplyQuery.isLoading} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors disabled:opacity-50 whitespace-nowrap">
                                    <BrainCircuit className={`w-4 h-4 shrink-0 ${autoReplyEnabled ? 'text-emerald-500' : 'text-gray-400'}`} /> {autoReplyEnabled ? 'Auto-respuesta IA: activa' : 'Auto-respuesta IA: inactiva'}
                                  </button>
                                </>
                              )}

                              {/* Encuesta y bot */}
                              {(selectedConv as any).status === 'closed' && (
                                <button onClick={handleSendSurvey} disabled={!!aiAction} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors disabled:opacity-50 whitespace-nowrap">
                                  <Star className="w-4 h-4 shrink-0" /> {aiAction === 'survey' ? 'Enviando…' : 'Enviar encuesta CSAT'}
                                </button>
                              )}
                              {isBotPaused(selectedConv) && (
                                <button onClick={handleReactivateBot} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 transition-colors whitespace-nowrap">
                                  <Bot className="w-4 h-4 shrink-0 text-emerald-500" /> Reactivar automatización
                                </button>
                              )}
                              <button onClick={() => { setIsChatMenuOpen(false); setIsChatThemeOpen(true); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                                <Palette className="w-4 h-4 shrink-0 text-gray-400" /> Fondo del chat
                              </button>
                              <button onClick={() => handleBlockContact(selectedConv.contactId?._id)} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                                <Shield className={`w-4 h-4 shrink-0 ${blockedContacts.has(selectedConv.contactId?._id || '') ? 'text-red-500' : 'text-gray-400'}`} /> {blockedContacts.has(selectedConv.contactId?._id || '') ? 'Contacto bloqueado' : 'Bloquear contacto'}
                              </button>

                              {/* Zona de peligro */}
                              {canAssignConversations && (
                                <>
                                  <div className="border-t border-gray-100 dark:border-white/5" />
                                  <button onClick={(e) => { setIsChatMenuOpen(false); handleDeleteConversation(e as any, selectedConv._id, selectedConv.contactId?._id); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors whitespace-nowrap">
                                    <Trash2 className="w-4 h-4 shrink-0" /> Eliminar conversación
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Chat Body */}
            <div
              ref={messagesContainerRef}
              className={`flex-1 overflow-y-auto px-4 md:px-8 pt-4 pb-4 space-y-4 custom-scrollbar relative z-10 ${!isScrolling ? 'hide-scrollbar' : ''}`}
            >
              {messages.map((m, msgIdx) => {
                const isMe = m.direction === 'outbound';
                const body = resolveInteractiveLabel(m.content, parseMessage(m.content));
                const media = getMessageMedia(m.content);
                const mediaKind = getMediaKind(m.content) || (['image', 'video', 'audio', 'document', 'sticker'].includes(m.type) ? m.type : null);
                const isCurrentSearch = chatSearchResults[chatSearchIndex]?.i === msgIdx;
                const searchKey = chatSearchTerm || '';

                const isImageOnly = media && media.type === 'image' && !body;
                const isStickerOnly = media && media.type === 'sticker' && !body;
                const location = getMessageLocation(m.content);
                const isLocationOnly = !!location && !body;
                const mapUrl = location
                  ? (location.url || `https://www.google.com/maps?q=${location.latitude},${location.longitude}`)
                  : '';

                return (
                  <div key={`${m._id}-${searchKey}`} ref={el => { chatSearchRefs.current[msgIdx] = el; }}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} transition-all duration-300 ${isCurrentSearch ? 'ring-2 ring-amber-400 dark:ring-amber-500 rounded-2xl scale-[1.02]' : ''}`}>
                    <div className={`flex items-end gap-1.5 max-w-[88%] sm:max-w-[75%] md:max-w-[65%] lg:max-w-[55%] ${isMe ? 'animate-[slideInRight_0.3s_ease-out]' : 'animate-[slideInLeft_0.3s_ease-out]'}`}>
                      {!isMe && (
                        <div className="w-7 h-7 rounded-full bg-white dark:bg-white/10 flex items-center justify-center flex-shrink-0 mb-0.5 overflow-hidden shadow-sm border border-gray-100 dark:border-white/5">
                          {selectedConv.contactId?.isGroup ? <Users className="w-3.5 h-3.5 text-gray-400" /> : <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{generateAvatar(selectedConv.contactId).content}</span>}
                        </div>
                      )}
                      <div className={`relative transition-all duration-200 ${isStickerOnly
                        ? 'bg-transparent'
                        : `rounded-[1.25rem] shadow-sm overflow-hidden ${isMe
                          ? 'bg-white dark:bg-[#202020] text-gray-900 dark:text-gray-100 rounded-br-[4px] border border-gray-100/50 dark:border-white/5'
                          : 'bg-gradient-to-br from-accent-500 to-accent-600 text-white rounded-bl-[4px] shadow-accent-500/10 border border-accent-400/20'
                        } ${isImageOnly ? 'p-1' : isLocationOnly ? 'p-2' : media && (media.type === 'image' || media.type === 'video') ? 'p-1.5 pb-2.5' : 'px-4 py-2.5'}`
                        }`}>
                        {location ? (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`block rounded-xl overflow-hidden transition-all ${isMe
                              ? 'bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-900 dark:text-gray-100'
                              : 'bg-white/15 hover:bg-white/25 text-white'
                              }`}
                          >
                            <div className="flex items-center gap-3 p-2.5 min-w-[220px] sm:min-w-[250px]">
                              <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${isMe ? 'bg-emerald-500/15 text-emerald-600' : 'bg-white/20 text-white'}`}>
                                <MapPin className="w-5 h-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold truncate">{location.name || 'Ubicación compartida'}</p>
                                {location.address && (
                                  <p className="text-[10px] opacity-75 truncate">{location.address}</p>
                                )}
                                <p className={`text-[10px] font-bold mt-0.5 ${isMe ? 'text-emerald-600 dark:text-emerald-400' : 'text-white'}`}>
                                  Ver en el mapa · {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
                                </p>
                              </div>
                            </div>
                          </a>
                        ) : media ? (
                          <div className={isStickerOnly ? '' : 'rounded-[1rem] overflow-hidden'}>
                            {media.type === 'sticker' ? (
                              <div className="relative group/sticker p-0.5">
                                <img
                                  src={media.url}
                                  alt="Sticker"
                                  className="w-[132px] h-[132px] md:w-[150px] md:h-[150px] object-contain drop-shadow-md cursor-pointer hover:scale-[1.03] transition-transform block"
                                  loading="lazy"
                                  onClick={() => setPreviewImage(media.url)}
                                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                                />
                                <div className="absolute bottom-1 right-1 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/55 backdrop-blur-md text-white text-[9px] font-black uppercase tracking-widest shadow-md pointer-events-none">
                                  <span>{formatTime(m.createdAt)}</span>
                                  {isMe && <MessageStatusWithRetry message={m} tone="dark" />}
                                </div>
                                {!isMe && (
                                  <button
                                    onClick={() => handleSaveStickerFromMessage(media.url)}
                                    title="Guardar en mis stickers"
                                    className="absolute -top-1 -right-1 w-8 h-8 md:w-7 md:h-7 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center shadow-md opacity-100 md:opacity-0 md:group-hover/sticker:opacity-100 md:focus:opacity-100 transition-opacity"
                                  >
                                    <BookmarkPlus className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ) : media.type === 'image' ? (
                              <div className="relative group/media max-w-[320px] sm:max-w-[360px]">
                                <img
                                  src={media.url}
                                  alt="Imagen"
                                  className="w-full max-h-[360px] object-cover rounded-[0.875rem] cursor-pointer hover:opacity-95 transition-all block bg-black/5"
                                  loading="lazy"
                                  onClick={() => setPreviewImage(media.url)}
                                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                                />
                                {!isMe && (
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleSaveStickerFromMessage(media.url); }}
                                    title="Guardar como sticker"
                                    className="absolute top-2 right-2 w-8 h-8 md:w-7 md:h-7 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center shadow-md opacity-100 md:opacity-0 md:group-hover/media:opacity-100 md:focus:opacity-100 transition-opacity"
                                  >
                                    <BookmarkPlus className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {isImageOnly && (
                                  <div className="absolute bottom-2 right-2 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[9px] font-black uppercase tracking-widest shadow-md">
                                    <span>{formatTime(m.createdAt)}</span>
                                    {isMe && <MessageStatusWithRetry message={m} tone="dark" />}
                                  </div>
                                )}
                              </div>
                            ) : media.type === 'video' ? (
                              <div className="max-w-[320px] sm:max-w-[360px] bg-black rounded-[0.875rem] overflow-hidden">
                                <video src={media.url} controls className="w-full max-h-[360px] rounded-[0.875rem]" />
                              </div>
                            ) : media.type === 'audio' ? (
                              <div className="flex items-center gap-3 p-1 min-w-[220px] sm:min-w-[260px]">
                                <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${isMe ? 'bg-accent-500/15 text-accent-500' : 'bg-white/20 text-white'}`}>
                                  <Mic className="w-4 h-4" />
                                </div>
                                <audio src={media.url} controls className="flex-1 h-8" />
                              </div>
                            ) : (
                              <a
                                href={media.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                download={media.filename}
                                className={`flex items-center gap-3 p-2.5 rounded-xl transition-all ${isMe
                                  ? 'bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-900 dark:text-gray-100'
                                  : 'bg-white/15 hover:bg-white/25 text-white'
                                  }`}
                              >
                                <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${isMe ? 'bg-red-500/15 text-red-500' : 'bg-white/20 text-white'}`}>
                                  <FileText className="w-5 h-5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold truncate max-w-[200px]">{media.filename || 'Documento adjunto'}</p>
                                  <span className="text-[10px] opacity-75">Click para descargar / ver</span>
                                </div>
                              </a>
                            )}
                          </div>
                        ) : mediaKind ? (
                          <div className={`flex items-center gap-3 p-2.5 rounded-xl ${isMe ? 'bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-gray-300' : 'bg-white/15 text-white'}`}>
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${isMe ? 'bg-black/5 dark:bg-white/10' : 'bg-white/20'}`}>
                              {mediaKind === 'sticker' ? <Smile className="w-4 h-4" /> :
                                mediaKind === 'image' ? <Camera className="w-4 h-4" /> :
                                  mediaKind === 'video' ? <Video className="w-4 h-4" /> :
                                    mediaKind === 'audio' ? <Mic className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">
                                {mediaKind === 'sticker' ? 'Sticker' : mediaKind === 'image' ? 'Imagen' : mediaKind === 'video' ? 'Video' : mediaKind === 'audio' ? 'Audio' : 'Documento'}
                              </p>
                              <span className="text-[10px] opacity-75">Archivo no disponible</span>
                            </div>
                          </div>
                        ) : null}

                        {body && (
                          <div className={media ? 'px-2 pt-1.5' : ''}>
                            <p
                              className={shortEmojiMessage.test(body.trim()) ? 'text-3xl leading-snug' : 'text-[13px] font-medium leading-relaxed whitespace-pre-wrap tracking-wide'}
                              >
                              <ChatText text={body} search={searchKey} />
                            </p>
                          </div>
                        )}

                        {!isImageOnly && !isStickerOnly && (
                          <div
                            className={`flex justify-end items-center gap-1.5 ${body || media ? 'mt-1.5' : ''
                              } ${media ? 'px-1' : ''} ${isMe ? 'text-gray-400 dark:text-gray-500' : 'text-white/70'
                              }`}
                          >
                            <span className="text-[9px] font-black uppercase tracking-widest">
                              {formatTime(m.createdAt)}
                            </span>
                            {isMe && <MessageStatusWithRetry message={m} />}
                          </div>
                        )}
                      </div>
                    </div>
                    {!isMe && parseButtons(m.content).length > 0 && (
                      <div className="flex flex-col gap-1.5 mt-1.5 ml-9 max-w-[80%] lg:max-w-[70%]">
                        <span className="text-[9px] uppercase tracking-widest text-gray-400 dark:text-gray-500 font-black mb-0.5 ml-1">
                          Opciones del bot
                        </span>
                        {parseButtons(m.content).map((btn, idx) => (
                          <AnimatedButton
                            key={btn.id}
                            variant="ghost"
                            onClick={() => handleBotButtonClick({
                              ...btn,
                              ...(isNumericButtons(m.content) ? { number: String(idx + 1) } : {}),
                            })}
                            className="!text-[10px] !py-2 !px-4 !rounded-full w-full !justify-center !bg-white dark:!bg-[#202020] !border !border-gray-200 dark:!border-white/10 !text-gray-700 dark:!text-gray-200 hover:!bg-gray-50 dark:hover:!bg-white/5"
                          >
                            <EmojiText>{isNumericButtons(m.content) ? `${idx + 1}. ${btn.text}` : btn.text}</EmojiText>
                          </AnimatedButton>
                        ))}
                      </div>
                    )}
                    {isMe && parseButtons(m.content).length > 0 && (
                      <div className="flex flex-col mt-1.5 mr-9 max-w-[80%] lg:max-w-[70%] items-end">
                        <div className="flex flex-col w-full gap-1 rounded-xl px-3 py-2 bg-white dark:bg-[#202020] border border-gray-200 dark:border-white/10 shadow-sm">
                          <span className="text-[9px] uppercase tracking-widest text-gray-400 dark:text-gray-500 font-black mb-0.5">
                            Opciones
                          </span>
                          {parseButtons(m.content).map((btn, idx) => (
                            <div
                              key={btn.id}
                              className="flex items-center gap-2 text-[10px] py-0.5 text-gray-700 dark:text-gray-200 font-medium"
                            >
                              <span className="w-4 h-4 shrink-0 rounded-full bg-accent-500/15 text-accent-600 dark:text-accent-400 text-[8px] flex items-center justify-center font-bold">
                                {idx + 1}
                              </span>
                              <span><EmojiText>{btn.text}</EmojiText></span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Input Footer Area */}
            <div className="px-4 md:px-8 pb-4 md:pb-8 pt-2 z-20 relative">
              {/* Catalog Popover */}
              {isCatalogOpen && (
                <div className="absolute bottom-full left-4 md:left-8 mb-4 w-[calc(100vw_-_32px)] md:w-[360px] bg-white dark:bg-dark-card rounded-2xl shadow-2xl border border-gray-100 dark:border-white/5 overflow-hidden animate-in slide-in-from-bottom-4 fade-in duration-300 z-50">
                  <div className="px-4 py-3 dark:bg-dark-card border-b border-gray-100 dark:border-white/5 flex items-center justify-between">
                    <h4 className="text-sm font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
                      <Store className="w-4 h-4 text-accent-500" />
                      Insertar Producto
                    </h4>
                    <button onClick={() => setIsCatalogOpen(false)} className="text-gray-400 hover:text-red-500 transition-colors">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto custom-scrollbar p-2 space-y-2">
                    {loadingCatalogs ? (
                      <div className="text-center py-6 text-xs font-bold text-gray-500">Cargando catálogos...</div>
                    ) : catalogs.length === 0 ? (
                      <div className="text-center py-6">
                        <Package className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                        <p className="text-xs font-bold text-gray-500">No hay catálogos disponibles.</p>
                      </div>
                    ) : (
                      catalogs.map(catalog => (
                        <div key={catalog.id} className="mb-4 last:mb-0">
                          <h5 className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-2 mb-2"><EmojiText>{catalog.name}</EmojiText></h5>
                          <div className="space-y-1">
                            {catalog.items?.map((item: any) => (
                              <button
                                key={item.id}
                                onClick={() => handleSelectProduct(item)}
                                className="w-full text-left px-3 py-2 rounded-xl hover:bg-gray-50 dark:hover:bg-white/5 flex items-center gap-3 transition-colors group"
                              >
                                <div className="w-10 h-10 bg-gray-100 dark:bg-white/5 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden">
                                  {item.media_url ? (
                                    <img src={item.media_url} alt={item.title} className="w-full h-full object-cover" />
                                  ) : (
                                    <Package className="w-4 h-4 text-gray-400" />
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-bold text-gray-900 dark:text-white truncate"><EmojiText>{item.title}</EmojiText></p>
                                  <p className="text-[10px] font-black text-accent-500 uppercase tracking-widest">{item.price ? `S/. ${item.price}` : 'Sin precio'}</p>
                                </div>
                              </button>
                            ))}
                            {(!catalog.items || catalog.items.length === 0) && (
                              <p className="text-[10px] font-bold text-gray-400 px-2">Catálogo vacío</p>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {selectedWindowStatus.isWhatsApp && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`mb-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                    selectedWindowStatus.isOpen
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300'
                      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300'
                  }`}
                >
                  {selectedWindowStatus.isOpen
                    ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    : <XCircle className="mt-0.5 h-4 w-4 shrink-0" />}
                  <p className="min-w-0 leading-relaxed">
                    <span className="font-bold">
                      Ventana de 24 horas {selectedWindowStatus.isOpen ? 'abierta' : 'cerrada'}
                    </span>
                    <span className="opacity-80">
                      {selectedWindowStatus.isOpen && selectedWindowStatus.hoursRemaining !== null
                        ? ` · Quedan ${formatWindowRemaining(selectedWindowStatus.hoursRemaining)} para responder libremente.`
                        : ' · Usa una plantilla aprobada por Meta para enviar un mensaje.'}
                    </span>
                  </p>
                </div>
              )}

              <input type="file" ref={fileInputRef} onChange={handleFileSelected} accept="image/*,.pdf,.doc,.docx" className="hidden" />
              {isRecording ? (
                <div className="bg-white dark:bg-dark-card rounded-[1.5rem] shadow-xl border border-red-200 dark:border-red-500/30 flex items-center px-4 md:px-6 py-2.5 md:py-3 gap-3 animate-in fade-in duration-200">
                  <button onClick={cancelRecording} className="p-1.5 text-gray-400 hover:text-red-500 transition-colors">
                    <X className="w-5 h-5" />
                  </button>
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-sm font-bold text-gray-900 dark:text-white tabular-nums">{formatDuration(recordingDuration)}</span>
                  <div className="flex-1 h-1 bg-gray-100 dark:bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-red-500 rounded-full animate-pulse" style={{ width: `${Math.min(100, (recordingDuration / 60) * 100)}%` }} />
                  </div>
                  <button onClick={stopRecording} className="p-2.5 md:p-3 rounded-2xl bg-red-500 text-white hover:bg-red-600 transition-all shadow-lg flex items-center justify-center">
                    <Send className="w-4 h-4 md:w-5 md:h-5" />
                  </button>
                </div>
              ) : (
                <div data-tour="conversation-composer" className="relative bg-white dark:bg-[#202020] rounded-[1.5rem] pl-4 md:pl-5 shadow-sm border border-gray-200 dark:border-white/10 flex items-center transition-all focus-within:ring-2 focus-within:ring-accent-500/20 group">
                  <input
                    ref={messageInputRef}
                    type="text"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder={`Escribe a ${selectedConv?.contactId?.name || 'este contacto'}...`}
                    className="flex-1 bg-transparent outline-none text-gray-900 dark:text-white placeholder:text-gray-400 font-medium text-sm md:text-base py-3 md:py-3.5 min-w-0"
                  />
                  <div className="flex items-center shrink-0 pr-1 md:pr-1.5">
                    {/* Menú de herramientas */}
                    <div className="relative">
                      <button
                        type="button"
                        aria-label="Más herramientas"
                        onClick={() => { setIsComposerMenuOpen(o => !o); setIsQuickRepliesOpen(false); }}
                        className={`p-1.5 md:p-2 transition-all ${isComposerMenuOpen ? 'text-accent-500 bg-accent-500/10 rounded-lg' : 'text-gray-400 hover:text-accent-500'}`}
                      >
                        <MoreVertical className="w-4 h-4 md:w-5 md:h-5" />
                      </button>
                      {isComposerMenuOpen && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setIsComposerMenuOpen(false)} />
                          <div className="absolute bottom-full right-0 mb-2 w-52 bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200 py-1">
                            {[
                              { icon: Store, label: 'Catálogo', onClick: () => { setIsCatalogOpen(o => !o); setIsComposerMenuOpen(false); } },
                              { icon: Zap, label: 'Mensajes rápidos', onClick: () => { setIsQuickRepliesOpen(true); setIsComposerMenuOpen(false); } },
                              { icon: MapPin, label: 'Enviar ubicación', onClick: () => { setShowLocationModal(true); setIsComposerMenuOpen(false); } },
                              { icon: Paperclip, label: 'Adjuntar archivo', onClick: () => { handleAttachFile(); setIsComposerMenuOpen(false); } },
                            ].map(item => (
                              <button
                                key={item.label}
                                type="button"
                                onClick={item.onClick}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-[12px] font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
                              >
                                <item.icon className="w-4 h-4 text-gray-400" />
                                {item.label}
                              </button>
                            ))}
                          </div>
                        </>
                      )}

                      {isQuickRepliesOpen && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setIsQuickRepliesOpen(false)} />
                          <div className="absolute bottom-full right-0 mb-2 w-72 md:w-80 bg-white dark:bg-dark-card border border-gray-100 dark:border-white/5 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                            <div className="p-3 border-b border-gray-100 dark:border-white/5 flex items-center justify-between">
                              <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Mensajes rápidos</span>
                              <span className="text-[9px] font-bold text-gray-300 dark:text-gray-600">{quickReplies.length}</span>
                            </div>
                            <div className="max-h-56 overflow-y-auto p-2 space-y-1 custom-scrollbar">
                              {quickReplies.length === 0 && (
                                <p className="text-[10px] font-bold text-gray-400 px-2 py-3 text-center">Sin mensajes rápidos</p>
                              )}
                              {quickReplies.map((reply, i) => (
                                <div key={`${reply}-${i}`} className="group/qr flex items-center gap-1 rounded-xl hover:bg-gray-50 dark:hover:bg-white/5 transition-all">
                                  {editingQuickReplyIndex === i ? (
                                    <>
                                      <input
                                        autoFocus
                                        value={editingQuickReplyValue}
                                        onChange={(e) => setEditingQuickReplyValue(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') saveQuickReply(i);
                                          if (e.key === 'Escape') { setEditingQuickReplyIndex(null); setEditingQuickReplyValue(''); }
                                        }}
                                        className="flex-1 min-w-0 bg-transparent outline-none text-[12px] font-bold text-gray-900 dark:text-white px-2.5 py-1.5"
                                      />
                                      <Tooltip content="Guardar">
                                        <button onClick={() => saveQuickReply(i)} className="p-1.5 text-emerald-500 hover:bg-emerald-500/10 rounded-lg transition-all">
                                          <Check className="w-3.5 h-3.5" />
                                        </button>
                                      </Tooltip>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        onClick={() => { setMessageText(reply); setIsQuickRepliesOpen(false); }}
                                        className="flex-1 min-w-0 text-left px-2.5 py-1.5 text-[12px] font-bold text-gray-700 dark:text-gray-200 truncate"
                                      >
                                        <EmojiText>{reply}</EmojiText>
                                      </button>
                                      <Tooltip content="Editar">
                                        <button onClick={() => { setEditingQuickReplyIndex(i); setEditingQuickReplyValue(reply); }} className="p-1.5 text-gray-300 dark:text-gray-600 hover:text-accent-500 hover:bg-accent-500/10 rounded-lg transition-all md:opacity-0 md:group-hover/qr:opacity-100">
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                      </Tooltip>
                                      <Tooltip content="Eliminar">
                                        <button onClick={() => deleteQuickReply(i)} className="p-1.5 text-gray-300 dark:text-gray-600 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all md:opacity-0 md:group-hover/qr:opacity-100">
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </Tooltip>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                            <div className="p-2 border-t border-gray-100 dark:border-white/5 flex items-center gap-1">
                              <input
                                value={newQuickReply}
                                onChange={(e) => setNewQuickReply(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') addQuickReply(); }}
                                placeholder="Nuevo mensaje rápido..."
                                className="flex-1 min-w-0 bg-gray-50 dark:bg-white/5 rounded-xl px-2.5 py-1.5 text-[12px] font-bold text-gray-900 dark:text-white placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-accent-500/20"
                              />
                              <button onClick={addQuickReply} disabled={!newQuickReply.trim()} title="Agregar" className={`p-1.5 rounded-lg transition-all ${newQuickReply.trim() ? 'text-white bg-accent-500 hover:brightness-110' : 'text-gray-300 dark:text-gray-600'}`}>
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label="Emojis y stickers" aria-expanded={showEmojiPicker}
                      onClick={() => { setShowEmojiPicker(o => !o); setIsComposerMenuOpen(false); }}
                      className={`p-1.5 md:p-2 transition-all ${showEmojiPicker ? 'text-accent-500 bg-accent-500/10 rounded-lg' : 'text-gray-400 hover:text-accent-500'}`}
                    >
                      <Smile className="w-4 h-4 md:w-5 md:h-5" />
                    </button>
                    {showEmojiPicker && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setShowEmojiPicker(false)} />
                        <Suspense fallback={<div className="absolute bottom-full right-0 z-50 rounded-xl bg-white p-4 dark:bg-dark-card"><Loader size="xs" /></div>}>
                          <EmojiStickerPicker
                            recentEmojis={recentEmojis}
                            stickers={stickers}
                            onEmoji={handleEmojiSelect}
                            onSendSticker={handleSendSticker}
                            onAddSticker={handleAddStickerFile}
                            onDeleteSticker={handleDeleteSticker}
                            onClose={() => setShowEmojiPicker(false)}
                          />
                        </Suspense>
                      </>
                    )}
                    <button
                      onClick={handleSendMessage}
                      disabled={sending || !messageText.trim()}
                      aria-label="Enviar mensaje"
                      className={`p-2 md:p-2.5 rounded-full transition-all duration-200 flex items-center justify-center ml-0.5 ${messageText.trim()
                        ? 'bg-accent-500 text-white shadow-lg shadow-accent-500/30 scale-105 hover:scale-110 active:scale-95'
                        : 'bg-gray-100 dark:bg-white/5 text-gray-300 dark:text-gray-600'
                        } ${sending ? 'animate-pulse' : ''}`}
                    >
                      {sending ? (
                        <Loader size="xs" />
                      ) : (
                        <Send className={messageText.trim() ? "w-4 h-4 md:w-5 md:h-5" : "w-3.5 h-3.5 md:w-4 md:h-4"} />
                      )}
                    </button>
                    <div className="w-px h-5 md:h-6 bg-gray-100 dark:bg-white/5 mx-0 md:mx-1" />
                    <button
                      type="button"
                      aria-label="Grabar nota de voz"
                      onClick={startRecording}
                      className="p-1.5 md:p-2 text-gray-400 hover:text-accent-500 transition-colors rounded-lg hover:bg-accent-500/10"
                    >
                      <Mic className="w-4 h-4 md:w-5 md:h-5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-10 select-none bg-white dark:bg-dark-bg animate-in fade-in duration-300">
            <div className="relative mb-6">
              <div className="absolute inset-0 bg-accent-500/15 blur-[50px] rounded-full" />
              <div className="relative w-24 h-24 bg-gradient-to-br from-accent-400/10 to-accent-500/5 border border-gray-100 dark:border-white/10 rounded-[2rem] flex items-center justify-center shadow-xl">
                <TbMessages className="w-12 h-12 text-accent-500" />
              </div>
            </div>
            <h2 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">SparkBot Messaging</h2>
            <p className="max-w-md text-gray-500 dark:text-gray-400 text-sm font-medium leading-relaxed mt-3 mb-8 px-6">
              Selecciona una conversación de la lista para comenzar a chatear, o inicia una nueva conversación.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 mb-8">
              <button
                onClick={() => setShowStartModal(true)}
                className="flex items-center gap-2 px-5 h-10 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-sm font-bold rounded-xl hover:opacity-90 transition-all shadow-md"
              >
                <Plus className="w-4 h-4" />
                Nueva Conversación
              </button>

              {(whatsappConnections.filter(c => c.status === 'connected' || c.status === 'active').length > 0) ? (
                <button
                  onClick={() => navigate('/whatsapp-qr')}
                  className="flex items-center gap-2 px-5 h-10 bg-white dark:bg-white/5 text-gray-700 dark:text-gray-300 text-sm font-semibold rounded-xl border border-gray-100 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/10 transition-all"
                >
                  <Cloud className="w-4 h-4" />
                  Gestionar Canales
                </button>
              ) : (
                <button
                  onClick={() => navigate('/whatsapp-qr')}
                  className="flex items-center gap-2 px-5 h-10 bg-white dark:bg-white/5 text-gray-700 dark:text-gray-300 text-sm font-semibold rounded-xl border border-gray-100 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/10 transition-all"
                >
                  <QrCode className="w-4 h-4" />
                  Conectar WhatsApp
                </button>
              )}

              <button
                onClick={() => navigate('/knowledge-bases')}
                className="flex items-center gap-2 px-5 h-10 bg-white dark:bg-white/5 text-gray-700 dark:text-gray-300 text-sm font-semibold rounded-xl border border-gray-100 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/10 transition-all"
              >
                <Bot className="w-4 h-4" />
                Base de Conocimiento
              </button>
            </div>
          </div>
        )}

        <style>{`
          .custom-scrollbar::-webkit-scrollbar {
            width: 4px;
          }
          .custom-scrollbar::-webkit-scrollbar-thumb {
            background: rgba(0,0,0,0.05);
            border-radius: 10px;
          }
          .dark .custom-scrollbar::-webkit-scrollbar-thumb {
            background: rgba(255,255,255,0.05);
          }
          .animate-pulse-slow {
            animation: pulse 4s infinite;
          }
          @keyframes pulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.8; transform: scale(0.95); }
          }
        `}</style>
      </div>

      {/* Modal Nueva Conversación */}
      <Modal
        open={showStartModal}
        onClose={() => setShowStartModal(false)}
        title="Iniciar Nueva Conversación"
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><Plus className="w-5 h-5 text-accent-600" /></div>}
        size="md"
      >
        <div className="space-y-4">
          {/* Provider selector tabs */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Proveedor</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStartProvider('baileys')}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all ${startProvider === 'baileys'
                  ? 'border-accent-500 bg-accent-500/10 text-accent-600 dark:text-accent-400'
                  : 'border-slate-200 dark:border-slate-700 text-gray-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
              >
                <QrCode className="w-4 h-4" />
                Baileys (Texto libre)
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartProvider('whatsapp_cloud');
                  if (cloudConnections.length > 0) {
                    setStartCloudConnId(cloudConnections[0].id);
                    fetchMetaTemplates(cloudConnections[0].id);
                  }
                }}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all ${startProvider === 'whatsapp_cloud'
                  ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 text-gray-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
              >
                <WhatsAppCloudIcon className="h-4 w-4" />
                Cloud API (Meta Template)
              </button>
            </div>
          </div>

          {/* Teléfono */}
          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Número de Teléfono</label>
            <input
              type="text"
              placeholder="ej. +51 987654321 o 987654321"
              value={startPhone}
              onChange={e => setStartPhone(e.target.value)}
              className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white"
            />
          </div>

          {/* If Baileys: Select Baileys Connection if multiple */}
          {startProvider === 'baileys' && whatsappConnections.filter(c => c.type === 'baileys').length > 1 && (
            <div>
              <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Línea WhatsApp (Baileys)</label>
              <Dropdown
                value={startBaileysConnId || selectedConnectionId}
                onChange={(v) => setStartBaileysConnId(v)}
                options={whatsappConnections.filter(c => c.type === 'baileys').map(c => ({
                  value: c.id,
                  label: `${c.displayName}${c.phoneNumber ? ` (${c.phoneNumber})` : ''} — ${c.status === 'connected' ? 'Conectado' : 'Desconectado'}`,
                }))}
              />
            </div>
          )}

          {/* If Baileys: Free text message */}
          {startProvider === 'baileys' && (
            <div>
              <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Mensaje de Texto Inicial</label>
              <textarea
                rows={3}
                placeholder="Escribe el primer mensaje..."
                value={startText}
                onChange={e => setStartText(e.target.value)}
                className="w-full px-4 py-3 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white resize-none"
              />
            </div>
          )}

          {/* If Cloud API: Select Cloud Connection + Select Template */}
          {startProvider === 'whatsapp_cloud' && (
            <>
              {cloudConnections.length === 0 ? (
                <div className="p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-xl text-xs text-amber-800 dark:text-amber-200">
                  No hay conexiones de WhatsApp Cloud API configuradas. Ve a <strong>Gestión de WhatsApp</strong> para configurar las credenciales de Meta.
                </div>
              ) : (
                <>
                  {(cloudConnections.length > 1 || cloudConnections[0]?.display_name) && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Conexión Cloud</label>
                      <Dropdown
                        value={startCloudConnId}
                        onChange={(v) => {
                          setStartCloudConnId(v);
                          fetchMetaTemplates(v);
                        }}
                        options={cloudConnections.map(c => {
                          const phone = c.config?.phone_number || c.config?.phone_number_id || '';
                          return {
                            value: c.id,
                            label: `${c.status === 'connected' ? '🟢' : '⚪'} ${c.display_name}${phone ? ` — ${phone}` : ''}`,
                          };
                        })}
                      />
                      {cloudConnections.length > 1 && (
                        <p className="mt-1 text-[10px] text-slate-400">Cada conexión usa las plantillas del WABA de Meta vinculado a sus credenciales.</p>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Plantilla de Meta (Template)</label>
                    {loadingMetaTemplates ? (
                      <div className="py-3 text-center text-xs text-gray-400">Cargando plantillas de Meta...</div>
                    ) : metaTemplatesError ? (
                      <p className="text-xs text-red-500">{metaTemplatesError}</p>
                    ) : metaTemplates.length === 0 ? (
                      <p className="text-xs text-red-500">No se encontraron plantillas aprobadas en tu cuenta de Meta.</p>
                    ) : (
                      <Dropdown
                        searchable
                        value={selectedTemplateName}
                        placeholder="Selecciona una plantilla"
                        onChange={(v) => {
                          const t = metaTemplates.find(tmpl => tmpl.name === v);
                          setSelectedTemplateName(v);
                          setTemplateParamValues({});
                          if (t?.language) setSelectedTemplateLang(t.language);
                        }}
                        options={metaTemplates.map(tmpl => ({
                          value: tmpl.name,
                          label: `${tmpl.name} (${tmpl.language || 'es'}) — ${tmpl.category}`,
                        }))}
                      />
                    )}

                    {/* Vista previa completa de la plantilla */}
                    {selectedTemplateName && (() => {
                      const tpl = metaTemplates.find((t: any) => t.name === selectedTemplateName);
                      if (!tpl) return null;
                      const comps: any[] = tpl.components || [];
                      const header = comps.find((c: any) => c.type === 'HEADER');
                      const body = comps.find((c: any) => c.type === 'BODY');
                      const footer = comps.find((c: any) => c.type === 'FOOTER');
                      const buttons = comps.find((c: any) => c.type === 'BUTTONS');
                      const { names } = getMetaTemplateVars(tpl);
                      const bodyText: string = body?.text || '';
                      if (!header && !bodyText && !footer && !buttons) return null;

                      // Resalta {{variables}} y muestra el valor ingresado si existe
                      const renderWithVars = (text: string) =>
                        String(text).split(/(\{\{[^}]+\}\})/g).map((part, i) => {
                          const m = part.match(/^\{\{([^}]+)\}\}$/);
                          if (!m) return <span key={i}><EmojiText>{part}</EmojiText></span>;
                          const varName = m[1].trim();
                          const val = templateParamValues[varName] || '';
                          return (
                            <span key={i} className={val ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-accent-600 dark:text-accent-400 font-bold bg-accent-500/10 rounded px-0.5'}>
                              {val || `{{${varName}}}`}
                            </span>
                          );
                        });

                      return (
                        <div className="mt-3 space-y-2.5">
                          <button
                            type="button"
                            onClick={() => setTemplatePreviewOpen((v) => !v)}
                            className="w-full flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                          >
                            <span>Vista previa del mensaje</span>
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${templatePreviewOpen ? 'rotate-180' : ''}`} />
                          </button>

                          {/* Burbuja estilo WhatsApp */}
                          {templatePreviewOpen && (
                          <div className="rounded-2xl rounded-tl-md bg-[#dcf8c6] dark:bg-[#005c4b]/60 border border-black/5 dark:border-white/10 shadow-sm overflow-hidden">
                            {header && (
                              <div className="px-3 pt-3">
                                {header.format === 'TEXT' ? (
                                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{renderWithVars(header.text || '')}</p>
                                ) : (
                                  <div className="h-24 rounded-lg bg-slate-200/70 dark:bg-white/10 flex items-center justify-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                    {header.format === 'IMAGE' ? '🖼️ Imagen' : header.format === 'VIDEO' ? '🎬 Video' : '📄 Documento'}
                                  </div>
                                )}
                              </div>
                            )}
                            {bodyText && (
                              <p className="px-3 py-2.5 text-[13px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                                {renderWithVars(bodyText)}
                              </p>
                            )}
                            {footer?.text && (
                              <p className="px-3 pb-1 text-[10px] text-slate-500 dark:text-slate-400"><EmojiText>{footer.text}</EmojiText></p>
                            )}
                            {buttons?.buttons?.length > 0 && (
                              <div className="border-t border-black/10 dark:border-white/10 divide-y divide-black/10 dark:divide-white/10">
                                {buttons.buttons.map((b: any, i: number) => (
                                  <p key={i} className="px-3 py-2 text-center text-[13px] font-semibold text-[#00a5f4] dark:text-sky-400">
                                    <EmojiText>{b.text}</EmojiText>
                                  </p>
                                ))}
                              </div>
                            )}
                          </div>
                          )}

                          {names.length > 0 && (
                            <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                              ⚠️ Esta plantilla tiene variables — completa los datos antes de iniciar la conversación.
                            </p>
                          )}

                          {/* Inputs de variables */}
                          {names.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Variables de la plantilla</p>
                              {names.map((name) => (
                                <div key={name} className="flex items-center gap-2">
                                  <span className="shrink-0 w-32 truncate text-[10px] font-bold text-slate-500 dark:text-slate-400" title={name}>
                                    {/^\d+$/.test(name) ? `Variable ${name}` : name}
                                  </span>
                                  <input
                                    type="text"
                                    placeholder={name}
                                    value={templateParamValues[name] || ''}
                                    onChange={e => setTemplateParamValues(prev => ({ ...prev, [name]: e.target.value }))}
                                    className="flex-1 min-w-0 px-3 py-2 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-lg outline-none text-xs text-slate-900 dark:text-white"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </>
              )}
            </>
          )}

          {/* Action buttons */}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowStartModal(false)}
              className="flex-1 py-3 text-slate-500 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleStartConversationSubmit}
              disabled={submittingStart || (startProvider === 'whatsapp_cloud' && cloudConnections.length === 0)}
              className="flex-1 py-3 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-xs font-bold rounded-xl hover:from-accent-600 hover:to-accent-700 transition-all shadow-md disabled:opacity-50"
            >
              {submittingStart ? 'Enviando...' : 'Iniciar Conversación'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Fondo del chat */}
      <Modal
        open={isChatThemeOpen}
        onClose={() => setIsChatThemeOpen(false)}
        title="Fondo del chat"
        subtitle="Elige el fondo que se verá en tus conversaciones"
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><Palette className="w-5 h-5 text-accent-600" /></div>}
        size="sm"
      >
        <div className="grid grid-cols-3 gap-3">
          {CHAT_THEMES.map(t => {
            const active = t.id === chatThemeId;
            const preview = getThemeAppearance(t, false);
            return (
              <button
                key={t.id}
                onClick={() => setChatThemeId(t.id)}
                title={t.label}
                className={`flex flex-col items-center gap-1.5 rounded-xl p-1.5 transition-all ${active ? 'ring-2 ring-accent-500 bg-accent-500/5' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
              >
                <span className="relative w-full h-14 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden" style={{ backgroundColor: preview.bg }}>
                  {preview.image && (
                    <span className="absolute inset-0" style={{ backgroundImage: preview.image, backgroundSize: 'auto', opacity: preview.opacity, mixBlendMode: preview.blend }} />
                  )}
                </span>
                <span className={`text-[9px] font-bold truncate w-full text-center ${active ? 'text-accent-500' : 'text-slate-500 dark:text-slate-400'}`}>{t.label}</span>
              </button>
            );
          })}
        </div>

        {chatTheme?.solid ? (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
            <div>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Color del fondo</p>
              <p className="text-xs text-slate-400">Elige un color para el fondo sólido</p>
            </div>
            <input
              type="color"
              value={solidChatColor}
              onChange={(e) => setSolidChatColor(e.target.value)}
              className="w-10 h-10 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-600 bg-transparent"
            />
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Personalizar</p>
              {themeColorOverrides[chatTheme.id] && (
                <button
                  onClick={() => resetThemeColors(chatTheme.id)}
                  className="text-xs font-semibold text-accent-500 hover:text-accent-600"
                >
                  Restablecer
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Color del fondo</span>
              <input
                type="color"
                value={chatThemeColors.bg}
                onChange={(e) => setThemeBg(chatTheme.id, e.target.value)}
                className="w-10 h-10 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-600 bg-transparent"
              />
            </div>
            {!chatTheme.multiTone && chatThemeColors.color !== undefined && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Color del patrón</span>
                <input
                  type="color"
                  value={chatThemeColors.color || '#000000'}
                  onChange={(e) => setThemePatternColor(chatTheme.id, e.target.value)}
                  className="w-10 h-10 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-600 bg-transparent"
                />
              </div>
            )}
          </div>
        )}

        <p className="mt-4 text-[11px] text-slate-400 dark:text-slate-500">
          Por defecto algunos fondos siguen el color de acento; puedes fijar tus propios colores aquí.
        </p>
      </Modal>

      {/* Confirmación de eliminación de conversación */}
      <ConfirmDialog
        open={confirmDeleteConv !== null}
        onClose={() => setConfirmDeleteConv(null)}
        onConfirm={handleConfirmDeleteConv}
        title="Eliminar Conversación"
        message="¿Eliminar esta conversación y todos sus mensajes? Esta acción no se puede deshacer."
        confirmText="Eliminar"
        variant="danger"
      />

      {/* Modal Enviar ubicación */}
      <Modal
        open={showLocationModal}
        onClose={() => setShowLocationModal(false)}
        title="Enviar ubicación"
        subtitle="Comparte un punto en el mapa con este contacto"
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><MapPin className="w-5 h-5 text-accent-600" /></div>}
        size="md"
      >
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-all disabled:opacity-60"
          >
            {locating ? <Loader size="xs" /> : <Navigation className="w-4 h-4" />}
            {locating ? 'Obteniendo ubicación...' : 'Usar mi ubicación actual'}
          </button>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Latitud</label>
              <input
                type="number"
                step="any"
                value={locationLat}
                onChange={(e) => setLocationLat(e.target.value)}
                placeholder="-12.046374"
                className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Longitud</label>
              <input
                type="number"
                step="any"
                value={locationLng}
                onChange={(e) => setLocationLng(e.target.value)}
                placeholder="-77.042793"
                className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Nombre (opcional)</label>
            <input
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Ej. Nuestra tienda"
              className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Dirección (opcional)</label>
            <input
              type="text"
              value={locationAddress}
              onChange={(e) => setLocationAddress(e.target.value)}
              placeholder="Ej. Av. Principal 123, Lima"
              className="w-full px-3 py-2.5 dark:bg-white/5 border border-slate-200 dark:border-slate-700 rounded-xl outline-none text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowLocationModal(false)}
              className="flex-1 py-3 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSendLocation}
              disabled={sending || !locationLat.trim() || !locationLng.trim()}
              className="flex-1 py-3 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-xs font-bold rounded-xl hover:from-accent-600 hover:to-accent-700 transition-all shadow-md disabled:opacity-50"
            >
              {sending ? 'Enviando...' : 'Enviar ubicación'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Resumen IA (H7) */}
      <Modal
        open={aiSummary !== null}
        onClose={() => setAiSummary(null)}
        title="Resumen de la conversación"
        subtitle="Generado por IA a partir del historial reciente"
        icon={<ClipboardList className="w-5 h-5 text-violet-500" />}
        size="md"
      >
        <div className="space-y-4">
          <div className="bg-violet-50 dark:bg-violet-500/10 border border-violet-100 dark:border-violet-500/20 rounded-xl p-4">
            <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed"><EmojiText>{aiSummary}</EmojiText></p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => { navigator.clipboard?.writeText(aiSummary || ''); addNotification({ type: 'success', title: 'Copiado', message: 'Resumen copiado al portapapeles.' }); }}
              className="flex-1 py-2.5 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 text-gray-600 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all"
            >
              Copiar
            </button>
            <button
              type="button"
              onClick={() => setAiSummary(null)}
              className="flex-1 py-2.5 bg-gradient-to-r from-accent-500 to-accent-600 text-black text-xs font-bold rounded-xl hover:opacity-90 transition-all"
            >
              Cerrar
            </button>
          </div>
        </div>
      </Modal>

      {/* Lightbox Modal para previsualizar imágenes */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[90] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setPreviewImage(null)}
        >
          <button
            onClick={() => setPreviewImage(null)}
            className="absolute top-5 right-5 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all shadow-lg"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={previewImage}
            alt="Preview"
            className="max-w-full max-h-[90vh] object-contain rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Vista 360° del contacto */}
      <ClientProfileModal
        open={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        client={selectedConv?.contactId || null}
        conversations={conversations.filter((c: any) => c.contactId?._id === selectedConv?.contactId?._id)}
        getPhone={(c: any) => getRealPhoneNumber(c)}
        detectChannel={(c: any) => normalizeChannel(selectedConv?.channel || c?.platform_type || c?.channel)}
      />

      {/* Notas internas de la conversación */}
      <Modal
        open={showNotesModal}
        onClose={() => setShowNotesModal(false)}
        title="Notas internas"
        subtitle={selectedConv ? `Conversación con ${selectedConv.contactId?.profile_name || selectedConv.contactId?.name || 'contacto'}` : undefined}
        size="lg"
        icon={<div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center"><StickyNote className="w-5 h-5 text-amber-500" /></div>}
      >
        <div className="max-h-[65vh] overflow-y-auto custom-scrollbar pr-1">
          <InternalNotesPanel
            entityType="conversation"
            entityId={selectedConv?.id || selectedConv?._id || null}
          />
        </div>
      </Modal>
    </div>
  );
};

export default Conversations;
