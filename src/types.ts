export type CategoryId =
  | 'all'
  | 'electronics'
  | 'phones'
  | 'computing'
  | 'cameras'
  | 'watches'
  | 'bags'
  | 'furniture'
  | 'instruments'
  | 'books'
  | 'kids'
  | 'sports'
  | 'tools'
  | 'motors'
  | 'collectibles'
  | 'beauty';

export type ListingFormat = 'auction' | 'buy_it_now' | 'both';

export type DeliveryMethod =
  | 'pickup_station'
  | 'door_delivery'
  | 'pickup'
  | 'courier'
  | 'delivery';

export type NotificationChannel = 'both' | 'email' | 'phone';

export type PaymentOptionType = 'mpesa' | 'pay_on_delivery' | 'card';

export interface PickupStation {
  id: string;
  name: string;
  city: string;
  county: string;
  address: string;
  landmark?: string;
  hours: string;
  fee: number;
  eta: string;
  agentCode?: string;
  stationCode?: string;
  countyCode?: string;
  paybillOrTill?: string;
  paymentDesk?: string;
}

export type ItemCondition =
  | 'New'
  | 'Open box'
  | 'Certified Refurbished'
  | 'Pre-owned'
  | 'Vintage';

export type ListingStatus = 'active' | 'ended' | 'sold' | 'suspended';

export type AppMode = 'buyer' | 'seller';

export type EscrowStatus = 'HELD_IN_ESCROW' | 'RELEASED_TO_SELLER' | 'REFUNDED';

export interface ProductIdentifiers {
  upc?: string;
  ean?: string;
  isbn?: string;
  mpn?: string;
}

export interface ListingChoiceGroup {
  name: string;
  options: string[];
}

export interface PriceGuide {
  category: Exclude<CategoryId, 'all'>;
  fastSale: number;
  marketAvg: number;
  topValue: number;
  sampleCount: number;
  isLiveMarket: boolean;
}

export interface PaginatedListingsResponse {
  listings: Listing[];
  matchedShops?: UserPublic[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
  categoryCounts: Record<string, number>;
  sort?: string;
  relaxedMatch?: boolean;
  didYouMean?: string;
  serverTime: number;
}

export interface StoreCategory {
  id: string;
  name: string;
  description?: string;
  sortOrder: number;
}

export type StorePromotionType = 'markdown' | 'coupon' | 'multibuy' | 'order_threshold';
export type StorePromotionScope = 'all' | 'category' | 'store_category' | 'selected';

export interface StorePromotion {
  id: string;
  type: StorePromotionType;
  title: string;
  code?: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minSpend?: number;
  minQty?: number;
  maxDiscount?: number;
  targetScope: StorePromotionScope;
  targetCategory?: Exclude<CategoryId, 'all'>;
  targetStoreCategoryId?: string;
  targetListingIds?: string[];
  startsAt?: number;
  endsAt?: number;
  active: boolean;
  usageCount: number;
  createdAt: number;
}

export interface StorefrontCampaign {
  id: string;
  title: string;
  message: string;
  promoCode?: string;
  featuredListingId?: string;
  sentToFollowersCount: number;
  createdAt: number;
}

export type StorefrontLayoutTheme =
  | 'classic_grid'
  | 'editorial_showcase'
  | 'boutique_minimal';

export interface ShopProfile {
  shopName: string;
  shopSlug?: string;
  shopTagline?: string;
  shopBio?: string;
  primaryCategory?: Exclude<CategoryId, 'all'> | 'multi';
  shopPhone?: string;
  shopWhatsapp?: string;
  shopEmail?: string;
  shopAddress?: string;
  pickupStationId?: string;
  returnPolicy?: string;
  businessHours?: string;
  bannerUrl?: string;
  bannerPreset?: string;
  logoUrl?: string;
  accentColor?: string;
  heroHeadline?: string;
  heroSubtitle?: string;
  announcementBar?: string;
  layoutTheme?: StorefrontLayoutTheme;
  storeCategories?: StoreCategory[];
  featuredListingIds?: string[];
  featuredSectionTitle?: string;
  sectionOrder?: ('featured' | 'promotions' | 'categories' | 'catalog')[];
  promotions?: StorePromotion[];
  campaigns?: StorefrontCampaign[];
  followerCount?: number;
  updatedAt?: number;
}

export interface SellerBankAccountMasked {
  bankName: string;
  bankCountry: string;
  currency: 'KES' | 'USD';
  accountHolderName: string;
  accountLast4: string;
  branchOrSwiftCode?: string;
  accountType?: 'checking' | 'savings' | 'business';
  updatedAt: number;
}

export interface BankWithdrawal {
  id: string;
  sellerId: string;
  bankName: string;
  accountLast4: string;
  accountHolderName: string;
  branchOrSwiftCode?: string;
  amount: number;
  currency: 'KES' | 'USD';
  marketplaceFeesSettled: number;
  referenceCode: string;
  status: 'processing' | 'settled';
  createdAt: number;
  settledAt?: number;
}

export interface UserPublic {
  id: string;
  username: string;
  displayName: string;
  email: string;
  phone: string;
  whatsapp: string;
  avatarInitials: string;
  location: string;
  availablePayoutBalance: number;
  totalWithdrawnToBank: number;
  shopProfile?: ShopProfile;
  bankAccountMasked?: SellerBankAccountMasked;
  feedbackScore: number;
  positivePercent: number;
  itemsSold: number;
  memberSince: string;
  firebaseUid?: string;
  emailNotificationsEnabled?: boolean;
  phoneNotificationsEnabled?: boolean;
  pushNotificationsEnabled?: boolean;
  notificationChannel?: NotificationChannel;
  termsAcceptedVersion?: string;
  termsAcceptedAt?: number;
  role?: 'user' | 'admin';
  appOpenCount?: number;
  lastOpenedAt?: number;
  lastLoginAt?: number;
  lastSeenAt?: number;
}

export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: PushSubscriptionKeys;
}

export interface StoredPushSubscription extends PushSubscriptionPayload {
  id: string;
  userId: string;
  firebaseUid?: string;
  userAgent?: string;
  createdAt: number;
  updatedAt: number;
}

export interface BidEntry {
  id: string;
  listingId: string;
  bidderId: string;
  bidderName: string;
  amount: number;
  isAutoBid: boolean;
  createdAt: number;
}

export interface OfferEntry {
  id: string;
  listingId: string;
  listingTitle: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  amount: number;
  counterAmount?: number;
  note: string;
  status: 'pending' | 'accepted' | 'declined' | 'countered';
  acceptedOrderRequestId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Listing {
  id: string;
  itemCode?: string;
  title: string;
  subtitle: string;
  description: string;
  category: Exclude<CategoryId, 'all'>;
  condition: ItemCondition;
  format: ListingFormat;
  acceptsOffers: boolean;
  allowsLocalPickup: boolean;
  deliveryMethods?: DeliveryMethod[];
  pickupCity?: string;
  startingBid: number;
  currentBid: number;
  buyItNowPrice?: number;
  bidCount: number;
  highBidderId?: string;
  highBidderName?: string;
  stock: number;
  soldCount: number;
  shippingCost: number;
  shippingService: string;
  returnsPolicy: string;
  location: string;
  sellerId: string;
  sellerFirebaseUid?: string;
  sellerName: string;
  sellerShopName?: string;
  sellerShopTagline?: string;
  sellerPhone: string;
  sellerWhatsapp: string;
  sellerEmail?: string;
  sellerFeedbackPercent: number;
  sellerFeedbackCount: number;
  images: string[];
  videoUrl?: string;
  identifiers?: ProductIdentifiers;
  choices?: ListingChoiceGroup[];
  specifics: Record<string, string>;
  storeCategoryId?: string;
  isPromoted?: boolean;
  promotedAdRate?: number;
  cassiniScore?: number;
  watcherIds: string[];
  viewerCount?: number;
  endsAt: number;
  createdAt: number;
  status: ListingStatus;
  bids: BidEntry[];
}

export interface PickupSchedule {
  scheduledDate: string;
  timeWindow: string;
  meetupLocation: string;
  notes: string;
  proposedById: string;
  proposedByName: string;
  updatedAt: number;
}

export type OrderRequestStatus = 'pending' | 'available' | 'unavailable' | 'paid' | 'cancelled';

export interface OrderRequest {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  unitPrice: number;
  quantity: number;
  selectedChoices?: Record<string, string>;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  sellerId: string;
  sellerName: string;
  status: OrderRequestStatus;
  sellerNote?: string;
  orderId?: string;
  createdAt: number;
  updatedAt: number;
}

export type LogisticsMilestone =
  | 'At Drop-off Station'
  | 'In Transit'
  | 'Ready at Pick-up Station';

export interface DispatchInfo {
  carrierOrRider: string;
  riderPhone: string;
  dispatchNote: string;
  dispatchedAt: number;
  dropOffStationId?: string;
  dropOffStationCode?: string;
  dropOffStationName?: string;
  dropOffStationAddress?: string;
  packedPhotoUrl?: string;
  receiptPhotoUrl?: string;
  courierReceiptRef?: string;
  waybillBarcode?: string;
  logisticsMode?: 'partner_api' | 'agent_dropoff';
  logisticsMilestone?: LogisticsMilestone;
}

export interface OrderItem {
  listingId: string;
  title: string;
  image: string;
  quantity: number;
  unitPrice: number;
  shippingCost: number;
  selectedChoices?: Record<string, string>;
  sellerId: string;
  sellerFirebaseUid?: string;
  sellerName: string;
  sellerPhone: string;
  sellerWhatsapp: string;
}

export type OrderStatus =
  | 'Order Placed'
  | 'Confirmed & Packed'
  | 'Dropped at Station'
  | 'At Drop-off Station'
  | 'In Transit'
  | 'Shipped to Hub'
  | 'Ready at Pick-up Station'
  | 'Ready at Pickup Station'
  | 'Out for Delivery'
  | 'Delivered · Paid'
  | 'Cancelled · Refunded'
  | 'Held safely'
  | 'Ready for Pickup'
  | 'Sent by Courier';

export type OrderPaymentStatus = 'PENDING_PIN' | 'PAID_ESCROW' | 'FAILED';

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: number;
  actorRole: 'buyer' | 'seller' | 'system';
  note?: string;
}

export interface Order {
  id: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  buyerWhatsapp: string;
  items: OrderItem[];
  subtotal: number;
  discountTotal?: number;
  appliedPromoCodes?: string[];
  shippingTotal: number;
  taxTotal: number;
  total: number;
  escrowStatus: EscrowStatus;
  escrowHeldAmount: number;
  tollFeeRate: number;
  tollFeeAmount: number;
  sellerNetPayout: number;
  escrowReleasedAt?: number;
  paymentSettledAt?: number;
  fulfillmentMethod: DeliveryMethod | 'shipping';
  pickupStationId?: string;
  pickupStationName?: string;
  pickupStationAddress?: string;
  pickupCode?: string;
  paymentLocation?: string;
  deliveryEta?: string;
  deliverySecurityCode?: string;
  paymentType?: PaymentOptionType;
  paymentStatus?: OrderPaymentStatus;
  mpesaReceipt?: string;
  checkoutRequestId?: string;
  upfrontDeliveryFeePaid?: number;
  remainingDueOnDelivery?: number;
  podBalanceConfirmed?: boolean;
  podBalanceReceipt?: string;
  deliveryPinLocked?: boolean;
  ownershipTransferredAt?: number;
  ownershipRecordId?: string;
  sellerFirebaseUid?: string;
  notificationChannel?: NotificationChannel;
  pickupSchedule?: PickupSchedule;
  shippingAddress: {
    fullName: string;
    street: string;
    city: string;
    state: string;
    postalCode: string;
    phone?: string;
    notes?: string;
  };
  paymentMethod: string;
  status: OrderStatus;
  statusHistory?: OrderStatusEvent[];
  trackingNumber: string;
  dispatchInfo?: DispatchInfo;
  feedbackLeftByListing: Record<string, boolean>;
  createdAt: number;
}

export interface OwnershipRecord {
  id: string;
  orderId: string;
  listingId: string;
  itemTitle: string;
  itemImage: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  sellerId: string;
  sellerName: string;
  pricePaid: number;
  pickupStationName?: string;
  verifiedAt: number;
}

export interface TreasuryTransaction {
  id: string;
  orderId: string;
  listingSummary: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  grossAmount: number;
  tollFeeRate: number;
  tollFeeAmount: number;
  sellerNetPayout: number;
  createdAt: number;
}

export interface DigitalTreasuryState {
  balance: number;
  escrowHeldTotal: number;
  totalReleasedToSellers: number;
  tollFeeRate: number;
  transactions: TreasuryTransaction[];
}

export interface ChatMessage {
  id: string;
  threadId: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  recipientName: string;
  body: string;
  offerAmount?: number;
  read: boolean;
  createdAt: number;
}

export interface FeedbackEntry {
  id: string;
  sellerId: string;
  buyerId: string;
  buyerName: string;
  listingId: string;
  listingTitle: string;
  rating: 'positive' | 'neutral' | 'negative';
  comment: string;
  createdAt: number;
}

export interface CartItem {
  listingId: string;
  quantity: number;
  selectedChoices?: Record<string, string>;
}

export interface PeerContactInfo {
  phone: string;
  whatsapp: string;
  location: string;
}

export type MpesaPaymentStatus = 'awaiting_pin' | 'completed' | 'failed' | 'cancelled';

export interface MpesaPaymentAttempt {
  id: string;
  userId: string;
  purpose: 'order' | 'pod_balance';
  phone: string;
  amount: number;
  status: MpesaPaymentStatus;
  mode: 'daraja_live' | 'sandbox_pin_prompt';
  merchantRequestId: string;
  checkoutRequestId: string;
  mpesaReceiptNumber?: string;
  resultDesc?: string;
  orderId?: string;
  createdAt: number;
  updatedAt: number;
}

export type SupportTicketCategory =
  | 'order_delivery'
  | 'payment_mpesa'
  | 'pickup_station'
  | 'item_dispute'
  | 'account_security'
  | 'general';

export interface SupportTicket {
  id: string;
  userId?: string;
  name: string;
  email: string;
  phone?: string;
  orderId?: string;
  category: SupportTicketCategory;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  careEmail: string;
  createdAt: number;
  updatedAt: number;
}

export type EmailNotificationEventType =
  | 'signup_welcome'
  | 'order_confirmed'
  | 'order_dispatched'
  | 'delivery_released'
  | 'mpesa_receipt'
  | 'order_request_available'
  | 'pod_pin_unlocked'
  | 'handover_verified'
  | 'payout_withdrawal'
  | 'support_ticket'
  | 'developer_reminder'
  | 'test';

export interface EmailNotificationLogEntry {
  id: string;
  userId: string;
  channel?: 'email' | 'phone';
  to: string;
  subject: string;
  messagePreview?: string;
  event: EmailNotificationEventType;
  status: 'sent' | 'queued_unconfigured' | 'failed';
  provider: 'smtp' | 'resend' | 'africastalking' | 'twilio' | 'none';
  detail: string;
  createdAt: number;
}

export interface LiveNotification {
  id: string;
  type:
    | 'bid'
    | 'outbid'
    | 'won'
    | 'offer'
    | 'order'
    | 'request'
    | 'message'
    | 'inventory'
    | 'escrow'
    | 'payout'
    | 'mpesa'
    | 'support'
    | 'safety'
    | 'reminder';
  title: string;
  body: string;
  listingId?: string;
  createdAt: number;
}

export type ScamReportReason =
  | 'off_platform_payment'
  | 'phishing_link'
  | 'pin_harvesting'
  | 'counterfeit_or_fake'
  | 'spam_or_flood'
  | 'suspicious_pricing'
  | 'other';

export type ScamReportStatus = 'open' | 'resolved' | 'dismissed';

export interface ScamReport {
  id: string;
  reporterId: string;
  reporterUid?: string;
  reporterName: string;
  reporterEmail: string;
  targetType: 'listing' | 'message' | 'user';
  targetId: string;
  targetTitle?: string;
  targetSellerId?: string;
  targetSellerName?: string;
  reason: ScamReportReason;
  details: string;
  status: ScamReportStatus;
  actionTaken?: string;
  reviewedBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SecurityEventEntry {
  id: string;
  userId?: string;
  userEmail?: string;
  kind: 'listing' | 'message' | 'offer' | 'ticket' | 'auth' | 'handover';
  severity: 'low' | 'medium' | 'high';
  blocked: boolean;
  reasons: string[];
  excerpt: string;
  createdAt: number;
}

export interface UserReminderMessage {
  id: string;
  userId: string;
  userUid?: string;
  userEmail: string;
  userName: string;
  title: string;
  message: string;
  channel: NotificationChannel;
  sentBy: string;
  emailStatus?: EmailNotificationLogEntry['status'];
  smsStatus?: EmailNotificationLogEntry['status'];
  readAt?: number;
  createdAt: number;
}

export interface LiveClientSession {
  socketId: string;
  isLoggedIn: boolean;
  userId?: string;
  displayName: string;
  email?: string;
  phone?: string;
  location?: string;
  appOpenCount?: number;
  deviceLabel: string;
  viewingListingId?: string;
  connectedAt: number;
  lastActivityAt: number;
}

export interface DeveloperUserRecord extends UserPublic {
  appOpenCount: number;
  lastOpenedAt?: number;
  lastLoginAt?: number;
  lastSeenAt?: number;
  ordersCount: number;
  listingsCount: number;
  totalSpent: number;
  isOnline: boolean;
  activeSocketsCount: number;
}

export interface DeveloperOverviewSnapshot {
  generatedAt: number;
  careEmail: string;
  database: {
    engine: string;
    storePath: string;
    firebaseDatabaseId: string;
    totalUsers: number;
    totalAppOpens: number;
    liveConnections: number;
    liveLoggedInUsers: number;
    liveGuestVisitors: number;
    totalRemindersSent: number;
    totalListings: number;
    activeListings: number;
    soldListings: number;
    suspendedListings: number;
    totalOrders: number;
    ordersInEscrow: number;
    ordersReleased: number;
    ordersRefunded: number;
    totalMessages: number;
    totalOffers: number;
    totalSupportTickets: number;
    openScamReports: number;
    blockedSecurityEvents: number;
    stationsCount: number;
    countiesCount: number;
  };
  treasury: DigitalTreasuryState;
  topStations: {
    stationId: string;
    stationName: string;
    county: string;
    ordersCount: number;
    volume: number;
  }[];
  liveClients: LiveClientSession[];
  users: DeveloperUserRecord[];
  listings: {
    id: string;
    itemCode?: string;
    title: string;
    category: Exclude<CategoryId, 'all'>;
    price: number;
    stock: number;
    soldCount: number;
    status: ListingStatus;
    sellerId: string;
    sellerName: string;
    location: string;
    createdAt: number;
  }[];
  recentOrders: {
    id: string;
    buyerId: string;
    buyerName: string;
    sellerName: string;
    total: number;
    tollFeeAmount: number;
    tollFeeRate: number;
    paymentType?: PaymentOptionType;
    paymentStatus?: OrderPaymentStatus;
    escrowStatus: EscrowStatus;
    status: OrderStatus;
    pickupStationName?: string;
    dropOffStationName?: string;
    createdAt: number;
  }[];
  scamReports: ScamReport[];
  securityEvents: SecurityEventEntry[];
  recentReminders: UserReminderMessage[];
  recentNotifications: EmailNotificationLogEntry[];
  recentTickets: SupportTicket[];
}

export type WsServerEvent =
  | {
      type: 'sync:init';
      payload: {
        listings: Listing[];
        totalActiveCount?: number;
        categoryCounts?: Record<string, number>;
        onlineCount: number;
        treasury: DigitalTreasuryState;
        viewerCounts: Record<string, number>;
        serverTime: number;
        resetAt?: number;
        buildId?: string;
      };
    }
  | { type: 'presence:update'; payload: { onlineCount: number } }
  | { type: 'listing:viewers'; payload: { listingId: string; viewerCount: number } }
  | { type: 'listing:created'; payload: { listing: Listing; categoryCounts?: Record<string, number> } }
  | { type: 'listing:updated'; payload: { listing: Listing; categoryCounts?: Record<string, number> } }
  | { type: 'listing:deleted'; payload: { listingId: string; categoryCounts?: Record<string, number> } }
  | {
      type: 'bid:placed';
      payload: {
        listing: Listing;
        newBid: BidEntry;
        outbidUserId?: string;
        previousHighBidAmount?: number;
      };
    }
  | { type: 'auction:ended'; payload: { listing: Listing; categoryCounts?: Record<string, number> } }
  | { type: 'offer:created'; payload: { offer: OfferEntry } }
  | { type: 'offer:updated'; payload: { offer: OfferEntry } }
  | { type: 'order_request:created'; payload: { request: OrderRequest } }
  | { type: 'order_request:updated'; payload: { request: OrderRequest } }
  | { type: 'order:created'; payload: { order: Order } }
  | { type: 'order:updated'; payload: { order: Order; ownershipRecord?: OwnershipRecord } }
  | { type: 'treasury:updated'; payload: { treasury: DigitalTreasuryState } }
  | {
      type: 'payout:updated';
      payload: {
        userId: string;
        availablePayoutBalance: number;
        totalWithdrawnToBank: number;
        bankAccountMasked?: SellerBankAccountMasked;
        withdrawal?: BankWithdrawal;
      };
    }
  | { type: 'shop:updated'; payload: { sellerId: string; shopProfile: ShopProfile } }
  | {
      type: 'storefront:follow_updated';
      payload: { sellerId: string; followerCount: number; actorId: string; isFollowing: boolean };
    }
  | {
      type: 'storefront:campaign_sent';
      payload: { sellerId: string; shopName: string; campaign: StorefrontCampaign };
    }
  | { type: 'message:new'; payload: { message: ChatMessage } }
  | {
      type: 'typing:update';
      payload: { threadId: string; userId: string; userName: string; isTyping: boolean };
    }
  | { type: 'mpesa:payment_updated'; payload: { payment: MpesaPaymentAttempt; order?: Order } }
  | { type: 'email:notification_sent'; payload: { entry: EmailNotificationLogEntry } }
  | {
      type: 'feedback:added';
      payload: {
        feedback: FeedbackEntry;
        sellerId: string;
        feedbackScore: number;
        positivePercent: number;
      };
    }
  | { type: 'developer:reminder'; payload: { reminder: UserReminderMessage } }
  | { type: 'app:reset'; payload: { resetAt: number } };
