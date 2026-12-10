import { X } from 'lucide-react';
import type { LiveNotification } from '../types';

interface ToastStackProps {
  notifications: LiveNotification[];
  onDismiss: (id: string) => void;
  onAction: (notif: LiveNotification) => void;
}

export function ToastStack({ notifications, onDismiss, onAction }: ToastStackProps) {
  if (notifications.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]">
      {notifications.map((n) => (
        <div
          key={n.id}
          className="bg-slate-900 text-white rounded-xl p-3.5 shadow-lg border border-slate-700/80 flex items-start justify-between gap-3"
        >
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white">{n.title}</div>
            <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{n.body}</p>
            {(n.listingId ||
              n.type === 'message' ||
              n.type === 'offer' ||
              n.type === 'request' ||
              n.type === 'order' ||
              n.type === 'support' ||
              n.type === 'escrow' ||
              n.type === 'mpesa') && (
              <button
                type="button"
                onClick={() => onAction(n)}
                className="mt-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300"
              >
                {n.type === 'order' ? 'Open Cart →' : 'View details →'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(n.id)}
            className="text-slate-400 hover:text-white p-0.5 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
