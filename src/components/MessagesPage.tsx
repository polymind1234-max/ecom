import { ChevronLeft, Flag, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ListingVisual } from './ListingVisual';
import { SlidingMarketplaceAd } from './MarketplaceAd';
import {
  buildTelHref,
  buildWhatsappHref,
  formatCurrency,
  formatRelativeTime,
} from '../utils/format';
import { checkMessageSafetyWarning } from '../utils/safety';
import type { CategoryId, ChatMessage, Listing, Order, PeerContactInfo, ScamReportReason, UserPublic } from '../types';

interface ThreadSummary {
  threadId: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  counterpartyId: string;
  counterpartyName: string;
  messages: ChatMessage[];
  lastMessage: ChatMessage;
  unreadCount: number;
}

interface MessagesPageProps {
  currentUser: UserPublic | null;
  messages: ChatMessage[];
  listings: Listing[];
  shopsById?: Record<string, UserPublic>;
  orders: Order[];
  peerContacts: Record<string, PeerContactInfo>;
  activeThreadId: string | null;
  draftListingTarget: Listing | null;
  draftRecipientOverride?: { id: string; name: string } | null;
  typingMap: Record<string, string>;
  onSelectThread: (threadId: string) => void;
  onSendMessage: (params: {
    listingId: string;
    recipientId: string;
    body: string;
  }) => Promise<{ ok: boolean; threadId?: string; error?: string }>;
  onTyping: (threadId: string, recipientId: string, isTyping: boolean) => void;
  onMarkRead: (threadId: string) => void;
  onOpenListing: (listingId: string) => void;
  onOpenOrders?: () => void;
  onBrowseDeals?: (options?: { category?: CategoryId; format?: 'all' | 'auction' | 'buy_it_now' }) => void;
  onOpenShop?: () => void;
  onOpenCare?: (tab?: 'contact' | 'track' | 'faq') => void;
  onRequireAuth: () => void;
  onReportChat?: (params: {
    targetId: string;
    reason: ScamReportReason;
    details: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const QUICK_REPLIES = [
  'Is this still available?',
  'Can we meet for pickup today?',
  'Please share pickup landmark / pin',
  'When can courier deliver?',
  'Paid into escrow — ready for handover',
];

export function MessagesPage({
  currentUser,
  messages,
  listings,
  shopsById,
  orders,
  peerContacts,
  activeThreadId,
  draftListingTarget,
  draftRecipientOverride,
  typingMap,
  onSelectThread,
  onSendMessage,
  onTyping,
  onMarkRead,
  onOpenListing,
  onOpenOrders,
  onBrowseDeals,
  onOpenShop,
  onOpenCare,
  onRequireAuth,
  onReportChat,
}: MessagesPageProps) {
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(activeThreadId || draftListingTarget));
  const [fetchedListings, setFetchedListings] = useState<Record<string, Listing>>({});
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ScamReportReason>('off_platform_payment');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeThreadId || draftListingTarget) {
      setMobileShowThread(true);
    }
  }, [activeThreadId, draftListingTarget]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    };
  }, []);

  const threads = useMemo(() => {
    if (!currentUser) return [];
    const grouped = new Map<string, ChatMessage[]>();
    for (const m of messages) {
      const arr = grouped.get(m.threadId) || [];
      arr.push(m);
      grouped.set(m.threadId, arr);
    }

    const list: ThreadSummary[] = [];
    for (const [threadId, msgs] of grouped.entries()) {
      const sorted = [...msgs].sort((a, b) => a.createdAt - b.createdAt);
      const last = sorted[sorted.length - 1];
      const isSenderLast = last.senderId === currentUser.id;
      const counterpartyId = isSenderLast ? last.recipientId : last.senderId;
      const counterpartyName = isSenderLast ? last.recipientName : last.senderName;
      const unreadCount = sorted.filter(
        (m) => m.recipientId === currentUser.id && !m.read
      ).length;

      list.push({
        threadId,
        listingId: last.listingId,
        listingTitle: last.listingTitle,
        listingImage: last.listingImage,
        counterpartyId,
        counterpartyName,
        messages: sorted,
        lastMessage: last,
        unreadCount,
      });
    }

    if (draftListingTarget) {
      const targetId = draftRecipientOverride?.id || draftListingTarget.sellerId;
      const targetName = draftRecipientOverride?.name || draftListingTarget.sellerName;
      if (targetId !== currentUser.id) {
        const sortedUsers = [currentUser.id, targetId].sort().join('::');
        const draftId = `${draftListingTarget.id}::${sortedUsers}`;
        if (!grouped.has(draftId)) {
          list.unshift({
            threadId: draftId,
            listingId: draftListingTarget.id,
            listingTitle: draftListingTarget.title,
            listingImage: draftListingTarget.images[0] || '',
            counterpartyId: targetId,
            counterpartyName: targetName,
            messages: [],
            lastMessage: {
              id: 'draft',
              threadId: draftId,
              listingId: draftListingTarget.id,
              listingTitle: draftListingTarget.title,
              listingImage: draftListingTarget.images[0] || '',
              senderId: currentUser.id,
              senderName: currentUser.displayName,
              recipientId: targetId,
              recipientName: targetName,
              body: 'Start a chat to arrange pickup or delivery',
              read: true,
              createdAt: Date.now(),
            },
            unreadCount: 0,
          });
        }
      }
    }

    return list.sort((a, b) => b.lastMessage.createdAt - a.lastMessage.createdAt);
  }, [messages, currentUser, draftListingTarget, draftRecipientOverride]);

  const currentThread = useMemo(() => {
    if (!threads.length) return null;
    if (activeThreadId) {
      const found = threads.find((t) => t.threadId === activeThreadId);
      if (found) return found;
    }
    return threads[0];
  }, [threads, activeThreadId]);

  const currentListing = currentThread
    ? listings.find((l) => l.id === currentThread.listingId) ||
      fetchedListings[currentThread.listingId]
    : undefined;

  useEffect(() => {
    if (!currentThread || currentListing) return;
    const id = currentThread.listingId;
    const controller = new AbortController();
    fetch(`/api/listings/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.listing) {
          setFetchedListings((prev) => ({ ...prev, [id]: d.listing as Listing }));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [currentThread?.listingId, currentListing]);

  useEffect(() => {
    if (currentThread && currentThread.unreadCount > 0) {
      onMarkRead(currentThread.threadId);
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentThread?.threadId, currentThread?.messages.length]);

  const composerSafety = useMemo(() => checkMessageSafetyWarning(composerText), [composerText]);

  if (!currentUser) {
    return (
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-10">
          <h1 className="font-display text-2xl font-bold text-[#191919]">Messages</h1>
          <p className="text-sm text-[#707070] mt-2 max-w-md mx-auto">
            Sign in to chat with buyers and sellers.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-6 px-6 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
          >
            Sign in
          </button>
        </div>

        <SlidingMarketplaceAd
          placement="messages"
          listings={listings}
          shopsById={shopsById}
          onSelectListing={onOpenListing}
          onNavigateBrowse={onBrowseDeals}
          onOpenShop={onOpenShop}
          onOpenCare={onOpenCare}
          onOpenOrders={onOpenOrders}
          className="mt-6 text-left"
        />
      </div>
    );
  }

  const handleTextChange = (val: string) => {
    setComposerText(val);
    if (!currentThread) return;
    onTyping(currentThread.threadId, currentThread.counterpartyId, val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      onTyping(currentThread.threadId, currentThread.counterpartyId, false);
    }, 1500);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentThread || !composerText.trim()) return;
    if (composerSafety.shouldBlockOnSend) {
      setError(composerSafety.reasons[0] || 'Message blocked by Spam & Scam Protection.');
      return;
    }
    setSending(true);
    setError(null);
    onTyping(currentThread.threadId, currentThread.counterpartyId, false);
    const res = await onSendMessage({
      listingId: currentThread.listingId,
      recipientId: currentThread.counterpartyId,
      body: composerText.trim(),
    });
    setSending(false);
    if (res.ok) {
      setComposerText('');
      if (res.threadId) onSelectThread(res.threadId);
    } else {
      setError(res.error || 'Could not send message.');
    }
  };

  const counterpartyContact = currentThread ? peerContacts[currentThread.counterpartyId] : undefined;
  const matchingOrder = currentThread
    ? orders.find(
        (o) =>
          o.items.some((i) => i.listingId === currentThread.listingId) &&
          (o.buyerId === currentThread.counterpartyId ||
            o.items.some((i) => i.sellerId === currentThread.counterpartyId))
      ) ||
      orders.find(
        (o) =>
          o.buyerId === currentThread.counterpartyId ||
          o.items.some((i) => i.sellerId === currentThread.counterpartyId)
      )
    : undefined;
  const resolvedPhone =
    counterpartyContact?.phone ||
    (currentListing && currentListing.sellerId === currentThread?.counterpartyId
      ? currentListing.sellerPhone
      : matchingOrder?.buyerId === currentThread?.counterpartyId
      ? matchingOrder?.buyerPhone
      : matchingOrder?.items.find((i) => i.sellerId === currentThread?.counterpartyId)?.sellerPhone) ||
    '';
  const resolvedWhatsapp =
    counterpartyContact?.whatsapp ||
    (currentListing && currentListing.sellerId === currentThread?.counterpartyId
      ? currentListing.sellerWhatsapp || currentListing.sellerPhone
      : matchingOrder?.buyerId === currentThread?.counterpartyId
      ? matchingOrder?.buyerWhatsapp || matchingOrder?.buyerPhone
      : matchingOrder?.items.find((i) => i.sellerId === currentThread?.counterpartyId)
          ?.sellerWhatsapp) ||
    resolvedPhone;

  const counterpartyTel = buildTelHref(resolvedPhone);
  const counterpartyWa = currentThread
    ? buildWhatsappHref(
        resolvedWhatsapp,
        `Hi ${currentThread.counterpartyName}, regarding "${currentThread.listingTitle}" on ecom.`
      )
    : null;

  return (
    <div className="max-w-[1360px] mx-auto px-3 sm:px-6 py-5 sm:py-8">
      <div className="mb-4 sm:mb-5">
        <h1 className="font-display text-2xl font-bold text-[#191919]">Messages</h1>
        <p className="text-sm text-[#707070]">
          Chat, call, or WhatsApp to set up pickup or delivery.
        </p>
      </div>

      <div className="bg-white border border-[#e5e5e5] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100dvh-11rem)] min-h-[460px] md:h-[620px]">
        <aside
          className={`${
            mobileShowThread && currentThread ? 'hidden md:block' : 'block'
          } md:col-span-4 border-b md:border-b-0 md:border-r border-[#e5e5e5] overflow-y-auto h-full min-w-0`}
        >
          {threads.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No messages yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {threads.map((t) => {
                const isActive = currentThread?.threadId === t.threadId;
                return (
                  <button
                    key={t.threadId}
                    type="button"
                    onClick={() => {
                      onSelectThread(t.threadId);
                      setMobileShowThread(true);
                    }}
                    className={`w-full p-4 text-left flex items-start gap-3 transition-colors ${
                      isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="w-12 h-10 rounded-md overflow-hidden bg-slate-100 shrink-0">
                      <ListingVisual src={t.listingImage} alt={t.listingTitle} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {t.counterpartyName}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {formatRelativeTime(t.lastMessage.createdAt)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {t.listingTitle}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <p className="text-xs text-slate-600 truncate">{t.lastMessage.body}</p>
                        {t.unreadCount > 0 && (
                          <span className="font-mono text-[11px] font-bold text-blue-700 shrink-0">
                            {t.unreadCount} new
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <div
          className={`${
            mobileShowThread && currentThread ? 'flex' : 'hidden md:flex'
          } md:col-span-8 flex-col h-full min-h-0 min-w-0`}
        >
          {!currentThread ? (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              Select a chat.
            </div>
          ) : (
            <>
              <div className="px-3 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    className="md:hidden p-1.5 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg shrink-0"
                    aria-label="Back to chats"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div className="w-10 h-8 sm:w-11 sm:h-9 rounded overflow-hidden bg-slate-200 shrink-0">
                    <ListingVisual
                      src={currentThread.listingImage}
                      alt={currentThread.listingTitle}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {currentThread.counterpartyName}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {currentThread.listingTitle}
                      {currentListing && (
                        <span className="ml-1.5 font-mono text-slate-700">
                          · {formatCurrency(currentListing.buyItNowPrice ?? currentListing.currentBid)}
                        </span>
                      )}
                      {(currentListing?.pickupCity || currentListing?.location) && (
                        <span className="ml-1.5 text-slate-500">
                          · {currentListing.pickupCity || currentListing.location}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                  {matchingOrder && onOpenOrders && (
                    <button
                      type="button"
                      onClick={onOpenOrders}
                      className="px-2.5 py-1.5 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md text-xs font-semibold text-blue-800 whitespace-nowrap"
                    >
                      Order #{matchingOrder.id}
                    </button>
                  )}
                  {counterpartyTel && (
                    <a
                      href={counterpartyTel}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Call
                    </a>
                  )}
                  {counterpartyWa && (
                    <a
                      href={counterpartyWa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-md text-xs font-semibold text-white"
                    >
                      WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenListing(currentThread.listingId)}
                    className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 ml-1"
                  >
                    View item
                  </button>
                  {onReportChat && (
                    <button
                      type="button"
                      onClick={() => {
                        setReportOpen((v) => !v);
                        setReportFeedback(null);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-red-700 border border-slate-200 rounded bg-white"
                      title="Report scam or spam"
                    >
                      <Flag className="w-3 h-3" />
                      <span>Report</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="px-4 py-2 bg-emerald-50/70 border-b border-emerald-100 flex items-center gap-2 text-[11px] text-emerald-900 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>
                  Scam Shield: Keep payments inside ecom Escrow. Never share your 4-digit Handover PIN before collecting your item.
                </span>
              </div>

              {reportOpen && onReportChat && (
                <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 space-y-2 shrink-0">
                  <div className="text-xs font-bold text-slate-900">Report this chat to Safety Team</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value as ScamReportReason)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
                    >
                      <option value="off_platform_payment">Asked for off-platform payment</option>
                      <option value="pin_harvesting">Asked for 4-digit Handover PIN early</option>
                      <option value="phishing_link">Sent suspicious or phishing link</option>
                      <option value="spam_or_flood">Spam / abusive messages</option>
                      <option value="other">Other scam concern</option>
                    </select>
                    <input
                      type="text"
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder="Brief details (optional)..."
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
                    />
                  </div>
                  {reportFeedback && <p className="text-xs font-medium text-emerald-800">{reportFeedback}</p>}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReportOpen(false)}
                      className="px-2.5 py-1 text-xs text-slate-600"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={reportBusy}
                      onClick={async () => {
                        setReportBusy(true);
                        const res = await onReportChat({
                          targetId: currentThread.threadId,
                          reason: reportReason,
                          details: reportDetails,
                        });
                        setReportBusy(false);
                        if (res.ok) {
                          setReportFeedback('Chat reported. Our safety team will review it promptly.');
                          setReportDetails('');
                        } else {
                          setReportFeedback(res.error || 'Could not submit report.');
                        }
                      }}
                      className="px-3 py-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold rounded"
                    >
                      {reportBusy ? 'Reporting...' : 'Send Report'}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3 bg-white">
                {currentThread.messages.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-10">
                    Send a message to {currentThread.counterpartyName}.
                  </div>
                ) : (
                  currentThread.messages.map((m) => {
                    const isMine = m.senderId === currentUser.id;
                    const msgWarning = !isMine ? checkMessageSafetyWarning(m.body) : null;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[82%] sm:max-w-[78%] rounded-xl px-3.5 sm:px-4 py-2 sm:py-2.5 text-sm leading-relaxed break-words ${
                            isMine ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-900'
                          }`}
                        >
                          {m.body}
                        </div>
                        {msgWarning?.hasWarning && (
                          <div className="mt-1 px-2 py-1 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 max-w-[82%]">
                            {msgWarning.reasons[0]}
                          </div>
                        )}
                        <span className="text-[11px] text-slate-400 mt-1 px-1">
                          {isMine ? 'You' : m.senderName} · {formatRelativeTime(m.createdAt)}
                        </span>
                      </div>
                    );
                  })
                )}

                {typingMap[currentThread.threadId] && (
                  <div className="text-xs text-slate-500 italic">
                    {typingMap[currentThread.threadId]} is typing...
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSend} className="p-3 sm:p-4 border-t border-slate-200 bg-slate-50 space-y-2 shrink-0">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {QUICK_REPLIES.map((qr) => (
                    <button
                      key={qr}
                      type="button"
                      onClick={() => handleTextChange(qr)}
                      className="px-2.5 py-1 bg-white border border-slate-200 hover:border-blue-600 hover:text-blue-700 rounded-md text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0"
                    >
                      {qr}
                    </button>
                  ))}
                </div>
                {composerSafety.hasWarning && (
                  <div className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{composerSafety.reasons[0]}</span>
                  </div>
                )}
                {error && <p className="text-xs text-red-600">{error}</p>}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder={`Message ${currentThread.counterpartyName}...`}
                    value={composerText}
                    onChange={(e) => handleTextChange(e.target.value)}
                    className="flex-1 min-w-0 px-3.5 py-2.5 bg-white border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !composerText.trim() || composerSafety.shouldBlockOnSend}
                    className="px-5 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-50 text-white text-sm font-semibold rounded-full transition-colors shrink-0"
                  >
                    Send
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      <SlidingMarketplaceAd
        placement="messages"
        listings={listings}
        shopsById={shopsById}
        onSelectListing={onOpenListing}
        onNavigateBrowse={onBrowseDeals}
        onOpenShop={onOpenShop}
        onOpenCare={onOpenCare}
        onOpenOrders={onOpenOrders}
        className="mt-6"
      />
    </div>
  );
}
