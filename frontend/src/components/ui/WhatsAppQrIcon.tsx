import { QrCode } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';

/** WhatsApp QR: marca de WhatsApp con distintivo de código QR. */
export const WhatsAppQrIcon = ({ className = 'h-4 w-4' }: { className?: string }) => (
  <span aria-hidden="true" className={`relative inline-flex shrink-0 ${className}`}>
    <FaWhatsapp className="h-full w-full text-[#25D366]" />
    <span className="absolute -bottom-0.5 -right-1 flex h-[0.65em] w-[0.65em] min-h-2 min-w-2 items-center justify-center rounded-full bg-slate-900 text-white ring-1 ring-white dark:bg-slate-100 dark:text-slate-900 dark:ring-slate-900">
      <QrCode className="h-[72%] w-[72%]" strokeWidth={2.8} />
    </span>
  </span>
);
