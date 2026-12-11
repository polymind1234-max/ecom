import {
  AlertTriangle,
  Banknote,
  Bell,
  BellOff,
  Building2,
  Check,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Square,
  Store,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BANK_DIRECTORY,
  CATEGORIES,
  CONDITION_GUIDE,
  DELIVERY_METHOD_LABELS,
  HONESTY_NOTE_CHIPS,
  PICKUP_STATIONS,
  VALID_CATEGORY_IDS,
  buildTelHref,
  buildWhatsappHref,
  calcFeeBreakdown,
  copyTextToClipboard,
  formatCurrency,
  formatDeliverySummary,
  formatRelativeTime,
  formatTollFeePercent,
  getStationCodes,
} from '../utils/format';
import {
  createStationShipment,
  isPartnerLogisticsApiConfigured,
  syncStationTracking,
} from '../services/integrations';
import { EcomLogo } from './EcomLogo';
import { ListingVisual } from './ListingVisual';
import { MarketplaceAd, SlidingMarketplaceAd } from './MarketplaceAd';
import type {
  BankWithdrawal,
  CategoryId,
  DeliveryMethod,
  ItemCondition,
  Listing,
  ListingChoiceGroup,
  LogisticsMilestone,
  Order,
  OrderRequest,
  OwnershipRecord,
  PriceGuide,
  ShopProfile,
  UserPublic,
} from '../types';
import type { SellerTab } from './Header';

interface SellPageProps {
  activeTab: SellerTab;
  onTabChange: (tab: SellerTab) => void;
  currentUser: UserPublic | null;
  listings: Listing[];
  shopsById?: Record<string, UserPublic>;
  orders: Order[];
  orderRequests: OrderRequest[];
  bankWithdrawals?: BankWithdrawal[];
  duplicateSource?: Listing | null;
  onClearDuplicate?: () => void;
  onRequireAuth: () => void;
  onBrowseDeals?: (options?: { category?: CategoryId; format?: 'all' | 'auction' | 'buy_it_now' }) => void;
  onOpenCare?: (tab?: 'contact' | 'track' | 'faq') => void;
  onSaveShopProfile?: (
    profile: Partial<ShopProfile>
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveBankAccount?: (payload: {
    bankName: string;
    accountHolderName: string;
    accountNumber: string;
    branchOrSwiftCode?: string;
    accountType?: 'checking' | 'savings' | 'business';
    bankCountry?: string;
    currency?: 'KES' | 'USD';
  }) => Promise<{ ok: boolean; error?: string }>;
  onWithdrawToBank?: (
    amount: number
  ) => Promise<{ ok: boolean; withdrawal?: BankWithdrawal; error?: string }>;
  onViewPublicShop?: (sellerId: string) => void;
  onPublishListing: (
    payload: Record<string, unknown>
  ) => Promise<{ ok: boolean; listing?: Listing; error?: string }>;
  onUploadMedia: (
    blob: Blob,
    filename?: string
  ) => Promise<{ ok: boolean; url?: string; kind?: 'image' | 'video'; error?: string }>;
  onUploadOrderProof?: (
    blob: Blob,
    filename?: string
  ) => Promise<{ ok: boolean; url?: string; kind?: 'image' | 'video'; error?: string }>;
  onUpdateInventory: (
    listingId: string,
    payload: {
      stock?: number;
      buyItNowPrice?: number;
      status?: 'active' | 'ended';
      relist?: boolean;
      durationHours?: number;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateListingFull?: (
    listingId: string,
    payload: Record<string, unknown>
  ) => Promise<{ ok: boolean; listing?: Listing; error?: string }>;
  onBulkUpdateListings?: (
    listingIds: string[],
    action: 'activate' | 'pause' | 'restock_plus' | 'discount_percent',
    value?: number
  ) => Promise<{ ok: boolean; updated?: Listing[]; error?: string }>;
  pushEnabled?: boolean;
  onTogglePush?: () => Promise<{ ok: boolean; error?: string }>;
  onTestPush?: () => Promise<{ ok: boolean; error?: string }>;
  onDeleteListing: (listingId: string) => Promise<{ ok: boolean; error?: string }>;
  onRespondOrderRequest: (
    requestId: string,
    action: 'available' | 'unavailable',
    sellerNote?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateOrderStatus: (
    orderId: string,
    status:
      | 'Confirmed & Packed'
      | 'Dropped at Station'
      | 'At Drop-off Station'
      | 'In Transit'
      | 'Shipped to Hub'
      | 'Ready at Pick-up Station'
      | 'Ready at Pickup Station'
      | 'Out for Delivery'
      | 'Ready for Pickup'
      | 'Sent by Courier',
    dispatchInfo?: {
      carrierOrRider?: string;
      riderPhone?: string;
      dispatchNote?: string;
      dropOffStationId?: string;
      dropOffStationCode?: string;
      packedPhotoUrl?: string;
      receiptPhotoUrl?: string;
      courierReceiptRef?: string;
      waybillBarcode?: string;
      logisticsMode?: 'partner_api' | 'agent_dropoff';
      logisticsMilestone?: LogisticsMilestone;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onVerifyHandover?: (
    orderCode: string,
    pin: string
  ) => Promise<{ ok: boolean; order?: Order; ownershipRecord?: OwnershipRecord; error?: string }>;
  onRefundOrder: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
  onDuplicateListing: (listing: Listing) => void;
  onOpenChatForListing: (listingId: string, recipientId: string) => void;
  onListingCreated: (listingId: string) => void;
  onSelectListing: (listingId: string) => void;
}

function ShopQrMatrix({ value }: { value: string }) {
  const size = 21;
  const cells = useMemo(() => {
    const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    const paintFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };
    paintFinder(0, 0);
    paintFinder(0, size - 7);
    paintFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i += 1) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    const inReserved = (r: number, c: number) =>
      (r < 8 && c < 8) ||
      (r < 8 && c >= size - 8) ||
      (r >= size - 8 && c < 8) ||
      r === 6 ||
      c === 6;

    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (inReserved(r, c)) continue;
        hash ^= (r * 31 + c * 17 + value.length) & 0xff;
        hash = Math.imul(hash, 16777619);
        grid[r][c] = ((hash >>> 3) & 1) === 1;
      }
    }
    return grid;
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${size + 2} ${size + 2}`}
      className="w-44 h-44 bg-white border border-[#e5e5e5] rounded-xl p-2 mx-auto"
      role="img"
      aria-label={`Share QR for ${value}`}
    >
      <rect width={size + 2} height={size + 2} fill="#ffffff" />
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c + 1} y={r + 1} width={1} height={1} fill="#191919" /> : null
        )
      )}
    </svg>
  );
}

const CHOICE_PRESETS: { name: string; options: string }[] = [
  { name: 'Size', options: 'S, M, L, XL' },
  { name: 'Color', options: 'Black, White, Blue' },
  { name: 'Storage', options: '128GB, 256GB, 512GB' },
  { name: 'Edition', options: 'Standard, Pro' },
];

export function SellPage({
  activeTab,
  onTabChange,
  currentUser,
  listings,
  shopsById,
  orders,
  orderRequests,
  bankWithdrawals = [],
  duplicateSource,
  onClearDuplicate,
  onRequireAuth,
  onBrowseDeals,
  onOpenCare,
  onSaveShopProfile,
  onSaveBankAccount,
  onWithdrawToBank,
  onViewPublicShop,
  onPublishListing,
  onUploadMedia,
  onUploadOrderProof,
  onUpdateInventory,
  onUpdateListingFull,
  onBulkUpdateListings,
  pushEnabled = false,
  onTogglePush,
  onTestPush,
  onDeleteListing,
  onRespondOrderRequest,
  onUpdateOrderStatus,
  onVerifyHandover,
  onRefundOrder,
  onDuplicateListing,
  onOpenChatForListing,
  onListingCreated,
  onSelectListing,
}: SellPageProps) {
  const [format, setFormat] = useState<'buy_it_now' | 'auction'>(
    duplicateSource?.format === 'auction' || duplicateSource?.format === 'both'
      ? 'auction'
      : 'buy_it_now'
  );
  const [title, setTitle] = useState(duplicateSource ? `${duplicateSource.title} (Copy)` : '');
  const [category, setCategory] = useState<Exclude<Listing['category'], never>>(
    duplicateSource?.category && VALID_CATEGORY_IDS.includes(duplicateSource.category)
      ? duplicateSource.category
      : 'electronics'
  );
  const [condition, setCondition] = useState<ItemCondition>(
    duplicateSource?.condition || 'Pre-owned'
  );
  const [price, setPrice] = useState(
    duplicateSource?.buyItNowPrice || duplicateSource?.startingBid
      ? String(duplicateSource.buyItNowPrice || duplicateSource.startingBid)
      : ''
  );
  const [optionalBuyItNow, setOptionalBuyItNow] = useState(
    duplicateSource?.format === 'both' && duplicateSource?.buyItNowPrice
      ? String(duplicateSource.buyItNowPrice)
      : ''
  );
  const [stock, setStock] = useState(String(duplicateSource?.stock || 1));
  const [durationHours, setDurationHours] = useState('48');
  const [acceptsOffers, setAcceptsOffers] = useState(duplicateSource?.acceptsOffers ?? true);

  const [deliveryMethods, setDeliveryMethods] = useState<DeliveryMethod[]>(
    duplicateSource?.deliveryMethods && duplicateSource.deliveryMethods.length > 0
      ? duplicateSource.deliveryMethods
      : ['pickup_station', 'door_delivery', 'pickup']
  );
  const [pickupCity, setPickupCity] = useState(
    duplicateSource?.pickupCity || currentUser?.location || ''
  );
  const [shippingCost, setShippingCost] = useState(String(duplicateSource?.shippingCost || 0));

  // Real photos & video (no mock samples)
  const [images, setImages] = useState<string[]>(
    duplicateSource?.images?.filter((img) => !img.startsWith('svg:')) || []
  );
  const [videoUrl, setVideoUrl] = useState<string>(duplicateSource?.videoUrl || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Live Camera (photo & video recording)
  const [cameraMode, setCameraMode] = useState<'off' | 'photo' | 'video'>('off');
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cameraPhotoFallbackRef = useRef<HTMLInputElement | null>(null);
  const cameraVideoFallbackRef = useRef<HTMLInputElement | null>(null);

  // Wide Choice Selection (variants like Size, Color, Storage)
  const [choiceRows, setChoiceRows] = useState<{ name: string; optionsText: string }[]>(
    duplicateSource?.choices?.map((c) => ({ name: c.name, optionsText: c.options.join(', ') })) || []
  );

  const [description, setDescription] = useState(duplicateSource?.description || '');
  const [specs, setSpecs] = useState<{ key: string; value: string }[]>(
    duplicateSource
      ? Object.entries(duplicateSource.specifics).map(([key, value]) => ({ key, value }))
      : [{ key: 'Brand', value: '' }]
  );
  const [priceGuide, setPriceGuide] = useState<PriceGuide | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // My ecom Shop profile & contacts state
  const [shopName, setShopName] = useState(
    currentUser?.shopProfile?.shopName || (currentUser ? `${currentUser.displayName}'s Shop` : '')
  );
  const [shopTagline, setShopTagline] = useState(currentUser?.shopProfile?.shopTagline || '');
  const [shopBio, setShopBio] = useState(currentUser?.shopProfile?.shopBio || '');
  const [shopPrimaryCategory, setShopPrimaryCategory] = useState<
    Exclude<CategoryId, 'all'> | 'multi'
  >(currentUser?.shopProfile?.primaryCategory || 'electronics');
  const [shopPhone, setShopPhone] = useState(
    currentUser?.shopProfile?.shopPhone || currentUser?.phone || ''
  );
  const [shopWhatsapp, setShopWhatsapp] = useState(
    currentUser?.shopProfile?.shopWhatsapp || currentUser?.whatsapp || ''
  );
  const [shopEmail, setShopEmail] = useState(
    currentUser?.shopProfile?.shopEmail || currentUser?.email || ''
  );
  const [shopAddress, setShopAddress] = useState(
    currentUser?.shopProfile?.shopAddress || currentUser?.location || ''
  );
  const [shopStationId, setShopStationId] = useState(
    currentUser?.shopProfile?.pickupStationId || PICKUP_STATIONS[0]?.id || ''
  );
  const [shopReturnPolicy, setShopReturnPolicy] = useState(
    currentUser?.shopProfile?.returnPolicy || '4-Digit PIN verified station inspection'
  );
  const [shopBusinessHours, setShopBusinessHours] = useState(
    currentUser?.shopProfile?.businessHours || 'Mon–Sat · 8:00 AM – 6:00 PM'
  );
  const [shopBusy, setShopBusy] = useState(false);
  const [shopNotice, setShopNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Real Bank Account & Payout Withdrawal state
  const [bankSelect, setBankSelect] = useState<string>(
    currentUser?.bankAccountMasked?.bankName || BANK_DIRECTORY[0].name
  );
  const [customBankName, setCustomBankName] = useState('');
  const [bankHolderName, setBankHolderName] = useState(
    currentUser?.bankAccountMasked?.accountHolderName || currentUser?.displayName || ''
  );
  const [bankAccountNum, setBankAccountNum] = useState('');
  const [bankBranchSwift, setBankBranchSwift] = useState(
    currentUser?.bankAccountMasked?.branchOrSwiftCode || ''
  );
  const [bankAccountType, setBankAccountType] = useState<'checking' | 'savings' | 'business'>(
    currentUser?.bankAccountMasked?.accountType || 'checking'
  );
  const [bankCountry, setBankCountry] = useState(
    currentUser?.bankAccountMasked?.bankCountry || 'Kenya'
  );
  const [bankCurrency, setBankCurrency] = useState<'KES' | 'USD'>(
    currentUser?.bankAccountMasked?.currency || 'KES'
  );
  const [bankBusy, setBankBusy] = useState(false);
  const [bankNotice, setBankNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawNotice, setWithdrawNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Stock/price inline drafts & search
  const [inventorySearch, setInventorySearch] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, { stock: string; price: string }>>(
    {}
  );
  const [saveNotice, setSaveNotice] = useState<Record<string, string>>({});
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);
  const [orderActionError, setOrderActionError] = useState<string | null>(null);
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [dispatchOrderId, setDispatchOrderId] = useState<string | null>(null);
  const [dispatchCarrier, setDispatchCarrier] = useState('');
  const [dispatchPhone, setDispatchPhone] = useState('');
  const [dispatchNote, setDispatchNote] = useState('');
  const [dispatchStatus, setDispatchStatus] = useState<
    | 'Confirmed & Packed'
    | 'Dropped at Station'
    | 'At Drop-off Station'
    | 'In Transit'
    | 'Shipped to Hub'
    | 'Ready at Pick-up Station'
    | 'Ready at Pickup Station'
    | 'Out for Delivery'
    | 'Ready for Pickup'
    | 'Sent by Courier'
  >('Confirmed & Packed');

  // Seller station drop-off proof drafts & per-order handover verification state
  const [dropStationDrafts, setDropStationDrafts] = useState<Record<string, string>>({});
  const [receiptRefDrafts, setReceiptRefDrafts] = useState<Record<string, string>>({});
  const [packedPhotoDrafts, setPackedPhotoDrafts] = useState<Record<string, string>>({});
  const [receiptPhotoDrafts, setReceiptPhotoDrafts] = useState<Record<string, string>>({});
  const [proofUploadingKey, setProofUploadingKey] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [handoverOrderId, setHandoverOrderId] = useState<string | null>(null);
  const [handoverPinDrafts, setHandoverPinDrafts] = useState<Record<string, string>>({});
  const [verifyBusyId, setVerifyBusyId] = useState<string | null>(null);
  const [verifySuccessOrderId, setVerifySuccessOrderId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Seller Management Tools state (catalog filters, bulk actions, push alerts, QR share, full edit modal)
  const [catalogFilter, setCatalogFilter] = useState<
    'all' | 'active' | 'low_stock' | 'ended' | 'sold'
  >('all');
  const [selectedListingIds, setSelectedListingIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [qrTarget, setQrTarget] = useState<{
    title: string;
    subtitle: string;
    url: string;
    badge: string;
  } | null>(null);
  const [qrCopied, setQrCopied] = useState(false);

  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<Exclude<CategoryId, 'all'>>('electronics');
  const [editCondition, setEditCondition] = useState<ItemCondition>('Pre-owned');
  const [editDescription, setEditDescription] = useState('');
  const [editDeliveryMethods, setEditDeliveryMethods] = useState<DeliveryMethod[]>([
    'pickup_station',
    'door_delivery',
  ]);
  const [editPickupCity, setEditPickupCity] = useState('');
  const [editShippingCost, setEditShippingCost] = useState('0');
  const [editReturnsPolicy, setEditReturnsPolicy] = useState('');
  const [editBuyItNowPrice, setEditBuyItNowPrice] = useState('');
  const [editStartingBid, setEditStartingBid] = useState('');
  const [editStock, setEditStock] = useState('1');
  const [editAcceptsOffers, setEditAcceptsOffers] = useState(true);
  const [editStatus, setEditStatus] = useState<'active' | 'ended'>('active');
  const [editImages, setEditImages] = useState<string[]>([]);
  const [editVideoUrl, setEditVideoUrl] = useState('');
  const [editChoiceRows, setEditChoiceRows] = useState<{ name: string; optionsText: string }[]>([]);
  const [editSpecs, setEditSpecs] = useState<{ key: string; value: string }[]>([]);
  const [editUploadingMedia, setEditUploadingMedia] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const handleCopyOrderCode = async (orderId: string) => {
    const ok = await copyTextToClipboard(orderId);
    if (ok) {
      setCopiedOrderId(orderId);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(
        () => setCopiedOrderId((prev) => (prev === orderId ? null : prev)),
        1800
      );
    }
  };

  useEffect(() => {
    if (currentUser) {
      const sp = currentUser.shopProfile;
      setShopName(sp?.shopName || `${currentUser.displayName}'s Shop`);
      setShopTagline(sp?.shopTagline || '');
      setShopBio(sp?.shopBio || '');
      if (sp?.primaryCategory) setShopPrimaryCategory(sp.primaryCategory);
      setShopPhone(sp?.shopPhone || currentUser.phone || '');
      setShopWhatsapp(sp?.shopWhatsapp || currentUser.whatsapp || '');
      setShopEmail(sp?.shopEmail || currentUser.email || '');
      setShopAddress(sp?.shopAddress || currentUser.location || '');
      if (sp?.pickupStationId) setShopStationId(sp.pickupStationId);
      if (sp?.returnPolicy) setShopReturnPolicy(sp.returnPolicy);
      if (sp?.businessHours) setShopBusinessHours(sp.businessHours);
      if (currentUser.bankAccountMasked) {
        const known = BANK_DIRECTORY.some((b) => b.name === currentUser.bankAccountMasked?.bankName);
        if (known) {
          setBankSelect(currentUser.bankAccountMasked.bankName);
          setCustomBankName('');
        } else {
          setBankSelect('OTHER');
          setCustomBankName(currentUser.bankAccountMasked.bankName);
        }
        setBankHolderName(currentUser.bankAccountMasked.accountHolderName);
        setBankBranchSwift(currentUser.bankAccountMasked.branchOrSwiftCode || '');
        setBankAccountType(currentUser.bankAccountMasked.accountType || 'checking');
        setBankCountry(currentUser.bankAccountMasked.bankCountry);
        setBankCurrency(currentUser.bankAccountMasked.currency);
      } else {
        setBankHolderName((prev) => prev || currentUser.displayName);
      }
      if (!pickupCity) setPickupCity(sp?.shopAddress || currentUser.location || '');
      const avail = currentUser.availablePayoutBalance ?? 0;
      if (avail > 0 && !withdrawAmount) {
        setWithdrawAmount(String(avail));
      }
    }
  }, [currentUser]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ category, condition });
    fetch(`/api/listings/price-guide?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d.guide) setPriceGuide(d.guide as PriceGuide);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [category, condition]);

  const stopCamera = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
    setRecordSeconds(0);
    setCameraMode('off');
  };

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (cameraMode !== 'off' && liveVideoRef.current && streamRef.current) {
      liveVideoRef.current.srcObject = streamRef.current;
      liveVideoRef.current.play().catch(() => {});
    }
  }, [cameraMode]);

  const startCamera = async (
    mode: 'photo' | 'video',
    facingOverride?: 'environment' | 'user'
  ) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const targetFacing = facingOverride || cameraFacing;
    setError(null);
    stopCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (mode === 'photo') cameraPhotoFallbackRef.current?.click();
      else cameraVideoFallbackRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: mode === 'video',
      });
      streamRef.current = stream;
      setCameraFacing(targetFacing);
      setCameraMode(mode);
    } catch {
      // Retry without audio for video if mic permission was denied, else native capture input
      if (mode === 'video') {
        try {
          const videoOnlyStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: targetFacing } },
            audio: false,
          });
          streamRef.current = videoOnlyStream;
          setCameraFacing(targetFacing);
          setCameraMode('video');
          return;
        } catch {
          cameraVideoFallbackRef.current?.click();
          return;
        }
      }
      cameraPhotoFallbackRef.current?.click();
    }
  };

  const captureCameraPhoto = async () => {
    const videoEl = liveVideoRef.current;
    if (!videoEl || videoEl.videoWidth === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

    setUploadingPhoto(true);
    setError(null);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
      );
      if (!blob) {
        setError('Could not capture photo from camera.');
        return;
      }
      const res = await onUploadMedia(blob, `camera-${Date.now()}.jpg`);
      if (res.ok && res.url) {
        setImages((prev) => [...prev, res.url!].slice(0, 6));
        stopCamera();
      } else {
        setError(res.error || 'Could not upload camera photo.');
      }
    } catch {
      setError('Could not upload camera photo. Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const toggleVideoRecording = () => {
    if (!streamRef.current) return;

    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }

    const mimeCandidates = [
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4',
    ];
    const supportedMime =
      typeof MediaRecorder !== 'undefined'
        ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))
        : undefined;

    if (typeof MediaRecorder === 'undefined') {
      setError('Video recording is not supported on this browser. Please upload a video file.');
      return;
    }

    chunksRef.current = [];
    const recorder = supportedMime
      ? new MediaRecorder(streamRef.current, { mimeType: supportedMime })
      : new MediaRecorder(streamRef.current);

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = async () => {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setIsRecording(false);
      const mime = recorder.mimeType || supportedMime || 'video/webm';
      const blob = new Blob(chunksRef.current, { type: mime });
      chunksRef.current = [];
      if (blob.size < 1024) {
        setError('Recorded video was too short.');
        return;
      }
      setUploadingVideo(true);
      try {
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const res = await onUploadMedia(blob, `product-video.${ext}`);
        if (res.ok && res.url) {
          setVideoUrl(res.url);
          stopCamera();
        } else {
          setError(res.error || 'Could not upload recorded video.');
        }
      } catch {
        setError('Could not upload recorded video. Please try again.');
      } finally {
        setUploadingVideo(false);
      }
    };

    recorderRef.current = recorder;
    recorder.start(250);
    setIsRecording(true);
    setRecordSeconds(0);
    recordTimerRef.current = window.setInterval(() => {
      setRecordSeconds((s) => {
        if (s >= 29) {
          recorderRef.current?.stop();
          return 30;
        }
        return s + 1;
      });
    }, 1000);
  };

  const compressImageIfNeeded = async (file: File): Promise<Blob> => {
    // Normalize every uploaded image via canvas JPEG (max 1080px, <= 1.4MB) so uploads are fast and reliable on any device
    return new Promise<Blob>((resolve) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      let settled = false;
      const done = (out: Blob) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        URL.revokeObjectURL(objUrl);
        resolve(out);
      };
      const fallbackTimer = window.setTimeout(() => done(file), 6000);

      img.onload = () => {
        const maxSide = 1080;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          done(file);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              done(file);
              return;
            }
            if (blob.size > 1_400_000) {
              canvas.toBlob(
                (smaller) => done(smaller || blob),
                'image/jpeg',
                0.68
              );
              return;
            }
            done(blob);
          },
          'image/jpeg',
          0.82
        );
      };
      img.onerror = () => done(file);
      img.src = objUrl;
    });
  };

  const handlePhotoFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }

    const remainingSlots = Math.max(0, 6 - images.length);
    const batchFiles = files.slice(0, remainingSlots);
    if (batchFiles.length === 0) return;

    setUploadingPhoto(true);
    setError(null);
    try {
      const concurrency = 3;
      for (let i = 0; i < batchFiles.length; i += concurrency) {
        const slice = batchFiles.slice(i, i + concurrency);
        const results = await Promise.all(
          slice.map(async (file) => {
            const optimized = await compressImageIfNeeded(file);
            return onUploadMedia(optimized, file.name);
          })
        );
        const uploadedUrls: string[] = [];
        let firstError: string | null = null;
        for (const res of results) {
          if (res.ok && res.url) {
            uploadedUrls.push(res.url);
          } else if (!firstError) {
            firstError = res.error || 'Could not upload photo.';
          }
        }
        if (uploadedUrls.length > 0) {
          setImages((prev) => [...prev, ...uploadedUrls].slice(0, 6));
        }
        if (firstError) {
          setError(firstError);
          break;
        }
      }
    } catch {
      setError('Could not upload photo. Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('Video must be 25MB or smaller.');
      return;
    }

    setUploadingVideo(true);
    setError(null);
    try {
      const res = await onUploadMedia(file, file.name);
      if (res.ok && res.url) {
        setVideoUrl(res.url);
      } else {
        setError(res.error || 'Could not upload video.');
      }
    } catch {
      setError('Could not upload video. Please try again.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const mySellerListings = currentUser
    ? listings.filter((l) => l.sellerId === currentUser.id)
    : [];
  const activeListings = mySellerListings.filter((l) => l.status === 'active');

  const sellerOrders = currentUser
    ? orders.filter((o) => o.items.some((i) => i.sellerId === currentUser.id))
    : [];

  const sellerOrderRequests = currentUser
    ? orderRequests.filter(
        (r) => r.sellerId === currentUser.id && (r.status === 'pending' || r.status === 'available')
      )
    : [];
  const pendingRequestsCount = sellerOrderRequests.filter((r) => r.status === 'pending').length;

  const heldPayoutTotal = sellerOrders
    .filter((o) => o.escrowStatus === 'HELD_IN_ESCROW')
    .reduce((s, o) => s + o.sellerNetPayout, 0);

  const releasedPayoutTotal = sellerOrders
    .filter((o) => o.escrowStatus === 'RELEASED_TO_SELLER')
    .reduce((s, o) => s + o.sellerNetPayout, 0);

  const previewImage = images[0] || '';
  const numericPrice = Number(price) || 0;
  const feePreview = calcFeeBreakdown(numericPrice);

  const parsedChoices: ListingChoiceGroup[] = choiceRows
    .map((r) => ({
      name: r.name.trim(),
      options: r.optionsText
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    }))
    .filter((c) => c.name && c.options.length > 0);

  const toggleDeliveryMethod = (method: DeliveryMethod) => {
    setDeliveryMethods((prev) => {
      if (prev.includes(method)) {
        return prev.length > 1 ? prev.filter((m) => m !== method) : prev;
      }
      return [...prev, method];
    });
  };

  const availablePayout = currentUser?.availablePayoutBalance ?? 0;
  const totalWithdrawnBank = currentUser?.totalWithdrawnToBank ?? 0;

  const activeOrdersNonRefunded = sellerOrders.filter((o) => o.escrowStatus !== 'REFUNDED');
  const grossShopGmv = activeOrdersNonRefunded.reduce((sum, o) => sum + o.total, 0);
  const avgOrderValue =
    activeOrdersNonRefunded.length > 0
      ? Math.round(grossShopGmv / activeOrdersNonRefunded.length)
      : 0;
  const lowStockListings = mySellerListings.filter((l) => l.status === 'active' && l.stock <= 2);

  const openEditModal = (lst: Listing) => {
    setEditingListing(lst);
    setEditTitle(lst.title);
    setEditCategory(VALID_CATEGORY_IDS.includes(lst.category) ? lst.category : 'electronics');
    setEditCondition(lst.condition);
    setEditDescription(lst.description);
    setEditDeliveryMethods(
      lst.deliveryMethods && lst.deliveryMethods.length > 0
        ? lst.deliveryMethods
        : ['pickup_station', 'door_delivery']
    );
    setEditPickupCity(lst.pickupCity || currentUser?.location || '');
    setEditShippingCost(String(lst.shippingCost || 0));
    setEditReturnsPolicy(lst.returnsPolicy || 'Held safely until delivery');
    setEditBuyItNowPrice(lst.buyItNowPrice ? String(lst.buyItNowPrice) : '');
    setEditStartingBid(lst.startingBid ? String(lst.startingBid) : '');
    setEditStock(String(lst.stock));
    setEditAcceptsOffers(lst.acceptsOffers);
    setEditStatus(lst.status === 'ended' ? 'ended' : 'active');
    setEditImages(lst.images.filter((img) => !img.startsWith('svg:')));
    setEditVideoUrl(lst.videoUrl || '');
    setEditChoiceRows(
      lst.choices?.map((c) => ({ name: c.name, optionsText: c.options.join(', ') })) || []
    );
    setEditSpecs(
      Object.entries(lst.specifics || {}).map(([key, value]) => ({ key, value }))
    );
    setEditError(null);
  };

  const openQrShare = (opts: { title: string; subtitle: string; itemId?: string; badge: string }) => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://ecom.shop';
    const url = opts.itemId
      ? `${base}/?item=${encodeURIComponent(opts.itemId)}`
      : `${base}/?q=${encodeURIComponent(shopName || currentUser?.displayName || 'ecom')}`;
    setQrCopied(false);
    setQrTarget({
      title: opts.title,
      subtitle: opts.subtitle,
      url,
      badge: opts.badge,
    });
  };

  const handleExportCatalogCsv = (rows: Listing[]) => {
    const esc = (v: string | number | undefined) => {
      const s = String(v ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = [
      'Item Code',
      'Title',
      'Category',
      'Condition',
      'Format',
      'Price (KSh)',
      'Stock',
      'Sold Count',
      'Status',
    ];
    const lines = [
      header.join(','),
      ...rows.map((l) =>
        [
          esc(l.itemCode || l.id),
          esc(l.title),
          esc(l.category),
          esc(l.condition),
          esc(l.format),
          esc(l.buyItNowPrice ?? l.currentBid),
          esc(l.stock),
          esc(l.soldCount),
          esc(l.status),
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(shopName || 'ecom-shop').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-catalog.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleBulkRun = async (
    action: 'activate' | 'pause' | 'restock_plus' | 'discount_percent',
    value?: number
  ) => {
    if (!onBulkUpdateListings || selectedListingIds.length === 0) return;
    setBulkBusy(true);
    setBulkNotice(null);
    const res = await onBulkUpdateListings(selectedListingIds, action, value);
    setBulkBusy(false);
    if (res.ok) {
      setBulkNotice({
        type: 'ok',
        text: `Updated ${res.updated?.length ?? selectedListingIds.length} listing(s).`,
      });
      setSelectedListingIds([]);
    } else {
      setBulkNotice({
        type: 'err',
        text: res.error || 'Could not apply bulk update.',
      });
    }
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingListing || !onUpdateListingFull) return;
    if (editImages.length === 0) {
      setEditError('Please keep at least one product photo.');
      return;
    }
    setEditBusy(true);
    setEditError(null);

    try {
      const parsedEditChoices = editChoiceRows
        .map((r) => ({
          name: r.name.trim(),
          options: r.optionsText
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean),
        }))
        .filter((c) => c.name && c.options.length > 0);

      const cleanSpecs: Record<string, string> = {};
      for (const row of editSpecs) {
        if (row.key.trim() && row.value.trim()) {
          cleanSpecs[row.key.trim()] = row.value.trim();
        }
      }

      const res = await onUpdateListingFull(editingListing.id, {
        title: editTitle.trim(),
        category: editCategory,
        condition: editCondition,
        description: editDescription.trim(),
        deliveryMethods: editDeliveryMethods,
        pickupCity: editPickupCity.trim(),
        shippingCost: Number(editShippingCost) || 0,
        returnsPolicy: editReturnsPolicy.trim() || 'Held safely until delivery',
        buyItNowPrice: editBuyItNowPrice ? Number(editBuyItNowPrice) : undefined,
        startingBid: editStartingBid ? Number(editStartingBid) : undefined,
        stock: Math.max(0, Number(editStock) || 0),
        acceptsOffers: editAcceptsOffers,
        status: editStatus,
        images: editImages,
        videoUrl: editVideoUrl || null,
        choices: parsedEditChoices,
        specifics: cleanSpecs,
      });

      if (res.ok) {
        setSaveNotice((p) => ({ ...p, [editingListing.id]: 'Updated' }));
        setEditingListing(null);
      } else {
        setEditError(res.error || 'Could not save listing changes.');
      }
    } catch {
      setEditError('Could not save listing changes. Please try again.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleSaveShopForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!onSaveShopProfile) return;
    setShopBusy(true);
    setShopNotice(null);
    const res = await onSaveShopProfile({
      shopName,
      shopTagline,
      shopBio,
      primaryCategory: shopPrimaryCategory,
      shopPhone,
      shopWhatsapp: shopWhatsapp || shopPhone,
      shopEmail,
      shopAddress,
      pickupStationId: shopStationId,
      returnPolicy: shopReturnPolicy,
      businessHours: shopBusinessHours,
    });
    setShopBusy(false);
    if (res.ok) {
      setShopNotice({ type: 'ok', text: 'Shop info and contacts updated across all listings.' });
    } else {
      setShopNotice({ type: 'err', text: res.error || 'Could not update shop info.' });
    }
  };

  const handleSaveBankForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!onSaveBankAccount) return;
    const effectiveBankName = bankSelect === 'OTHER' ? customBankName.trim() : bankSelect;
    setBankBusy(true);
    setBankNotice(null);
    const res = await onSaveBankAccount({
      bankName: effectiveBankName,
      accountHolderName: bankHolderName,
      accountNumber: bankAccountNum,
      branchOrSwiftCode: bankBranchSwift,
      accountType: bankAccountType,
      bankCountry,
      currency: bankCurrency,
    });
    setBankBusy(false);
    if (res.ok) {
      setBankAccountNum('');
      setBankNotice({ type: 'ok', text: 'Real bank account verified & attached for payouts.' });
    } else {
      setBankNotice({ type: 'err', text: res.error || 'Could not attach bank account.' });
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!onWithdrawToBank) return;
    const amt = Number(withdrawAmount);
    setWithdrawBusy(true);
    setWithdrawNotice(null);
    const res = await onWithdrawToBank(amt);
    setWithdrawBusy(false);
    if (res.ok && res.withdrawal) {
      setWithdrawAmount('');
      setWithdrawNotice({
        type: 'ok',
        text: `Withdrew ${formatCurrency(res.withdrawal.amount)} to ${res.withdrawal.bankName} (••••${res.withdrawal.accountLast4}) · Ref ${res.withdrawal.referenceCode}.`,
      });
    } else {
      setWithdrawNotice({ type: 'err', text: res.error || 'Bank withdrawal failed.' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (images.length === 0) {
      setError('Please take or upload at least one photo of your product.');
      return;
    }
    if (title.trim().length < 4) {
      setError('Please enter a title of at least 4 characters.');
      return;
    }
    if (description.trim().length < 10) {
      setError('Please write at least 10 characters in the description.');
      return;
    }
    const basePrice = Number(price);
    if (!Number.isFinite(basePrice) || basePrice <= 0) {
      setError('Please enter a valid price greater than KSh 0.');
      return;
    }
    const stockNum = Math.floor(Number(stock));
    if (!Number.isFinite(stockNum) || stockNum < 1) {
      setError('Stock quantity must be at least 1.');
      return;
    }

    const binNum = optionalBuyItNow.trim() ? Number(optionalBuyItNow) : 0;
    if (format === 'auction' && optionalBuyItNow.trim() && (!Number.isFinite(binNum) || binNum <= basePrice)) {
      setError('Optional Buy Now price must be higher than the starting bid.');
      return;
    }
    const isAuctionWithBin =
      format === 'auction' && Number.isFinite(binNum) && binNum > basePrice;
    const effectiveFormat = isAuctionWithBin ? 'both' : format;

    setBusy(true);
    setError(null);
    try {
      const specificsObj: Record<string, string> = {};
      for (const row of specs) {
        if (row.key.trim() && row.value.trim()) {
          specificsObj[row.key.trim()] = row.value.trim();
        }
      }

      const res = await onPublishListing({
        title: title.trim(),
        subtitle: '',
        category,
        condition,
        format: effectiveFormat,
        acceptsOffers,
        allowsLocalPickup: deliveryMethods.includes('pickup'),
        deliveryMethods,
        pickupCity: pickupCity || currentUser.location,
        startingBid: basePrice,
        buyItNowPrice:
          effectiveFormat === 'auction'
            ? undefined
            : isAuctionWithBin
            ? binNum
            : basePrice,
        stock: stockNum,
        durationHours: Number(durationHours) || 48,
        shippingCost:
          deliveryMethods.includes('door_delivery') ||
          deliveryMethods.includes('courier') ||
          deliveryMethods.includes('delivery')
            ? Math.max(0, Number(shippingCost) || 0)
            : 0,
        shippingService: deliveryMethods.map((m) => DELIVERY_METHOD_LABELS[m]).join(', '),
        returnsPolicy: 'Held safely until delivery',
        images,
        videoUrl: videoUrl || undefined,
        choices: parsedChoices.length > 0 ? parsedChoices : undefined,
        description: description.trim(),
        specifics: specificsObj,
      });

      if (res.ok && res.listing) {
        onClearDuplicate?.();
        onListingCreated(res.listing.id);
      } else {
        setError(res.error || 'Could not publish listing.');
      }
    } catch {
      setError('Could not publish listing. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveListingRow = async (lst: Listing) => {
    const draft = stockDrafts[lst.id];
    const nextStock = draft ? Number(draft.stock) : lst.stock;
    const nextPrice = draft ? Number(draft.price) : lst.buyItNowPrice;
    const res = await onUpdateInventory(lst.id, {
      stock: nextStock,
      buyItNowPrice: nextPrice,
    });
    if (res.ok) {
      setSaveNotice((p) => ({ ...p, [lst.id]: 'Saved' }));
      window.setTimeout(() => {
        setSaveNotice((p) => {
          const copy = { ...p };
          delete copy[lst.id];
          return copy;
        });
      }, 2000);
    }
  };

  const shopTel = buildTelHref(shopPhone || currentUser?.phone || '');
  const shopWa = buildWhatsappHref(
    shopWhatsapp || shopPhone || currentUser?.whatsapp || '',
    `Hi ${shopName || currentUser?.displayName || ''}, I found your ecom Shop.`
  );

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* My ecom Shop Header */}
      <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-[#3665f3] text-white flex items-center justify-center shrink-0">
              <Store className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-bold text-[#191919] flex flex-wrap items-center gap-2 min-w-0">
                  {currentUser ? (
                    <span className="truncate">
                      {currentUser.shopProfile?.shopName || `${currentUser.displayName}'s Shop`}
                    </span>
                  ) : (
                    <>
                      <span>My</span>
                      <EcomLogo size="sm" className="translate-y-[2px]" />
                      <span>Shop</span>
                    </>
                  )}
                </h1>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white border border-[#e5e5e5] text-[#3665f3]">
                  Seller Dashboard
                </span>
              </div>
              <p className="text-sm text-[#707070] mt-0.5 truncate">
                {currentUser?.shopProfile?.shopTagline ||
                  'Manage your shop details & contacts, attach your real bank account, track orders, and withdraw cleared funds.'}
              </p>
              {currentUser && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#707070] mt-1.5">
                  <span>{currentUser.shopProfile?.shopAddress || currentUser.location}</span>
                  <span>· {currentUser.positivePercent}% positive ({currentUser.feedbackScore})</span>
                  {currentUser.bankAccountMasked ? (
                    <span className="text-emerald-700 font-semibold">
                      · Bank linked: {currentUser.bankAccountMasked.bankName} ••••
                      {currentUser.bankAccountMasked.accountLast4}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onTabChange('payouts')}
                      className="text-amber-700 font-semibold hover:underline"
                    >
                      · Attach real bank account to withdraw
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {currentUser && onViewPublicShop && (
              <button
                type="button"
                onClick={() => onViewPublicShop(currentUser.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full transition-colors"
              >
                <span>Preview Public Shop</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#3665f3]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onTabChange('create')}
              className="px-4 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full transition-colors"
            >
              + List New Item
            </button>
          </div>
        </div>

        {/* 4-Metric Shop Financial & Inventory Bar */}
        {currentUser && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-[#e5e5e5] rounded-lg p-3.5 min-w-0">
                <div className="text-[11px] font-medium text-[#707070]">Available Bank Payout</div>
                <div className="font-mono text-base sm:text-xl font-bold text-emerald-700 tabular-nums mt-0.5 truncate">
                  {formatCurrency(availablePayout)}
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('payouts')}
                  className="text-[11px] font-semibold text-[#3665f3] hover:underline mt-1"
                >
                  {availablePayout > 0 ? 'Withdraw to Bank →' : 'Manage Bank & Payouts'}
                </button>
              </div>
              <div className="bg-white border border-[#e5e5e5] rounded-lg p-3.5 min-w-0">
                <div className="text-[11px] font-medium text-[#707070]">Pending in Escrow</div>
                <div className="font-mono text-base sm:text-xl font-bold text-[#3665f3] tabular-nums mt-0.5 truncate">
                  {formatCurrency(heldPayoutTotal)}
                </div>
                <div className="text-[11px] text-[#707070] mt-1">Clears upon 4-digit PIN handover</div>
              </div>
              <div className="bg-white border border-[#e5e5e5] rounded-lg p-3.5 min-w-0">
                <div className="text-[11px] font-medium text-[#707070]">Active Shop Listings</div>
                <div className="font-mono text-base sm:text-xl font-bold text-[#191919] tabular-nums mt-0.5">
                  {activeListings.length}
                </div>
                <div className="text-[11px] text-[#707070] mt-1">
                  {mySellerListings.length} total · {lowStockListings.length} low stock
                </div>
              </div>
              <div className="bg-white border border-[#e5e5e5] rounded-lg p-3.5 min-w-0">
                <div className="text-[11px] font-medium text-[#707070]">Withdrawn to Bank</div>
                <div className="font-mono text-base sm:text-xl font-bold text-[#191919] tabular-nums mt-0.5 truncate">
                  {formatCurrency(totalWithdrawnBank)}
                </div>
                <div className="text-[11px] text-[#707070] mt-1">
                  {bankWithdrawals.length} bank transfer{bankWithdrawals.length === 1 ? '' : 's'}
                </div>
              </div>
            </div>

            {/* Shop Performance Analytics Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white/80 border border-[#e5e5e5] rounded-lg px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-[#707070]">Gross Shop GMV</div>
                <div className="font-mono text-sm sm:text-base font-bold text-[#191919] tabular-nums truncate">
                  {formatCurrency(grossShopGmv)}
                </div>
              </div>
              <div className="bg-white/80 border border-[#e5e5e5] rounded-lg px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-[#707070]">Cleared Net Earnings</div>
                <div className="font-mono text-sm sm:text-base font-bold text-emerald-700 tabular-nums truncate">
                  {formatCurrency(releasedPayoutTotal)}
                </div>
              </div>
              <div className="bg-white/80 border border-[#e5e5e5] rounded-lg px-3.5 py-2.5 min-w-0">
                <div className="text-[11px] text-[#707070]">Avg Order Value</div>
                <div className="font-mono text-sm sm:text-base font-bold text-[#191919] tabular-nums truncate">
                  {formatCurrency(avgOrderValue)}
                </div>
              </div>
              <div className="bg-white/80 border border-[#e5e5e5] rounded-lg px-3.5 py-2.5 min-w-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#707070]">Low Stock Alerts</div>
                  <div
                    className={`font-mono text-sm sm:text-base font-bold tabular-nums ${
                      lowStockListings.length > 0 ? 'text-amber-700' : 'text-[#191919]'
                    }`}
                  >
                    {lowStockListings.length} item{lowStockListings.length === 1 ? '' : 's'}
                  </div>
                </div>
                {lowStockListings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCatalogFilter('low_stock');
                      onTabChange('listings');
                    }}
                    className="text-[11px] font-semibold text-amber-800 hover:underline shrink-0"
                  >
                    Restock →
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Shop Dashboard Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#e5e5e5]/70 rounded-lg overflow-x-auto max-w-full w-fit">
          {(
            [
              { id: 'overview', label: 'Manage Shop' },
              { id: 'payouts', label: 'Bank & Payouts' },
              { id: 'listings', label: `Listings & Stock (${activeListings.length})` },
              {
                id: 'orders',
                label: `Orders & Handover (${sellerOrders.length})${
                  pendingRequestsCount > 0 ? ` · ${pendingRequestsCount} New` : ''
                }`,
              },
              { id: 'create', label: 'List Item' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap transition-colors ${
                activeTab === t.id
                  ? 'bg-white text-[#191919] shadow-xs font-semibold'
                  : 'text-[#707070] hover:text-[#191919]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!currentUser && (
        <div className="p-5 bg-[#fffde7] border border-[#e5e5e5] rounded-xl flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-[#191919]">
            Sign in or register to set up My ecom Shop, list items, and attach your real bank account for payouts.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-5 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
          >
            Sign in to Open Shop
          </button>
        </div>
      )}

      {/* TAB 1: MANAGE SHOP (SHOP PROFILE & CONTACTS + LIVE STOREFRONT PREVIEW) */}
      {activeTab === 'overview' && currentUser && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleSaveShopForm}
            className="lg:col-span-7 bg-white border border-[#e5e5e5] rounded-xl p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#191919]">
                Shop Info &amp; Public Contacts
              </h2>
              <p className="text-xs text-[#707070] mt-0.5">
                Buyers see your shop profile on every listing and storefront card so they can reach you confidently.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Shop Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Nairobi Tech Hub"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Primary Category
                </label>
                <select
                  value={shopPrimaryCategory}
                  onChange={(e) =>
                    setShopPrimaryCategory(
                      e.target.value as Exclude<CategoryId, 'all'> | 'multi'
                    )
                  }
                  className="w-full px-3.5 py-2 bg-white border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                >
                  <option value="multi">Multi-Category Shop</option>
                  {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Shop Tagline
                </label>
                <input
                  type="text"
                  value={shopTagline}
                  onChange={(e) => setShopTagline(e.target.value)}
                  placeholder="e.g. Tested pre-owned electronics with 4-digit PIN safety"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Shop Phone
                </label>
                <input
                  type="tel"
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  placeholder="+254 712 345 678"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Shop WhatsApp
                </label>
                <input
                  type="tel"
                  value={shopWhatsapp}
                  onChange={(e) => setShopWhatsapp(e.target.value)}
                  placeholder="+254 712 345 678"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Shop Contact Email
                </label>
                <input
                  type="email"
                  value={shopEmail}
                  onChange={(e) => setShopEmail(e.target.value)}
                  placeholder="shop@example.com"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Business City / Street Address
                </label>
                <input
                  type="text"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  placeholder="e.g. Westlands, Nairobi"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Home Drop-off Pick-up Station
                </label>
                <select
                  value={shopStationId}
                  onChange={(e) => setShopStationId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-white border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                >
                  {PICKUP_STATIONS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.county} · {st.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Business Hours
                </label>
                <input
                  type="text"
                  value={shopBusinessHours}
                  onChange={(e) => setShopBusinessHours(e.target.value)}
                  placeholder="Mon–Sat · 8:00 AM – 6:00 PM"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  Return &amp; Handover Policy
                </label>
                <input
                  type="text"
                  value={shopReturnPolicy}
                  onChange={(e) => setShopReturnPolicy(e.target.value)}
                  placeholder="Inspect before releasing 4-digit handover PIN"
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#191919] mb-1">
                  About Your Shop (Bio)
                </label>
                <textarea
                  rows={3}
                  value={shopBio}
                  onChange={(e) => setShopBio(e.target.value)}
                  placeholder="Tell buyers what you specialize in, testing checks you perform, and fast drop-off schedules..."
                  className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                />
              </div>
            </div>

            {shopNotice && (
              <div
                className={`p-3 rounded-lg text-xs font-medium border ${
                  shopNotice.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {shopNotice.text}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={shopBusy}
                className="px-6 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-sm font-semibold rounded-full transition-colors"
              >
                {shopBusy ? 'Saving Shop...' : 'Save Shop Info & Contacts'}
              </button>
            </div>
          </form>

          {/* Right Column: Live Public Shop Preview & Quick Bank Status */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-[#e5e5e5] rounded-xl p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#707070]">
                  Public Shop Card Preview
                </span>
                {onViewPublicShop && (
                  <button
                    type="button"
                    onClick={() => onViewPublicShop(currentUser.id)}
                    className="text-xs font-semibold text-[#3665f3] hover:underline"
                  >
                    Open Full Storefront →
                  </button>
                )}
              </div>

              <div className="p-4 bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-display text-base font-bold text-[#191919] truncate">
                      {shopName || `${currentUser.displayName}'s Shop`}
                    </div>
                    {shopTagline && (
                      <div className="text-xs font-medium text-[#3665f3] mt-0.5">
                        {shopTagline}
                      </div>
                    )}
                    <div className="text-xs text-[#707070] mt-1">
                      Owner: {currentUser.displayName} · {shopAddress || currentUser.location} ·{' '}
                      {currentUser.itemsSold} sold
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-bold text-emerald-700">
                      {currentUser.positivePercent}%
                    </div>
                    <div className="text-[11px] text-[#707070]">
                      {currentUser.feedbackScore} reviews
                    </div>
                  </div>
                </div>

                {shopBio && (
                  <p className="text-xs text-[#191919] leading-relaxed border-t border-[#e5e5e5] pt-2">
                    {shopBio}
                  </p>
                )}

                <div className="text-[11px] text-[#707070] space-y-0.5 pt-1">
                  {shopBusinessHours && <div>Hours: {shopBusinessHours}</div>}
                  {shopReturnPolicy && <div>Policy: {shopReturnPolicy}</div>}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#e5e5e5]">
                  {shopTel && (
                    <a
                      href={shopTel}
                      className="px-3 py-1.5 bg-white border border-[#e5e5e5] hover:border-[#3665f3] rounded-lg text-xs font-semibold text-[#191919]"
                    >
                      Call {shopPhone}
                    </a>
                  )}
                  {shopWa && (
                    <a
                      href={shopWa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-xs font-semibold text-white"
                    >
                      WhatsApp
                    </a>
                  )}
                  {shopEmail && (
                    <a
                      href={`mailto:${shopEmail}`}
                      className="px-3 py-1.5 bg-white border border-[#e5e5e5] hover:border-[#3665f3] rounded-lg text-xs font-semibold text-[#191919]"
                    >
                      Email Shop
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-[#fffde7] border border-[#fff9c4] rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-[#191919]">
                <Building2 className="w-4 h-4 text-[#996600]" />
                <span>Direct Bank Payout Setup</span>
              </div>
              <p className="text-xs text-[#707070] leading-relaxed">
                {currentUser.bankAccountMasked
                  ? `Receiving account: ${currentUser.bankAccountMasked.bankName} (••••${currentUser.bankAccountMasked.accountLast4}). Net payouts after tiered final fees go straight to your bank withdrawal balance.`
                  : 'Attach your real bank account in Bank & Payouts so you can withdraw cleared earnings after each buyer handover.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onTabChange('payouts')}
                  className="px-4 py-1.5 bg-[#191919] hover:bg-black text-white text-xs font-semibold rounded-full"
                >
                  {currentUser.bankAccountMasked ? 'Manage Bank & Withdraw' : 'Attach Bank Account →'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openQrShare({
                      title: shopName || `${currentUser.displayName}'s Shop`,
                      subtitle: shopAddress || currentUser.location,
                      badge: 'ecom Shop Storefront',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#3665f3]" />
                  <span>Shop QR &amp; Share Card</span>
                </button>
              </div>
            </div>

            {/* Browser Web Push Shop Alerts Card */}
            <div className="bg-white border border-[#e5e5e5] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-sm font-bold text-[#191919]">
                  {pushEnabled ? (
                    <Bell className="w-4 h-4 text-[#3665f3]" />
                  ) : (
                    <BellOff className="w-4 h-4 text-[#707070]" />
                  )}
                  <span>Browser Web Push Shop Alerts</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    pushEnabled
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-[#f7f7f7] text-[#707070] border border-[#e5e5e5]'
                  }`}
                >
                  {pushEnabled ? 'Enabled' : 'Paused'}
                </span>
              </div>
              <p className="text-xs text-[#707070] leading-relaxed">
                Get instant push alerts on this device when buyers submit order requests, pay into escrow, make offers, or send shop messages—even when the tab is minimized.
              </p>
              {pushNotice && (
                <div
                  className={`p-2.5 rounded-lg text-xs border ${
                    pushNotice.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {pushNotice.text}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {onTogglePush && (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={async () => {
                      setPushBusy(true);
                      setPushNotice(null);
                      const res = await onTogglePush();
                      setPushBusy(false);
                      if (res.ok) {
                        setPushNotice({
                          type: 'ok',
                          text: pushEnabled
                            ? 'Web Push alerts disabled on this browser.'
                            : 'Web Push alerts enabled on this browser.',
                        });
                      } else {
                        setPushNotice({
                          type: 'err',
                          text: res.error || 'Could not update Web Push setting.',
                        });
                      }
                    }}
                    className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                      pushEnabled
                        ? 'border border-[#e5e5e5] bg-white hover:bg-[#f7f7f7] text-[#191919]'
                        : 'bg-[#3665f3] hover:bg-[#2851d8] text-white'
                    }`}
                  >
                    {pushBusy ? 'Updating...' : pushEnabled ? 'Disable Push' : 'Enable Push Alerts'}
                  </button>
                )}
                {pushEnabled && onTestPush && (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={async () => {
                      setPushBusy(true);
                      setPushNotice(null);
                      const res = await onTestPush();
                      setPushBusy(false);
                      setPushNotice(
                        res.ok
                          ? { type: 'ok', text: 'Test push sent to your active subscriptions.' }
                          : { type: 'err', text: res.error || 'Could not send test push.' }
                      );
                    }}
                    className="px-3.5 py-1.5 border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full"
                  >
                    Send Test Push
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 2: BANK & PAYOUTS (EBAY-STYLE FINAL FEE -> BANK WITHDRAWALS) */}
      {activeTab === 'payouts' && currentUser && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Attached Real Bank Account Form */}
            <form
              onSubmit={handleSaveBankForm}
              className="lg:col-span-6 bg-white border border-[#e5e5e5] rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#191919]">
                    Attached Real Bank Account
                  </h2>
                  <p className="text-xs text-[#707070] mt-0.5">
                    Encrypted server-side storage; only last 4 digits are displayed.
                  </p>
                </div>
                {currentUser.bankAccountMasked && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                    Linked ••••{currentUser.bankAccountMasked.accountLast4}
                  </span>
                )}
              </div>

              {currentUser.bankAccountMasked && (
                <div className="p-3.5 bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg text-xs space-y-1">
                  <div className="font-bold text-[#191919]">
                    {currentUser.bankAccountMasked.bankName} ·{' '}
                    <span className="font-mono">
                      ••••{currentUser.bankAccountMasked.accountLast4}
                    </span>
                  </div>
                  <div className="text-[#707070]">
                    Holder: {currentUser.bankAccountMasked.accountHolderName} ·{' '}
                    {(currentUser.bankAccountMasked.accountType || 'checking').toUpperCase()} ·{' '}
                    {currentUser.bankAccountMasked.currency} ({currentUser.bankAccountMasked.bankCountry})
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#191919] mb-1">
                    Bank Institution
                  </label>
                  <select
                    value={bankSelect}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBankSelect(val);
                      const matched = BANK_DIRECTORY.find((b) => b.name === val);
                      if (matched) {
                        setBankBranchSwift(matched.swiftPrefix);
                        if (matched.country !== 'International') setBankCountry(matched.country);
                      }
                    }}
                    className="w-full px-3.5 py-2 bg-white border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                  >
                    {BANK_DIRECTORY.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name} ({b.swiftPrefix})
                      </option>
                    ))}
                    <option value="OTHER">Other Bank (Enter Name)</option>
                  </select>
                </div>

                {bankSelect === 'OTHER' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#191919] mb-1">
                      Custom Bank Name
                    </label>
                    <input
                      type="text"
                      required
                      value={customBankName}
                      onChange={(e) => setCustomBankName(e.target.value)}
                      placeholder="Enter official bank name"
                      className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#191919] mb-1">
                    Legal Account Holder Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={bankHolderName}
                    onChange={(e) => setBankHolderName(e.target.value)}
                    placeholder="Full name as registered with your bank"
                    className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#191919] mb-1">
                    Bank Account Number / IBAN
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={bankAccountNum}
                    onChange={(e) => setBankAccountNum(e.target.value)}
                    placeholder={
                      currentUser.bankAccountMasked
                        ? `Enter full number to replace ••••${currentUser.bankAccountMasked.accountLast4}`
                        : 'e.g. 01109283746500 or GB29NWBK...'
                    }
                    className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg font-mono text-sm focus:outline-none focus:border-[#3665f3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1">
                    Branch / SWIFT BIC Code
                  </label>
                  <input
                    type="text"
                    value={bankBranchSwift}
                    onChange={(e) => setBankBranchSwift(e.target.value.toUpperCase())}
                    placeholder="e.g. KCBLKENX"
                    className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg font-mono text-sm uppercase focus:outline-none focus:border-[#3665f3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1">
                    Account Type
                  </label>
                  <select
                    value={bankAccountType}
                    onChange={(e) =>
                      setBankAccountType(e.target.value as 'checking' | 'savings' | 'business')
                    }
                    className="w-full px-3.5 py-2 bg-white border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                  >
                    <option value="checking">Checking / Current</option>
                    <option value="savings">Savings Account</option>
                    <option value="business">Business / Merchant</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1">
                    Bank Country
                  </label>
                  <input
                    type="text"
                    value={bankCountry}
                    onChange={(e) => setBankCountry(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#191919] mb-1">
                    Payout Currency
                  </label>
                  <select
                    value={bankCurrency}
                    onChange={(e) => setBankCurrency(e.target.value as 'KES' | 'USD')}
                    className="w-full px-3.5 py-2 bg-white border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:border-[#3665f3]"
                  >
                    <option value="KES">KES (KSh)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              {bankNotice && (
                <div
                  className={`p-3 rounded-lg text-xs font-medium border ${
                    bankNotice.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {bankNotice.text}
                </div>
              )}

              <button
                type="submit"
                disabled={bankBusy}
                className="w-full py-2.5 bg-[#191919] hover:bg-black disabled:opacity-60 text-white text-sm font-semibold rounded-full transition-colors"
              >
                {bankBusy
                  ? 'Saving Bank Details...'
                  : currentUser.bankAccountMasked
                  ? 'Update Attached Bank Account'
                  : 'Attach Real Bank Account'}
              </button>
            </form>

            {/* Withdraw Final Payout to Attached Bank */}
            <form
              onSubmit={handleWithdrawSubmit}
              className="lg:col-span-6 bg-white border border-[#e5e5e5] rounded-xl p-5 sm:p-6 space-y-5"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-[#191919]">
                  Withdraw Cleared Payout to Bank
                </h2>
                <p className="text-xs text-[#707070] mt-0.5">
                  Just like eBay Managed Payments: buyers pay escrow, ecom deducts the tiered final fee upon handover PIN release, and you transfer the net payout to your bank at KSh 0 transfer cost.
                </p>
              </div>

              <div className="p-4 bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl space-y-2 tabular-nums">
                <div className="flex items-center justify-between text-xs text-[#707070]">
                  <span>Available to Withdraw (Final Fee Settled)</span>
                  <span className="font-mono text-xl font-bold text-emerald-700">
                    {formatCurrency(availablePayout)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#707070]">
                  <span>Pending in Escrow (Awaiting Buyer 4-Digit PIN)</span>
                  <span className="font-mono font-semibold text-[#3665f3]">
                    {formatCurrency(heldPayoutTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#707070] pt-1.5 border-t border-[#e5e5e5]">
                  <span>Total Already Settled to Bank</span>
                  <span className="font-mono font-semibold text-[#191919]">
                    {formatCurrency(totalWithdrawnBank)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#191919]">
                    Withdrawal Amount (KSh)
                  </label>
                  {availablePayout > 0 && (
                    <button
                      type="button"
                      onClick={() => setWithdrawAmount(String(availablePayout))}
                      className="text-xs font-semibold text-[#3665f3] hover:underline"
                    >
                      Use Max ({formatCurrency(availablePayout)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, availablePayout)}
                  step="0.01"
                  required
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder="Enter amount to withdraw"
                  className="w-full px-3.5 py-2.5 border border-[#e5e5e5] rounded-lg font-mono text-base tabular-nums focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              {withdrawNotice && (
                <div
                  className={`p-3 rounded-lg text-xs font-medium border ${
                    withdrawNotice.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {withdrawNotice.text}
                </div>
              )}

              <button
                type="submit"
                disabled={
                  withdrawBusy ||
                  !currentUser.bankAccountMasked ||
                  availablePayout <= 0 ||
                  Number(withdrawAmount) <= 0 ||
                  Number(withdrawAmount) > availablePayout
                }
                className="w-full inline-flex items-center justify-center gap-2 py-3 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-50 text-white text-sm font-semibold rounded-full transition-colors"
              >
                <Banknote className="w-4 h-4" />
                <span>
                  {withdrawBusy
                    ? 'Initiating Bank Transfer...'
                    : currentUser.bankAccountMasked
                    ? `Withdraw to ${currentUser.bankAccountMasked.bankName} (••••${currentUser.bankAccountMasked.accountLast4})`
                    : 'Attach a Bank Account First'}
                </span>
              </button>
            </form>
          </div>

          {/* Bank Withdrawal Receipts History */}
          <div className="bg-white border border-[#e5e5e5] rounded-xl p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#191919]">
              Bank Withdrawal Receipts ({bankWithdrawals.length})
            </h3>
            {bankWithdrawals.length === 0 ? (
              <p className="text-xs text-[#707070]">
                No bank withdrawals yet. Once a buyer verifies handover with their 4-digit PIN, cleared earnings appear above ready to withdraw to your bank.
              </p>
            ) : (
              <div className="divide-y divide-[#e5e5e5]">
                {bankWithdrawals.map((wd) => (
                  <div
                    key={wd.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#191919]">
                        {wd.bankName} (••••{wd.accountLast4}) ·{' '}
                        <span className="font-mono text-[#3665f3]">{wd.id}</span>
                      </div>
                      <div className="text-[#707070] mt-0.5">
                        Ref: <span className="font-mono">{wd.referenceCode}</span> · Holder:{' '}
                        {wd.accountHolderName} · {formatRelativeTime(wd.createdAt)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm font-bold text-emerald-700">
                        {formatCurrency(wd.amount)}
                      </div>
                      <div className="text-[11px] font-semibold text-emerald-800 uppercase">
                        {wd.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Completed Order Final Fee Breakdown */}
          {sellerOrders.filter((o) => o.escrowStatus === 'RELEASED_TO_SELLER').length > 0 && (
            <div className="bg-white border border-[#e5e5e5] rounded-xl p-5 sm:p-6 space-y-3">
              <h3 className="font-display text-base font-bold text-[#191919]">
                Released Order Payouts &amp; Final Fees
              </h3>
              <div className="divide-y divide-[#e5e5e5]">
                {sellerOrders
                  .filter((o) => o.escrowStatus === 'RELEASED_TO_SELLER')
                  .map((ord) => (
                    <div
                      key={ord.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#191919]">{ord.id}</span> ·{' '}
                        <span className="text-[#707070]">{ord.items[0]?.title}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[#707070] mr-3">
                          Order {formatCurrency(ord.total)} − Final fee{' '}
                          {formatCurrency(ord.tollFeeAmount)} (
                          {formatTollFeePercent(ord.tollFeeRate ?? 0.052)})
                        </span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{formatCurrency(ord.sellerNetPayout)}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
          >
            {/* 1. Auction or Fixed Price */}
            <div className="space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                1. Auction or Fixed Price
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setFormat('buy_it_now')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    format === 'buy_it_now'
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`text-sm font-bold ${
                      format === 'buy_it_now' ? 'text-blue-800' : 'text-slate-900'
                    }`}
                  >
                    Fixed Price
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Buyers pay your price</div>
                </button>

                <button
                  type="button"
                  onClick={() => setFormat('auction')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    format === 'auction'
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div
                    className={`text-sm font-bold ${
                      format === 'auction' ? 'text-blue-800' : 'text-slate-900'
                    }`}
                  >
                    Auction
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Buyers bid before timer ends</div>
                </button>
              </div>
            </div>

            {/* 2. Photos & Video (Camera + Upload, Zero Mock Data) */}
            <div className="pt-5 border-t border-slate-200 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                2. Photos &amp; Video
              </h2>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => startCamera('photo')}
                  disabled={uploadingPhoto || images.length >= 6}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
                >
                  Take Photo
                </button>

                <label className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer">
                  <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photos'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={handlePhotoFilesUpload}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => startCamera('video')}
                  disabled={uploadingVideo}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-900 text-xs font-semibold rounded-lg"
                >
                  Record Video
                </button>

                <label className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-900 text-xs font-semibold rounded-lg cursor-pointer">
                  <span>{uploadingVideo ? 'Uploading video...' : 'Upload Video'}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    onChange={handleVideoFileUpload}
                    className="hidden"
                  />
                </label>

                {/* Native mobile camera fallbacks */}
                <input
                  ref={cameraPhotoFallbackRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoFilesUpload}
                  className="hidden"
                />
                <input
                  ref={cameraVideoFallbackRef}
                  type="file"
                  accept="video/*"
                  capture="environment"
                  onChange={handleVideoFileUpload}
                  className="hidden"
                />
              </div>

              {/* Live Camera Viewfinder */}
              {cameraMode !== 'off' && (
                <div className="border border-slate-300 rounded-xl overflow-hidden bg-slate-950">
                  <div className="aspect-video w-full bg-black relative">
                    <video
                      ref={liveVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-contain"
                    />
                    {isRecording && (
                      <span className="absolute top-3 left-3 px-2.5 py-1 bg-red-600 text-white text-xs font-mono font-semibold rounded">
                        REC {recordSeconds}s / 30s
                      </span>
                    )}
                  </div>
                  <div className="p-3 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-300">
                      {cameraMode === 'photo'
                        ? 'Position your item and snap a photo.'
                        : 'Record up to 30 seconds of your product.'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {!isRecording && (
                        <button
                          type="button"
                          onClick={() =>
                            startCamera(
                              cameraMode === 'photo' ? 'photo' : 'video',
                              cameraFacing === 'environment' ? 'user' : 'environment'
                            )
                          }
                          className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg"
                        >
                          Flip Camera
                        </button>
                      )}
                      {cameraMode === 'photo' ? (
                        <button
                          type="button"
                          onClick={captureCameraPhoto}
                          disabled={uploadingPhoto}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                        >
                          {uploadingPhoto ? 'Saving...' : 'Snap Photo'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={toggleVideoRecording}
                          disabled={uploadingVideo}
                          className={`px-4 py-2 text-white text-xs font-semibold rounded-lg ${
                            isRecording
                              ? 'bg-red-600 hover:bg-red-700'
                              : 'bg-blue-600 hover:bg-blue-700'
                          }`}
                        >
                          {isRecording ? 'Stop & Save Video' : 'Start Recording'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white text-xs font-medium rounded-lg"
                      >
                        Close Camera
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Photo Gallery Thumbnails */}
              {images.length === 0 ? (
                <div className="p-6 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500">
                  No photos yet. Use Take Photo or Upload Photos to add up to 6 real product images.
                </div>
              ) : (
                <div className="grid grid-cols-2 min-[480px]:grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {images.map((img, idx) => (
                    <div
                      key={img + idx}
                      className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]"
                    >
                      <ListingVisual src={img} alt={`Product photo ${idx + 1}`} />
                      {idx === 0 ? (
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-blue-600 text-white text-[10px] font-semibold rounded">
                          Cover
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setImages((prev) => {
                              const picked = prev[idx];
                              return [picked, ...prev.filter((_, i) => i !== idx)];
                            })
                          }
                          className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-slate-900/80 text-white text-[10px] rounded hover:bg-blue-600"
                        >
                          Set Cover
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 px-1.5 py-0.5 bg-slate-900/80 text-white text-[10px] rounded"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Video Preview */}
              {videoUrl && (
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                  <div className="aspect-video bg-black">
                    <video
                      src={videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="px-4 py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Product video attached</span>
                    <button
                      type="button"
                      onClick={() => setVideoUrl('')}
                      className="text-red-600 hover:underline font-medium"
                    >
                      Remove video
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Item Details (Auto Item Code, Pre-Owned Condition Guide) */}
            <div className="pt-5 border-t border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">3. Item details</h2>
                <span className="text-xs text-slate-500">
                  Item code generated automatically on publish
                </span>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  placeholder="e.g. Sony WH-1000XM4 Wireless Headphones (Pre-owned)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as Exclude<Listing['category'], never>)
                  }
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600"
                >
                  {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Condition
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {CONDITION_GUIDE.map((item) => {
                    const active = condition === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCondition(item.id)}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50/70'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className={`text-xs font-bold ${
                            active ? 'text-blue-800' : 'text-slate-900'
                          }`}
                        >
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          {item.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Wide Choice Selection */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-sm font-medium text-slate-700">
                    Buyer Choices (Size, Color, Storage, Edition)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CHOICE_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() =>
                          setChoiceRows((prev) =>
                            prev.some((r) => r.name.toLowerCase() === preset.name.toLowerCase())
                              ? prev
                              : [...prev, { name: preset.name, optionsText: preset.options }]
                          )
                        }
                        className="px-2.5 py-1 border border-slate-300 hover:bg-slate-50 rounded text-xs font-medium text-slate-700"
                      >
                        + {preset.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setChoiceRows((prev) => [...prev, { name: '', optionsText: '' }])
                      }
                      className="px-2.5 py-1 text-xs font-semibold text-blue-700 hover:underline"
                    >
                      + Custom
                    </button>
                  </div>
                </div>
                {choiceRows.length > 0 && (
                  <div className="space-y-2">
                    {choiceRows.map((row, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          placeholder="Option (e.g. Size)"
                          value={row.name}
                          onChange={(e) =>
                            setChoiceRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                            )
                          }
                          className="w-full sm:w-40 min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                        <input
                          type="text"
                          placeholder="Choices separated by commas (e.g. 41, 42, 43)"
                          value={row.optionsText}
                          onChange={(e) =>
                            setChoiceRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, optionsText: e.target.value } : r
                              )
                            )
                          }
                          className="flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setChoiceRows((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="px-2.5 py-2 text-xs text-red-600 hover:underline self-start sm:self-center shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Description
                  </label>
                  <span className="text-[11px] text-slate-500">Tap a quick note to add:</span>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {HONESTY_NOTE_CHIPS.map((note) => (
                    <button
                      key={note}
                      type="button"
                      onClick={() =>
                        setDescription((prev) => {
                          if (prev.includes(note)) return prev;
                          return prev.trim() ? `${prev.trim()}\n• ${note}` : `• ${note}`;
                        })
                      }
                      className="px-2.5 py-1.5 border border-slate-200 hover:border-blue-600 hover:text-blue-700 rounded text-[11px] font-medium text-slate-700 bg-slate-50 transition-colors text-left"
                    >
                      + {note}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  placeholder="Share honest condition details, age, and what is included..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-slate-700">Specs (optional)</label>
                  <button
                    type="button"
                    onClick={() => setSpecs((s) => [...s, { key: '', value: '' }])}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Add row
                  </button>
                </div>
                <div className="space-y-2">
                  {specs.map((row, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        type="text"
                        placeholder="Label (e.g. Brand)"
                        value={row.key}
                        onChange={(e) =>
                          setSpecs((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r))
                          )
                        }
                        className="flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                      <input
                        type="text"
                        placeholder="Value"
                        value={row.value}
                        onChange={(e) =>
                          setSpecs((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                          )
                        }
                        className="flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                        className="px-2 py-2 text-xs text-red-600 hover:underline self-start sm:self-center shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 4. Price & Stock (KSh) */}
            <div className="pt-5 border-t border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-slate-900">
                  4. Price &amp; stock (KSh)
                </h2>
                {priceGuide && priceGuide.isLiveMarket && priceGuide.sampleCount > 0 && (
                  <span className="text-xs text-slate-500">
                    Based on {priceGuide.sampleCount} live marketplace listings
                  </span>
                )}
              </div>

              {priceGuide &&
                priceGuide.isLiveMarket &&
                priceGuide.sampleCount > 0 &&
                priceGuide.marketAvg > 0 && (
                  <div className="flex flex-wrap items-center gap-2 p-3 bg-stone-surface border border-slate-200 rounded-lg">
                    <span className="text-xs font-medium text-slate-600 mr-1">
                      Live market range:
                    </span>
                    {[
                      { label: 'Fast Sale', val: priceGuide.fastSale },
                      { label: 'Market Avg', val: priceGuide.marketAvg },
                      { label: 'Top Condition', val: priceGuide.topValue },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setPrice(String(preset.val))}
                        className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors tabular-nums ${
                          Number(price) === preset.val
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-300 bg-white text-slate-800 hover:border-blue-600'
                        }`}
                      >
                        {preset.label}:{' '}
                        <span className="font-mono font-semibold">
                          {formatCurrency(preset.val)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {format === 'auction' ? 'Starting bid (KSh)' : 'Price (KSh)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="e.g. 4500"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg font-mono text-sm tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Stock</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg font-mono text-sm tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>

                {format === 'auction' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Auction length
                      </label>
                      <select
                        value={durationHours}
                        onChange={(e) => setDurationHours(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600"
                      >
                        <option value="1">1 Hour</option>
                        <option value="24">1 Day</option>
                        <option value="72">3 Days</option>
                        <option value="168">7 Days</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Buy Now price (optional, KSh)
                      </label>
                      <input
                        type="number"
                        min={Number(price) + 1 || 2}
                        placeholder="Leave blank for auction-only, or set an instant buy price"
                        value={optionalBuyItNow}
                        onChange={(e) => setOptionalBuyItNow(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg font-mono text-sm tabular-nums focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptsOffers}
                  onChange={(e) => setAcceptsOffers(e.target.checked)}
                  className="rounded accent-blue-600"
                />
                <span>Allow buyers to make an offer</span>
              </label>
            </div>

            {/* 5. Pickup & Delivery Options */}
            <div className="pt-5 border-t border-slate-200 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                5. Pick-up Station &amp; Delivery Options
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'pickup_station',
                      title: 'Pick-up Station',
                      sub: `Buyer collects at ${PICKUP_STATIONS.length} hubs (47 counties)`,
                    },
                    {
                      id: 'door_delivery',
                      title: 'Door Delivery',
                      sub: 'Rider delivers to buyer doorstep',
                    },
                    {
                      id: 'pickup',
                      title: 'Seller Meetup',
                      sub: 'Direct face-to-face handover',
                    },
                  ] as const
                ).map((opt) => {
                  const active = deliveryMethods.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleDeliveryMethod(opt.id)}
                      className={`p-3.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50/70'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`text-sm font-bold ${
                          active ? 'text-blue-800' : 'text-slate-900'
                        }`}
                      >
                        {opt.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{opt.sub}</div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(deliveryMethods.includes('pickup') ||
                  deliveryMethods.includes('door_delivery') ||
                  deliveryMethods.includes('delivery')) && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Seller city / dispatch hub
                    </label>
                    <input
                      type="text"
                      placeholder="City or neighborhood"
                      value={pickupCity}
                      onChange={(e) => setPickupCity(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                )}

                {(deliveryMethods.includes('door_delivery') ||
                  deliveryMethods.includes('courier') ||
                  deliveryMethods.includes('delivery')) && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Door delivery / courier fee (KSh)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={shippingCost}
                      onChange={(e) => setShippingCost(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-lg font-mono text-sm tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={busy || uploadingPhoto || uploadingVideo}
                className="px-6 py-3 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-sm font-semibold rounded-full transition-colors"
              >
                {busy ? 'Publishing...' : 'Publish Listing'}
              </button>
            </div>
          </form>

          {/* Right: Preview & Payout */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="aspect-[4/3] bg-slate-100">
                <ListingVisual src={previewImage} alt={title || 'Preview'} />
              </div>
              <div className="p-4">
                <div className="text-xs text-slate-500 mb-1">
                  {condition} ·{' '}
                  {format === 'auction' && Number(optionalBuyItNow) > Number(price)
                    ? 'Auction · Fixed Price'
                    : format === 'auction'
                    ? 'Auction'
                    : 'Fixed Price'}
                  {videoUrl ? ' · Video' : ''}
                </div>
                <div className="text-sm font-semibold text-slate-900 line-clamp-2">
                  {title.trim() || 'Item title'}
                </div>
                {parsedChoices.length > 0 && (
                  <div className="text-xs text-slate-500 mt-1">
                    {parsedChoices.map((c) => `${c.name}: ${c.options.join(', ')}`).join(' · ')}
                  </div>
                )}
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-baseline justify-between gap-2">
                  <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                    {formatCurrency(numericPrice)}
                  </span>
                  <span className="text-xs text-slate-500 truncate">
                    {deliveryMethods.map((m) => DELIVERY_METHOD_LABELS[m]).join(' · ')}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900">Your payout</h3>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Price</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatCurrency(feePreview.gross)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Auto Toll Fee ({feePreview.ratePercent})</span>
                  <span className="font-mono text-red-600">
                    -{formatCurrency(feePreview.tollFee)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                  <span>You get</span>
                  <span className="font-mono text-emerald-700">
                    {formatCurrency(feePreview.sellerNet)}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Cleared for bank withdrawal when the buyer verifies delivery with their private 4-digit PIN. Final fee tiers: 5.2% &lt; KSh 5k · 8% KSh 5k–25k · 10% &gt; KSh 25k.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 2: ACTIVE LISTINGS & STOCK CONTROLS */}
      {activeTab === 'listings' && (() => {
        const q = inventorySearch.trim().toLowerCase();
        const filteredListings = mySellerListings.filter((lst) => {
          const matchesQuery =
            !q ||
            lst.title.toLowerCase().includes(q) ||
            (lst.itemCode || '').toLowerCase().includes(q);
          if (!matchesQuery) return false;
          if (catalogFilter === 'active') return lst.status === 'active';
          if (catalogFilter === 'low_stock') return lst.status === 'active' && lst.stock <= 2;
          if (catalogFilter === 'ended') return lst.status === 'ended';
          if (catalogFilter === 'sold') return lst.status === 'sold' || lst.soldCount > 0;
          return true;
        });

        const visibleIds = filteredListings.map((l) => l.id);
        const allVisibleSelected =
          visibleIds.length > 0 && visibleIds.every((id) => selectedListingIds.includes(id));

        return (
          <div className="bg-white border border-[#e5e5e5] rounded-xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[#191919]">
                  Listings &amp; Stock Management
                </h2>
                <p className="text-xs text-[#707070] mt-0.5">
                  Edit full product details, apply bulk pricing or restocks, export CSV, or share QR codes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                {mySellerListings.length > 0 && (
                  <>
                    <input
                      type="text"
                      value={inventorySearch}
                      onChange={(e) => setInventorySearch(e.target.value)}
                      placeholder="Filter by title or item code..."
                      className="flex-1 min-w-[160px] sm:flex-none px-3 py-2 border border-[#e5e5e5] rounded-lg text-xs sm:w-52 focus:outline-none focus:border-[#3665f3]"
                    />
                    <button
                      type="button"
                      onClick={() => handleExportCatalogCsv(filteredListings)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full whitespace-nowrap transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onTabChange('create')}
                  className="px-4 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full whitespace-nowrap transition-colors"
                >
                  New Listing
                </button>
              </div>
            </div>

            {lowStockListings.length > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-amber-950 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>{lowStockListings.length} active item{lowStockListings.length === 1 ? '' : 's'}</strong>{' '}
                    running low on stock (2 or fewer units left).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCatalogFilter(catalogFilter === 'low_stock' ? 'all' : 'low_stock')}
                  className="px-3 py-1 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  {catalogFilter === 'low_stock' ? 'Show All Items' : 'View Low Stock'}
                </button>
              </div>
            )}

            {/* Catalog Filter Tabs */}
            {mySellerListings.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${mySellerListings.length})` },
                      {
                        id: 'active',
                        label: `Active (${mySellerListings.filter((l) => l.status === 'active').length})`,
                      },
                      { id: 'low_stock', label: `Low Stock (${lowStockListings.length})` },
                      {
                        id: 'ended',
                        label: `Ended (${mySellerListings.filter((l) => l.status === 'ended').length})`,
                      },
                      {
                        id: 'sold',
                        label: `Sold (${mySellerListings.filter((l) => l.status === 'sold' || l.soldCount > 0).length})`,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCatalogFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        catalogFilter === f.id
                          ? 'bg-[#191919] text-white border-[#191919]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredListings.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedListingIds(
                        allVisibleSelected
                          ? selectedListingIds.filter((id) => !visibleIds.includes(id))
                          : Array.from(new Set([...selectedListingIds, ...visibleIds]))
                      )
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3665f3] hover:underline"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                    <span>{allVisibleSelected ? 'Clear Selection' : `Select All (${visibleIds.length})`}</span>
                  </button>
                )}
              </div>
            )}

            {/* Bulk Actions Bar */}
            {selectedListingIds.length > 0 && onBulkUpdateListings && (
              <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-semibold text-blue-950">
                  {selectedListingIds.length} item{selectedListingIds.length === 1 ? '' : 's'} selected
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkRun('activate')}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg"
                  >
                    Activate
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkRun('pause')}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold rounded-lg"
                  >
                    Pause / End
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkRun('restock_plus', 5)}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold rounded-lg"
                  >
                    +5 Stock
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkRun('discount_percent', 10)}
                    className="px-3 py-1.5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-xs font-semibold rounded-lg"
                  >
                    -10% Price
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedListingIds([])}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {bulkNotice && (
              <div
                className={`p-3 rounded-lg text-xs font-medium border ${
                  bulkNotice.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {bulkNotice.text}
              </div>
            )}

            {filteredListings.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                {mySellerListings.length === 0
                  ? 'You have no listings yet.'
                  : 'No listings match this filter.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredListings.map((lst) => {
                  const draft = stockDrafts[lst.id] ?? {
                    stock: String(lst.stock),
                    price: String(lst.buyItNowPrice ?? lst.currentBid),
                  };
                  const isChecked = selectedListingIds.includes(lst.id);
                  return (
                    <div
                      key={lst.id}
                      className="py-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0 max-w-md flex-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setSelectedListingIds((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, lst.id]))
                                : prev.filter((id) => id !== lst.id)
                            )
                          }
                          aria-label={`Select ${lst.title}`}
                          className="rounded accent-[#3665f3] shrink-0"
                        />
                        <div className="w-16 h-12 rounded-md overflow-hidden bg-slate-100 shrink-0">
                          <ListingVisual src={lst.images[0] || ''} alt={lst.title} />
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectListing(lst.id)}
                            className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left line-clamp-1"
                          >
                            {lst.title}
                          </button>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5">
                            {lst.itemCode && (
                              <span className="font-mono text-slate-700">{lst.itemCode}</span>
                            )}
                            <span>· {lst.status}</span>
                            <span>
                              · {lst.format === 'auction' ? `${lst.bidCount} bids` : 'Fixed Price'}
                            </span>
                            <span>· {lst.soldCount} sold</span>
                            {lst.status === 'active' && lst.stock <= 2 && (
                              <span className="text-amber-700 font-semibold">· Low stock ({lst.stock})</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs text-slate-600 flex items-center gap-1.5">
                          <span>Stock</span>
                          <input
                            type="number"
                            min="0"
                            value={draft.stock}
                            onChange={(e) =>
                              setStockDrafts((p) => ({
                                ...p,
                                [lst.id]: { ...draft, stock: e.target.value },
                              }))
                            }
                            className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-xs tabular-nums"
                          />
                        </label>

                        {lst.format !== 'auction' && (
                          <>
                            <label className="text-xs text-slate-600 flex items-center gap-1.5">
                              <span>KSh</span>
                              <input
                                type="number"
                                min="1"
                                value={draft.price}
                                onChange={(e) =>
                                  setStockDrafts((p) => ({
                                    ...p,
                                    [lst.id]: { ...draft, price: e.target.value },
                                  }))
                                }
                                className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-xs tabular-nums"
                              />
                            </label>
                            {lst.status === 'active' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const curr = Number(draft.price) || lst.buyItNowPrice || lst.currentBid;
                                  const dropped = Math.max(50, Math.round((curr * 0.9) / 10) * 10);
                                  setStockDrafts((p) => ({
                                    ...p,
                                    [lst.id]: { ...draft, price: String(dropped) },
                                  }));
                                  const res = await onUpdateInventory(lst.id, { buyItNowPrice: dropped });
                                  if (res.ok) {
                                    setSaveNotice((p) => ({ ...p, [lst.id]: '-10% Applied' }));
                                    window.setTimeout(() => {
                                      setSaveNotice((p) => {
                                        const c = { ...p };
                                        delete c[lst.id];
                                        return c;
                                      });
                                    }, 2000);
                                  }
                                }}
                                className="px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md tabular-nums"
                              >
                                -10%
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleSaveListingRow(lst)}
                          className="px-3.5 py-1.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full transition-colors"
                        >
                          Save
                        </button>

                        {onUpdateListingFull && (
                          <button
                            type="button"
                            onClick={() => openEditModal(lst)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-md"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            openQrShare({
                              title: lst.title,
                              subtitle: `${formatCurrency(lst.buyItNowPrice ?? lst.currentBid)} · ${lst.condition}`,
                              itemId: lst.id,
                              badge: lst.itemCode || 'Product QR',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md"
                        >
                          <QrCode className="w-3 h-3" />
                          <span>QR</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDuplicateListing(lst)}
                          className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md"
                        >
                          Copy
                        </button>

                        {lst.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateInventory(lst.id, { status: 'ended' })}
                            className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md"
                          >
                            End
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateInventory(lst.id, {
                                relist: true,
                                stock: Math.max(1, Number(draft.stock) || 1),
                              })
                            }
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md"
                          >
                            Relist
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onDeleteListing(lst.id);
                            if (!res.ok) {
                              setSaveNotice((p) => ({
                                ...p,
                                [lst.id]: res.error || 'Cannot delete',
                              }));
                            }
                          }}
                          className="px-3 py-1.5 border border-red-200 hover:bg-red-50 text-red-700 text-xs font-medium rounded-md"
                        >
                          Delete
                        </button>

                        {saveNotice[lst.id] && (
                          <span className="text-xs font-medium text-slate-700">
                            {saveNotice[lst.id]}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 3: ORDERS & PAYOUT STATUS */}
      {activeTab === 'orders' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-5">
              <div className="text-xs text-[#707070]">Held until delivery</div>
              <div className="font-mono text-2xl font-bold text-[#3665f3] tabular-nums mt-1">
                {formatCurrency(heldPayoutTotal)}
              </div>
            </div>
            <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-5">
              <div className="text-xs text-[#707070]">Cleared net earnings</div>
              <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                {formatCurrency(releasedPayoutTotal)}
              </div>
            </div>
            <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-5 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-[#707070]">Available for Bank</div>
                <div className="font-mono text-2xl font-bold text-[#191919] tabular-nums mt-1">
                  {formatCurrency(availablePayout)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onTabChange('payouts')}
                className="px-3.5 py-1.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full shrink-0"
              >
                Bank →
              </button>
            </div>
          </div>

          {sellerOrderRequests.length > 0 && (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-blue-950">
                  Incoming Order Requests ({sellerOrderRequests.length})
                </h2>
                <span className="text-xs text-blue-800">
                  Confirm availability to connect the buyer straight to payment.
                </span>
              </div>

              {requestError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {requestError}
                </div>
              )}

              <div className="space-y-2.5">
                {sellerOrderRequests.map((req) => (
                  <div
                    key={req.id}
                    className="bg-white border border-blue-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-12 h-10 rounded overflow-hidden bg-slate-100 shrink-0">
                        <ListingVisual src={req.listingImage} alt={req.listingTitle} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {req.listingTitle}
                        </div>
                        <div className="text-xs text-slate-600 tabular-nums">
                          {req.buyerName}
                          {req.buyerPhone ? ` · ${req.buyerPhone}` : ''} · Qty {req.quantity} ·{' '}
                          <span className="font-mono font-semibold text-slate-900">
                            {formatCurrency(req.unitPrice * req.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {req.status === 'pending' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={requestBusyId === req.id}
                          onClick={async () => {
                            setRequestBusyId(req.id);
                            setRequestError(null);
                            const res = await onRespondOrderRequest(req.id, 'available');
                            setRequestBusyId(null);
                            if (!res.ok) setRequestError(res.error || 'Could not confirm.');
                          }}
                          className="min-h-[38px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg"
                        >
                          {requestBusyId === req.id
                            ? 'Connecting...'
                            : 'Available · Connect Buyer to Pay'}
                        </button>
                        <button
                          type="button"
                          disabled={requestBusyId === req.id}
                          onClick={async () => {
                            setRequestBusyId(req.id);
                            setRequestError(null);
                            await onRespondOrderRequest(req.id, 'unavailable');
                            setRequestBusyId(null);
                          }}
                          className="min-h-[38px] px-3 py-2 border border-red-200 hover:bg-red-50 text-red-700 text-xs font-semibold rounded-lg"
                        >
                          Unavailable
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                        Confirmed available · Buyer paying now
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {orderActionError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {orderActionError}
            </div>
          )}

          {sellerOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
              No orders yet. When a buyer buys or wins your item, it appears here.
            </div>
          ) : (
            <div className="space-y-4">
              {sellerOrders.map((order) => {
                const item = order.items[0];
                const buyerTel = buildTelHref(order.buyerPhone || '');
                const buyerWa = buildWhatsappHref(
                  order.buyerWhatsapp || order.buyerPhone || '',
                  `Hi ${order.buyerName}, regarding your ecom order #${order.id} (${item.title}).`
                );
                const selectedDropStationId =
                  dropStationDrafts[order.id] ??
                  order.dispatchInfo?.dropOffStationId ??
                  PICKUP_STATIONS[0]?.id ??
                  '';
                const receiptRefVal =
                  receiptRefDrafts[order.id] ?? order.dispatchInfo?.courierReceiptRef ?? '';
                const packedPhoto =
                  packedPhotoDrafts[order.id] ?? order.dispatchInfo?.packedPhotoUrl ?? '';
                const receiptPhoto =
                  receiptPhotoDrafts[order.id] ?? order.dispatchInfo?.receiptPhotoUrl ?? '';
                const uploadProofHelper = onUploadOrderProof || onUploadMedia;
                const remainingBalance = order.remainingDueOnDelivery ?? order.total;

                return (
                  <div
                    key={order.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-100">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#3665f3]/10 border-2 border-[#3665f3]/40">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#3665f3]">
                              Order Code
                            </span>
                            <span className="font-mono text-sm sm:text-base font-extrabold text-[#191919] select-all">
                              {order.id}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyOrderCode(order.id)}
                              aria-label={`Copy order code ${order.id}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-[#3665f3]/30 text-[11px] font-semibold text-[#3665f3] hover:bg-[#3665f3] hover:text-white transition-colors"
                            >
                              {copiedOrderId === order.id ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderId === order.id ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                          <span
                            className={`text-xs font-semibold ${
                              order.escrowStatus === 'REFUNDED' ? 'text-red-600' : 'text-blue-700'
                            }`}
                          >
                            · {order.status}
                          </span>
                          {order.trackingNumber && (
                            <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              {order.trackingNumber}
                            </span>
                          )}
                          {order.pickupCode && (
                            <span className="font-mono text-[11px] font-semibold text-[#0064D2] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                              Pickup {order.pickupCode}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 tabular-nums">
                          Buyer: {order.buyerName} · {formatRelativeTime(order.createdAt)} ·{' '}
                          {DELIVERY_METHOD_LABELS[
                            order.fulfillmentMethod === 'shipping'
                              ? 'courier'
                              : order.fulfillmentMethod
                          ]}
                        </div>
                      </div>

                      <div className="text-left sm:text-right tabular-nums">
                        <div className="font-mono text-base font-bold text-slate-900">
                          Your payout: {formatCurrency(order.sellerNetPayout)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {order.escrowStatus === 'HELD_IN_ESCROW'
                            ? `Held safely (Total ${formatCurrency(order.total)} · ${formatTollFeePercent(order.tollFeeRate ?? 0.052)} final fee ${formatCurrency(order.tollFeeAmount)})`
                            : order.escrowStatus === 'REFUNDED'
                            ? 'Cancelled & refunded to buyer'
                            : `Cleared for bank · ${formatCurrency(order.tollFeeAmount)} final fee (${formatTollFeePercent(order.tollFeeRate ?? 0.052)})`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-2">
                        {order.items.map((ordItem, itemIdx) => (
                          <div key={ordItem.listingId + itemIdx} className="flex items-center gap-3">
                            <div className="w-14 h-11 rounded overflow-hidden bg-slate-100 shrink-0">
                              <ListingVisual src={ordItem.image} alt={ordItem.title} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900">{ordItem.title}</div>
                              <div className="text-xs text-slate-500 tabular-nums">
                                Qty {ordItem.quantity} × {formatCurrency(ordItem.unitPrice)}
                                {ordItem.selectedChoices &&
                                  Object.keys(ordItem.selectedChoices).length > 0 &&
                                  ` · ${Object.entries(ordItem.selectedChoices)
                                    .map(([k, v]) => `${k}: ${v}`)
                                    .join(', ')}`}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenChatForListing(item.listingId, order.buyerId)}
                          className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800"
                        >
                          Chat
                        </button>
                        {buyerTel && (
                          <a
                            href={buyerTel}
                            className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800"
                          >
                            {order.buyerPhone}
                          </a>
                        )}
                        {buyerWa && (
                          <a
                            href={buyerWa}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-xs font-semibold text-white"
                          >
                            WhatsApp
                          </a>
                        )}
                      </div>
                    </div>

                    {order.pickupStationName && (
                      <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg text-xs text-slate-700 space-y-0.5">
                        <div className="font-semibold text-[#0064D2]">
                          Buyer Receiving Station: {order.pickupStationName}
                        </div>
                        {order.pickupStationAddress && <div>{order.pickupStationAddress}</div>}
                        {order.deliveryEta && (
                          <div className="text-slate-500">{order.deliveryEta}</div>
                        )}
                      </div>
                    )}

                    {order.pickupSchedule && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                        Meetup: {order.pickupSchedule.scheduledDate} ({order.pickupSchedule.timeWindow}) at{' '}
                        {order.pickupSchedule.meetupLocation}
                      </div>
                    )}

                    {order.dispatchInfo && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong className="font-semibold">
                              {order.dispatchInfo.dropOffStationName
                                ? `Dropped at ${order.dispatchInfo.dropOffStationName}:`
                                : 'Updated:'}
                            </strong>{' '}
                            {order.dispatchInfo.carrierOrRider}
                            {order.dispatchInfo.riderPhone ? ` · Tel ${order.dispatchInfo.riderPhone}` : ''}
                            {order.dispatchInfo.dispatchNote ? ` · ${order.dispatchInfo.dispatchNote}` : ''}
                          </span>
                          <span className="text-[11px] text-emerald-700">
                            {formatRelativeTime(order.dispatchInfo.dispatchedAt)}
                          </span>
                        </div>
                        {(order.dispatchInfo.waybillBarcode ||
                          order.dispatchInfo.courierReceiptRef ||
                          order.dispatchInfo.logisticsMilestone) && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            {order.dispatchInfo.logisticsMilestone && (
                              <span className="px-2 py-0.5 rounded bg-white border border-emerald-300 font-bold text-emerald-900">
                                Milestone: {order.dispatchInfo.logisticsMilestone}
                              </span>
                            )}
                            {order.dispatchInfo.waybillBarcode && (
                              <span className="px-2 py-0.5 rounded bg-white border border-emerald-300 font-mono font-semibold text-slate-900">
                                Waybill: {order.dispatchInfo.waybillBarcode}
                              </span>
                            )}
                            {order.dispatchInfo.courierReceiptRef && (
                              <span className="px-2 py-0.5 rounded bg-white border border-emerald-300 font-mono text-slate-800">
                                Receipt #: {order.dispatchInfo.courierReceiptRef}
                              </span>
                            )}
                          </div>
                        )}
                        {(order.dispatchInfo.packedPhotoUrl || order.dispatchInfo.receiptPhotoUrl) && (
                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            {order.dispatchInfo.packedPhotoUrl && (
                              <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg p-1.5">
                                <img
                                  src={order.dispatchInfo.packedPhotoUrl}
                                  alt="Packed parcel"
                                  className="w-12 h-10 object-cover rounded"
                                />
                                <span className="text-[11px] font-semibold text-emerald-900">Packed Photo</span>
                              </div>
                            )}
                            {order.dispatchInfo.receiptPhotoUrl && (
                              <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg p-1.5">
                                <img
                                  src={order.dispatchInfo.receiptPhotoUrl}
                                  alt="Drop-off receipt"
                                  className="w-12 h-10 object-cover rounded"
                                />
                                <span className="text-[11px] font-semibold text-emerald-900">Drop-off Receipt</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {order.paymentType === 'pay_on_delivery' &&
                      order.escrowStatus === 'HELD_IN_ESCROW' && (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-0.5">
                          <div className="font-semibold">
                            Pay on Delivery · Delivery fee already paid upfront
                          </div>
                          <div>
                            {order.deliveryPinLocked
                              ? `Buyer pays ${formatCurrency(remainingBalance)} via M-Pesa Paybill/Till at the station before opening. Their 4-digit handover PIN stays locked until paid.`
                              : 'Buyer paid the remaining item balance at the station and now has their 4-digit PIN to complete handover.'}
                          </div>
                        </div>
                      )}

                    {order.escrowStatus === 'HELD_IN_ESCROW' && (
                      <div className="space-y-3 pt-1">
                        {/* Station-to-Station Seller Drop-off Proof Form */}
                        <div className="p-3.5 bg-blue-50/50 border border-blue-200 rounded-xl space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold text-slate-900">
                                Drop Off at Your Nearest Jumia Station
                              </div>
                              <p className="text-[11px] text-slate-600">
                                Pick your drop-off station, enter the Jumia/courier receipt number, upload photos of the packed item &amp; receipt, and sync live tracking.
                              </p>
                            </div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-blue-200 text-[#0064D2]">
                              {isPartnerLogisticsApiConfigured()
                                ? 'Partner 3PL API Mode'
                                : 'Agent Drop-Off Mode'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end">
                            <label className="block space-y-1 text-xs">
                              <span className="font-semibold text-slate-700">Nearest Drop-off Station</span>
                              <select
                                value={selectedDropStationId}
                                onChange={(e) =>
                                  setDropStationDrafts((p) => ({ ...p, [order.id]: e.target.value }))
                                }
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                              >
                                {PICKUP_STATIONS.map((st) => {
                                  const codes = getStationCodes(st);
                                  return (
                                    <option key={st.id} value={st.id}>
                                      {st.county} ({codes.stationCode}): {st.name}
                                    </option>
                                  );
                                })}
                              </select>
                            </label>

                            <label className="block space-y-1 text-xs">
                              <span className="font-semibold text-slate-700">Courier / Receipt Ref #</span>
                              <input
                                type="text"
                                placeholder="e.g. JM-RCP-4821"
                                value={receiptRefVal}
                                onChange={(e) =>
                                  setReceiptRefDrafts((p) => ({
                                    ...p,
                                    [order.id]: e.target.value.toUpperCase(),
                                  }))
                                }
                                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono text-xs uppercase"
                              />
                            </label>

                            <div className="space-y-1 text-xs">
                              <span className="block font-semibold text-slate-700">1. Packed Item Photo</span>
                              <div className="flex items-center gap-2">
                                <label className="flex-1 text-center cursor-pointer px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg font-semibold text-slate-800">
                                  {proofUploadingKey === `${order.id}:packed`
                                    ? 'Uploading...'
                                    : packedPhoto
                                    ? 'Change Packed Photo'
                                    : 'Upload Packed Photo'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = '';
                                      if (!file) return;
                                      setProofUploadingKey(`${order.id}:packed`);
                                      setOrderActionError(null);
                                      const optimized = await compressImageIfNeeded(file);
                                      const up = await uploadProofHelper(optimized, `packed-${file.name}`);
                                      setProofUploadingKey(null);
                                      if (up.ok && up.url) {
                                        setPackedPhotoDrafts((p) => ({ ...p, [order.id]: up.url! }));
                                      } else {
                                        setOrderActionError(up.error || 'Could not upload packed photo.');
                                      }
                                    }}
                                  />
                                </label>
                                {packedPhoto && (
                                  <img
                                    src={packedPhoto}
                                    alt="Packed item preview"
                                    className="w-10 h-9 object-cover rounded border border-slate-300 shrink-0"
                                  />
                                )}
                              </div>
                            </div>

                            <div className="space-y-1 text-xs">
                              <span className="block font-semibold text-slate-700">2. Drop-off Receipt Photo</span>
                              <div className="flex items-center gap-2">
                                <label className="flex-1 text-center cursor-pointer px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg font-semibold text-slate-800">
                                  {proofUploadingKey === `${order.id}:receipt`
                                    ? 'Uploading...'
                                    : receiptPhoto
                                    ? 'Change Receipt Photo'
                                    : 'Upload Receipt Photo'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = '';
                                      if (!file) return;
                                      setProofUploadingKey(`${order.id}:receipt`);
                                      setOrderActionError(null);
                                      const optimized = await compressImageIfNeeded(file);
                                      const up = await uploadProofHelper(optimized, `receipt-${file.name}`);
                                      setProofUploadingKey(null);
                                      if (up.ok && up.url) {
                                        setReceiptPhotoDrafts((p) => ({ ...p, [order.id]: up.url! }));
                                      } else {
                                        setOrderActionError(up.error || 'Could not upload receipt photo.');
                                      }
                                    }}
                                  />
                                </label>
                                {receiptPhoto && (
                                  <img
                                    src={receiptPhoto}
                                    alt="Drop-off receipt preview"
                                    className="w-10 h-9 object-cover rounded border border-slate-300 shrink-0"
                                  />
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-600">
                              Enter the courier receipt number and upload both photos to generate your waybill barcode.
                            </span>
                            <button
                              type="button"
                              disabled={
                                orderBusyId === order.id ||
                                !selectedDropStationId ||
                                !receiptRefVal.trim() ||
                                !packedPhoto ||
                                !receiptPhoto
                              }
                              onClick={async () => {
                                setOrderBusyId(order.id);
                                setOrderActionError(null);
                                const shipRes = await createStationShipment({
                                  orderId: order.id,
                                  orderCode: order.id,
                                  dropOffStationId: selectedDropStationId,
                                  pickupStationId: order.pickupStationId,
                                  buyerPhone: order.buyerPhone,
                                  courierReceiptRef: receiptRefVal.trim(),
                                  packedPhotoUrl: packedPhoto,
                                  receiptPhotoUrl: receiptPhoto,
                                });
                                if (!shipRes.ok) {
                                  setOrderBusyId(null);
                                  setOrderActionError(shipRes.error || 'Could not create station shipment.');
                                  return;
                                }
                                const res = await onUpdateOrderStatus(order.id, 'At Drop-off Station', {
                                  dropOffStationId: selectedDropStationId,
                                  dropOffStationCode: shipRes.dropOffStation.stationCode,
                                  packedPhotoUrl: packedPhoto,
                                  receiptPhotoUrl: receiptPhoto,
                                  courierReceiptRef: shipRes.courierReceiptRef,
                                  waybillBarcode: shipRes.waybillBarcode,
                                  logisticsMode: shipRes.mode,
                                  logisticsMilestone: 'At Drop-off Station',
                                  carrierOrRider: shipRes.dropOffStation.name,
                                  riderPhone: currentUser?.phone || '',
                                  dispatchNote: `At Drop-off Station (${shipRes.dropOffStation.name} · Waybill ${shipRes.waybillBarcode})`,
                                });
                                setOrderBusyId(null);
                                if (!res.ok) {
                                  setOrderActionError(res.error || 'Could not mark At Drop-off Station.');
                                }
                              }}
                              className="min-h-[38px] px-4 py-1.5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-50 text-white text-xs font-bold rounded-full transition-colors"
                            >
                              {order.status === 'At Drop-off Station' ||
                              order.status === 'Dropped at Station'
                                ? 'Update Station Drop-Off'
                                : 'Mark At Drop-off Station'}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (dispatchOrderId === order.id) {
                                  setDispatchOrderId(null);
                                } else {
                                  setDispatchOrderId(order.id);
                                  setDispatchStatus(
                                    order.status === 'Order Placed' || order.status === 'Held safely'
                                      ? 'Confirmed & Packed'
                                      : order.status === 'Confirmed & Packed' ||
                                        order.status === 'Dropped at Station' ||
                                        order.status === 'At Drop-off Station'
                                      ? 'In Transit'
                                      : order.fulfillmentMethod === 'pickup_station'
                                      ? 'Ready at Pick-up Station'
                                      : 'Out for Delivery'
                                  );
                                  setDispatchCarrier(
                                    order.dispatchInfo?.carrierOrRider ||
                                      (order.fulfillmentMethod === 'pickup_station'
                                        ? order.pickupStationName || 'ecom Pick-up Station'
                                        : order.fulfillmentMethod === 'pickup'
                                        ? 'Seller Meetup Desk'
                                        : 'Express Rider / Courier')
                                  );
                                  setDispatchPhone(order.dispatchInfo?.riderPhone || '');
                                  setDispatchNote(order.dispatchInfo?.dispatchNote || '');
                                }
                              }}
                              className="min-h-[38px] px-4 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
                            >
                              {order.dispatchInfo ? 'Update Delivery Info' : 'Add Delivery Info'}
                            </button>

                            {(() => {
                              const stageRank = (stName: string) => {
                                if (stName === 'Order Placed' || stName === 'Held safely') return 0;
                                if (stName === 'Confirmed & Packed') return 1;
                                if (
                                  stName === 'Dropped at Station' ||
                                  stName === 'At Drop-off Station'
                                ) {
                                  return 2;
                                }
                                if (stName === 'Shipped to Hub' || stName === 'In Transit') {
                                  return 3;
                                }
                                if (stName === 'Delivered · Paid') return 5;
                                return 4;
                              };
                              const currentRank = stageRank(order.status);
                              return (
                                [
                                  'Confirmed & Packed',
                                  'In Transit',
                                  'Ready at Pick-up Station',
                                  'Out for Delivery',
                                ] as const
                              ).map((st) => {
                                const btnRank = stageRank(st);
                                const isCurrent = order.status === st;
                                const isBackward = btnRank < currentRank;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={orderBusyId === order.id || isCurrent || isBackward}
                                    onClick={async () => {
                                      setOrderBusyId(order.id);
                                      setOrderActionError(null);
                                      const milestoneVal: LogisticsMilestone | undefined =
                                        st === 'In Transit' || st === 'Ready at Pick-up Station'
                                          ? st
                                          : undefined;
                                      if (milestoneVal) {
                                        const trackSync = await syncStationTracking({
                                          orderId: order.id,
                                          milestone: milestoneVal,
                                          dropOffStationId:
                                            order.dispatchInfo?.dropOffStationId ||
                                            selectedDropStationId,
                                          courierReceiptRef: order.dispatchInfo?.courierReceiptRef,
                                          waybillBarcode: order.dispatchInfo?.waybillBarcode,
                                        });
                                        if (!trackSync.ok) {
                                          setOrderBusyId(null);
                                          setOrderActionError(
                                            trackSync.error || 'Could not sync tracking milestone.'
                                          );
                                          return;
                                        }
                                      }
                                      const res = await onUpdateOrderStatus(order.id, st, {
                                        carrierOrRider:
                                          order.dispatchInfo?.carrierOrRider ||
                                          (order.fulfillmentMethod === 'pickup_station'
                                            ? order.pickupStationName || 'ecom Pick-up Station'
                                            : order.fulfillmentMethod === 'pickup'
                                            ? 'Seller Meetup Desk'
                                            : 'Express Rider / Courier'),
                                        riderPhone:
                                          order.dispatchInfo?.riderPhone ||
                                          currentUser?.phone ||
                                          '',
                                        dispatchNote: `Updated to ${st}`,
                                        logisticsMilestone: milestoneVal,
                                      });
                                      setOrderBusyId(null);
                                      if (!res.ok) {
                                        setOrderActionError(res.error || 'Could not update status.');
                                      }
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                      isCurrent
                                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                                        : isBackward
                                        ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                                        : 'border-slate-300 hover:bg-slate-50 text-slate-800'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                );
                              });
                            })()}
                          </div>
                          <button
                            type="button"
                            disabled={orderBusyId === order.id}
                            onClick={async () => {
                              setOrderBusyId(order.id);
                              setOrderActionError(null);
                              const res = await onRefundOrder(order.id);
                              setOrderBusyId(null);
                              if (!res.ok) {
                                setOrderActionError(res.error || 'Could not refund order.');
                              }
                            }}
                            className="px-3 py-1.5 border border-red-200 hover:bg-red-50 text-red-700 text-xs font-semibold rounded-lg"
                          >
                            Cancel &amp; Refund Buyer
                          </button>
                        </div>

                        {dispatchOrderId === order.id && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              setOrderBusyId(order.id);
                              await onUpdateOrderStatus(order.id, dispatchStatus, {
                                carrierOrRider: dispatchCarrier || dispatchStatus,
                                riderPhone: dispatchPhone,
                                dispatchNote,
                              });
                              setOrderBusyId(null);
                              setDispatchOrderId(null);
                            }}
                            className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                          >
                            <select
                              value={dispatchStatus}
                              onChange={(e) =>
                                setDispatchStatus(
                                  e.target.value as
                                    | 'Confirmed & Packed'
                                    | 'In Transit'
                                    | 'Ready at Pick-up Station'
                                    | 'Out for Delivery'
                                    | 'Ready for Pickup'
                                    | 'Sent by Courier'
                                )
                              }
                              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                            >
                              <option value="Confirmed & Packed">Confirmed &amp; Packed</option>
                              <option value="In Transit">In Transit</option>
                              <option value="Ready at Pick-up Station">Ready at Pick-up Station</option>
                              <option value="Out for Delivery">Out for Delivery</option>
                            </select>
                            <input
                              type="text"
                              required
                              placeholder="Station / Courier / Rider name"
                              value={dispatchCarrier}
                              onChange={(e) => setDispatchCarrier(e.target.value)}
                              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                            />
                            <input
                              type="tel"
                              placeholder="Rider phone (optional)"
                              value={dispatchPhone}
                              onChange={(e) => setDispatchPhone(e.target.value)}
                              className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                            />
                            <button
                              type="submit"
                              disabled={orderBusyId === order.id}
                              className="px-4 py-2 bg-[#0064D2] hover:bg-[#0051ab] text-white text-xs font-semibold rounded-lg"
                            >
                              {orderBusyId === order.id ? 'Saving...' : 'Save Update'}
                            </button>
                            <input
                              type="text"
                              placeholder="Waybill, station bay, or note (optional)"
                              value={dispatchNote}
                              onChange={(e) => setDispatchNote(e.target.value)}
                              className="sm:col-span-4 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                            />
                          </form>
                        )}
                        {onVerifyHandover &&
                        order.status !== 'Order Placed' &&
                        order.status !== 'Held safely' ? (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                                <span className="text-xs font-bold text-slate-900">
                                  In-Person / Meetup Handover Verification
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyOrderCode(order.id)}
                                  aria-label={`Copy handover order code ${order.id}`}
                                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#0064D2] bg-white hover:bg-blue-50 border border-blue-200 px-2 py-0.5 rounded transition-colors"
                                >
                                  <span>{order.id}</span>
                                  {copiedOrderId === order.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setHandoverOrderId(handoverOrderId === order.id ? null : order.id)
                                }
                                className="text-xs font-semibold text-emerald-800 hover:underline"
                              >
                                {handoverOrderId === order.id
                                  ? 'Hide PIN Box'
                                  : 'Verify with Buyer PIN →'}
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-600 leading-relaxed">
                              At pick-up stations, the buyer verifies pickup on their own phone. If you are handing over in person and the buyer shows you their 4-digit Ownership Pass PIN, enter it here to complete handover and release{' '}
                              <strong className="text-slate-900">
                                {formatCurrency(order.sellerNetPayout)}
                              </strong>{' '}
                              to your available bank payout balance.
                            </p>

                            {handoverOrderId === order.id && (
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={4}
                                  placeholder="Buyer 4-digit PIN"
                                  aria-label={`Buyer 4-digit PIN for ${order.id}`}
                                  value={handoverPinDrafts[order.id] ?? ''}
                                  onChange={(e) =>
                                    setHandoverPinDrafts((prev) => ({
                                      ...prev,
                                      [order.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                                    }))
                                  }
                                  onKeyDown={async (e) => {
                                    const pinVal = (handoverPinDrafts[order.id] ?? '').trim();
                                    if (
                                      e.key === 'Enter' &&
                                      pinVal.length === 4 &&
                                      verifyBusyId !== order.id &&
                                      onVerifyHandover
                                    ) {
                                      e.preventDefault();
                                      setVerifyBusyId(order.id);
                                      setOrderActionError(null);
                                      const res = await onVerifyHandover(order.id, pinVal);
                                      setVerifyBusyId(null);
                                      if (!res.ok) {
                                        setOrderActionError(
                                          res.error || 'Could not verify handover PIN.'
                                        );
                                      } else {
                                        setVerifySuccessOrderId(order.id);
                                        setHandoverOrderId(null);
                                      }
                                    }
                                  }}
                                  className="w-36 px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono text-xs font-bold tracking-widest text-center"
                                />
                                <button
                                  type="button"
                                  disabled={
                                    verifyBusyId === order.id ||
                                    (handoverPinDrafts[order.id] ?? '').length !== 4
                                  }
                                  onClick={async () => {
                                    const pinVal = (handoverPinDrafts[order.id] ?? '').trim();
                                    setVerifyBusyId(order.id);
                                    setOrderActionError(null);
                                    const res = await onVerifyHandover(order.id, pinVal);
                                    setVerifyBusyId(null);
                                    if (!res.ok) {
                                      setOrderActionError(
                                        res.error || 'Could not verify handover PIN.'
                                      );
                                    } else {
                                      setVerifySuccessOrderId(order.id);
                                      setHandoverOrderId(null);
                                    }
                                  }}
                                  className="min-h-[36px] px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors"
                                >
                                  {verifyBusyId === order.id
                                    ? 'Verifying...'
                                    : 'Verify Handover & Release Payout'}
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">
                            Drop off your parcel above first. Once received at pickup, the buyer uses their 4-digit Handover PIN to complete handover and release your payout.
                          </div>
                        )}
                      </div>
                    )}

                    {verifySuccessOrderId === order.id &&
                      order.escrowStatus === 'RELEASED_TO_SELLER' && (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-900">
                          Handover verified for {order.id}! {formatCurrency(order.sellerNetPayout)} is now available to withdraw to your bank account.
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Seller Playbook, Full-Screen Sliding Ads & Bank Settlement Showcase */}
      <section className="pt-6 border-t border-[#e5e5e5]">
        <SlidingMarketplaceAd
          placement="sell"
          listings={listings}
          shopsById={shopsById}
          onSelectListing={onSelectListing}
          onNavigateBrowse={onBrowseDeals}
          onOpenShop={() => onTabChange('create')}
          onViewSeller={onViewPublicShop}
          onOpenCare={onOpenCare}
        />

        <div className="w-screen relative left-1/2 -translate-x-1/2 bg-[#f7f7f7] border-b border-[#e5e5e5] py-8">
          <div className="max-w-[1280px] mx-auto px-3 sm:px-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#191919]">
                Grow Your ecom Shop
              </h2>
              <span className="text-xs text-[#707070]">
                Bank transfers · Video listings · Nationwide drop-off
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <MarketplaceAd
                adId="sell_bank_withdrawals"
                variant="card"
                actions={[
                  {
                    label: 'Bank & Payouts',
                    tone: 'primary',
                    onClick: () => onTabChange('payouts'),
                  },
                  {
                    label: 'Manage Shop Info',
                    tone: 'ghost',
                    onClick: () => onTabChange('overview'),
                  },
                ]}
              />
              <MarketplaceAd
                adId="sell_video_listings"
                variant="card"
                actions={[
                  {
                    label: 'List Item With Video',
                    tone: 'light',
                    onClick: () => onTabChange('create'),
                  },
                  {
                    label: 'Check Active Stock',
                    tone: 'ghost',
                    onClick: () => onTabChange('listings'),
                  },
                ]}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Full Product Edit Modal */}
      {editingListing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90dvh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900 truncate">
                  Edit Product Details
                </h2>
                <p className="text-xs text-slate-500 font-mono truncate">
                  {editingListing.itemCode || editingListing.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingListing(null)}
                aria-label="Close edit product modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as Exclude<CategoryId, 'all'>)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  >
                    {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Condition</label>
                  <select
                    value={editCondition}
                    onChange={(e) => setEditCondition(e.target.value as ItemCondition)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  >
                    {CONDITION_GUIDE.map((cg) => (
                      <option key={cg.id} value={cg.id}>
                        {cg.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'ended')}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="ended">Paused / Ended</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Buy Now Price (KSh)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editBuyItNowPrice}
                    onChange={(e) => setEditBuyItNowPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Stock</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editStock}
                    onChange={(e) => setEditStock(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Door Delivery Fee (KSh)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editShippingCost}
                    onChange={(e) => setEditShippingCost(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  minLength={10}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Photos & Video */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Photos ({editImages.length}/6) &amp; Video
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer">
                      + Add Photo
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={async (e) => {
                          const files = e.target.files ? Array.from(e.target.files) : [];
                          e.target.value = '';
                          if (!files.length) return;
                          setEditUploadingMedia(true);
                          setEditError(null);
                          try {
                            const slice = files.slice(0, Math.max(0, 6 - editImages.length));
                            const results = await Promise.all(
                              slice.map(async (f) => {
                                const optimized = await compressImageIfNeeded(f);
                                return onUploadMedia(optimized, f.name);
                              })
                            );
                            const urls = results
                              .filter((r): r is { ok: true; url: string } => Boolean(r.ok && r.url))
                              .map((r) => r.url);
                            if (urls.length > 0) {
                              setEditImages((prev) => [...prev, ...urls].slice(0, 6));
                            } else {
                              const firstErr = results.find((r) => !r.ok)?.error;
                              if (firstErr) setEditError(firstErr);
                            }
                          } catch {
                            setEditError('Could not upload photo. Please try again.');
                          } finally {
                            setEditUploadingMedia(false);
                          }
                        }}
                      />
                    </label>
                    <label className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer">
                      {editVideoUrl ? 'Replace Video' : '+ Add Video'}
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          setEditUploadingMedia(true);
                          setEditError(null);
                          try {
                            const res = await onUploadMedia(f, f.name);
                            if (res.ok && res.url) {
                              setEditVideoUrl(res.url);
                            } else if (res.error) {
                              setEditError(res.error);
                            }
                          } catch {
                            setEditError('Could not upload video. Please try again.');
                          } finally {
                            setEditUploadingMedia(false);
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {editImages.map((img, i) => (
                    <div key={img + i} className="relative w-16 h-14 rounded-lg overflow-hidden border border-slate-200">
                      <ListingVisual src={img} alt={`Edit photo ${i + 1}`} />
                      <button
                        type="button"
                        onClick={() => setEditImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 text-white text-[10px] flex items-center justify-center"
                        aria-label="Remove photo"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {editVideoUrl && (
                    <div className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs flex items-center gap-2">
                      <span>Video attached</span>
                      <button
                        type="button"
                        onClick={() => setEditVideoUrl('')}
                        className="text-red-600 font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Delivery & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pickup City / Dispatch Hub
                  </label>
                  <input
                    type="text"
                    value={editPickupCity}
                    onChange={(e) => setEditPickupCity(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Returns / Handover Policy
                  </label>
                  <input
                    type="text"
                    value={editReturnsPolicy}
                    onChange={(e) => setEditReturnsPolicy(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['pickup_station', 'door_delivery', 'pickup'] as const).map((m) => {
                  const active = editDeliveryMethods.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setEditDeliveryMethods((prev) =>
                          prev.includes(m)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== m)
                              : prev
                            : [...prev, m]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      {DELIVERY_METHOD_LABELS[m]}
                    </button>
                  );
                })}
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editAcceptsOffers}
                  onChange={(e) => setEditAcceptsOffers(e.target.checked)}
                  className="rounded accent-blue-600"
                />
                <span>Allow buyers to make offers</span>
              </label>

              {/* Variants / Choices */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Variants (Size, Color...)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditChoiceRows((prev) => [...prev, { name: '', optionsText: '' }])
                    }
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    + Add Variant
                  </button>
                </div>
                {editChoiceRows.map((row, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Name (e.g. Size)"
                      value={row.name}
                      onChange={(e) =>
                        setEditChoiceRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                        )
                      }
                      className="sm:w-1/3 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Comma options (S, M, L)"
                      value={row.optionsText}
                      onChange={(e) =>
                        setEditChoiceRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, optionsText: e.target.value } : r))
                        )
                      }
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditChoiceRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-xs text-red-600 hover:underline px-1"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              {/* Specs */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Specs</span>
                  <button
                    type="button"
                    onClick={() => setEditSpecs((prev) => [...prev, { key: '', value: '' }])}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    + Add Spec
                  </button>
                </div>
                {editSpecs.map((row, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Label"
                      value={row.key}
                      onChange={(e) =>
                        setEditSpecs((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r))
                        )
                      }
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Value"
                      value={row.value}
                      onChange={(e) =>
                        setEditSpecs((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                        )
                      }
                      className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setEditSpecs((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-xs text-red-600 hover:underline px-1"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              {editError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {editError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingListing(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy || editUploadingMedia}
                  className="px-5 py-2 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-xs font-semibold rounded-lg"
                >
                  {editBusy ? 'Saving...' : editUploadingMedia ? 'Uploading media...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR Code & Share Card Modal */}
      {qrTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm max-h-[90dvh] overflow-y-auto shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#3665f3] bg-blue-50 px-2 py-0.5 rounded">
                  {qrTarget.badge}
                </span>
                <h3 className="font-display text-base font-bold text-slate-900 mt-1 truncate">
                  {qrTarget.title}
                </h3>
                <p className="text-xs text-slate-500 truncate">{qrTarget.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setQrTarget(null)}
                aria-label="Close QR share card"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl text-center space-y-2">
              <ShopQrMatrix value={qrTarget.url} />
              <div className="text-[11px] font-mono text-slate-600 break-all">{qrTarget.url}</div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(qrTarget.url);
                  if (ok) setQrCopied(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full"
              >
                {qrCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{qrCopied ? 'Link Copied' : 'Copy Share Link'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
