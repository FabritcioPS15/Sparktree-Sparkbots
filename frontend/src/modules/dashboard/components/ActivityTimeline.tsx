import { EmojiText } from '../../../components/ui/EmojiText';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardCard } from './DashboardCard';
import { Activity, UserPlus, MessageSquare, Zap, Link } from 'lucide-react';
import { FaWhatsapp, FaInstagram, FaTelegram, FaFacebookMessenger } from 'react-icons/fa';
import { SiTiktok } from 'react-icons/si';

interface ActivityItem {
  type: 'user' | 'message' | 'flow' | 'channel';
  title: string;
  time: string;
  platform?: string;
  link?: string;
}

interface ActivityTimelineProps {
  activities?: ActivityItem[];
}

function timeAgo(dateStr: string): string {
  const now = new Date();
  const then = new Date(dateStr);
  const diffMs = now.getTime() - then.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Ahora mismo';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Hace ${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Ayer';
  return `Hace ${diffDay} días`;
}

const defaultActivities: ActivityItem[] = [];

export const ActivityTimeline: React.FC<ActivityTimelineProps> = ({ activities: propActivities }) => {
  const navigate = useNavigate();
  const activities = (propActivities && propActivities.length > 0 ? propActivities : defaultActivities).slice(0, 20);

  const getIcon = (item: ActivityItem) => {
    if (item.type === 'message') {
      const platformIcon = (() => {
        switch (item.platform) {
          case 'whatsapp':
          case 'whatsapp_cloud':
            return <FaWhatsapp className="w-3.5 h-3.5 text-emerald-500" />;
          case 'instagram':
            return <FaInstagram className="w-3.5 h-3.5 text-pink-500" />;
          case 'tiktok':
            return <SiTiktok className="w-3.5 h-3.5 text-slate-800 dark:text-slate-200" />;
          case 'telegram':
            return <FaTelegram className="w-3.5 h-3.5 text-sky-500" />;
          case 'facebook_messenger':
            return <FaFacebookMessenger className="w-3.5 h-3.5 text-blue-500" />;
          default:
            return <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />;
        }
      })();
      return platformIcon;
    }
    switch (item.type) {
      case 'user': return <UserPlus className="w-3.5 h-3.5 text-blue-500" />;
      case 'flow': return <Zap className="w-3.5 h-3.5 text-amber-500" />;
      case 'channel': return <Link className="w-3.5 h-3.5 text-indigo-500" />;
      default: return <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />;
    }
  };

  return (
    <DashboardCard
      title="Actividad Reciente"
      icon={<Activity className="w-4 h-4" />}
    >
      {activities.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center py-8 text-center">
          <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
          <p className="text-sm text-slate-400 font-medium">Sin actividad reciente</p>
          <p className="text-xs text-slate-300 dark:text-slate-600 mt-1">Las acciones aparecerán aquí cuando uses el sistema</p>
        </div>
      ) : (
        <div className="relative mt-1 max-h-[340px] flex-1 min-h-0 overflow-y-auto pl-4 pr-1 [scrollbar-width:thin]">
          <div className="absolute top-2 bottom-2 left-4 w-px bg-slate-200 dark:bg-slate-800 -translate-x-1/2" />
          <div className="space-y-4 pb-1">
            {activities.map((item, idx) => (
              <div
                key={idx}
                onClick={() => item.link && navigate(item.link)}
                className={`relative flex w-full items-start gap-4 rounded-lg p-1.5 -ml-1.5 text-left transition-colors ${item.link ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5' : ''}`}
              >
                <div className="absolute -left-2.5 w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700 top-1.5 -translate-x-1/2 ring-4 ring-white dark:ring-[#242424]" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <div className="p-1 bg-slate-100 dark:bg-slate-800/80 rounded-md">
                      {getIcon(item)}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      <EmojiText>{item.title}</EmojiText>
                    </h4>
                  </div>
                  <p className="text-xs text-slate-500 font-medium ml-7 mt-0.5">
                    {timeAgo(item.time)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </DashboardCard>
  );
};
