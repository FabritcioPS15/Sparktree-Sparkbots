import { Cloud } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';

/** WhatsApp Cloud API: marca de WhatsApp con distintivo de nube de Meta. */
export const WhatsAppCloudIcon = ({ className = 'h-4 w-4' }: { className?: string }) => (
  <span aria-hidden="true" className={`relative inline-flex shrink-0 ${className}`}>
    <FaWhatsapp className="h-full w-full text-[#25D366]" />
    <span className="absolute -bottom-0.5 -right-1 flex h-[0.65em] w-[0.65em] min-h-2 min-w-2 items-center justify-center rounded-full bg-[#1877F2] text-white ring-1 ring-white dark:ring-slate-900">
      <Cloud className="h-[72%] w-[72%]" strokeWidth={3} />
    </span>
  </span>
);
