import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  SEED_AUDIT_LOGS,
  SEED_AVAILABILITY,
  SEED_BLOCKED_DATES,
  SEED_BLOCKS,
  SEED_BOOKINGS,
  SEED_BOOKING_EVENTS,
  SEED_CATEGORIES,
  SEED_CHAT,
  SEED_CITIES,
  SEED_COMPANIONS,
  SEED_CUSTOMERS,
  SEED_GLOBAL_CONFIG,
  SEED_GUARDRAILS,
  SEED_INCIDENTS,
  SEED_PAYOUTS,
  SEED_PLATFORM_FLAGS,
  SEED_RANKING_CONFIG,
  SEED_REVIEWS,
  SEED_VENUES,
  SEED_VERIFICATION_DOCS,
} from '../data/seedData';
import { apiRequest } from '../services/apiClient';
import type { ApiError } from '../types/domain';
import { getBrowserSupabase } from '../services/supabaseClient';
import {
  DAY_NAMES,
  computeBookingLedgerClient,
  computeCancellationRefundPreview,
  formatINR,
  getISTWeekday,
  timeToMinutes,
} from '../services/pricing';
import type {
  AdminSubRole,
  ApprovedVenue,
  AuditLog,
  AvailabilitySlot,
  BlockedDateRecord,
  Booking,
  BookingEvent,
  CategoryConfig,
  ChatMessage,
  CityConfig,
  Companion,
  CompanionTier,
  CustomerProfile,
  CustomerStatus,
  GlobalConfig,
  IncidentSeverity,
  LanguageCode,
  Payout,
  PlatformFlags,
  RankingConfig,
  Review,
  SafetyIncident,
  TierGuardrail,
  ToastNotice,
  UserBlock,
  VerificationDoc,
} from '../types/domain';

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (
    event: 'payment.failed',
    callback: (response: RazorpayFailureResponse) => void
  ) => void;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

type RazorpayConstructor = new (
  options: RazorpayCheckoutOptions
) => RazorpayCheckoutInstance;

const PORTRAIT_HUES: readonly Companion['portrait_hue'][] = [
  'rose',
  'violet',
  'amber',
  'crimson',
];

function normalizeCompanion(
  raw: Partial<Companion> & { id: string },
  idx: number,
  overrides?: Partial<Companion>
): Companion {
  const name = raw.name || 'Partner';
  const derivedInitials =
    name
      .trim()
      .split(/\s+/)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || 'VP';

  return {
    id: raw.id,
    auth_user_id: raw.auth_user_id ?? null,
    app_metadata_role:
      raw.app_metadata_role ?? (raw.status === 'APPROVED' ? 'PARTNER' : 'CUSTOMER'),
    slug: raw.slug || raw.id,
    name,
    age_group: raw.age_group || '25',
    gender: raw.gender || 'Other',
    locality: raw.locality || 'Gurugram',
    secondary_areas: Array.isArray(raw.secondary_areas) ? raw.secondary_areas : [],
    tier: raw.tier || 'Comfort',
    hourly_rate_paise: Number(raw.hourly_rate_paise || 0),
    languages:
      Array.isArray(raw.languages) && raw.languages.length > 0
        ? raw.languages
        : ['English', 'Hindi'],
    activities: Array.isArray(raw.activities) ? raw.activities : [],
    bio: raw.bio || '',
    boundaries: raw.boundaries || '',
    kyc_ref: raw.kyc_ref,
    id_verified: Boolean(raw.id_verified),
    interview_passed: Boolean(raw.interview_passed),
    is_bookable: Boolean(raw.is_bookable),
    status: raw.status || 'PENDING',
    avatar_initials: raw.avatar_initials || derivedInitials,
    avatar_bg: raw.avatar_bg || '#14101B',
    portrait_hue: raw.portrait_hue || PORTRAIT_HUES[idx % PORTRAIT_HUES.length],
    rating_avg: Number(raw.rating_avg ?? 0),
    reviews_count: Number(raw.reviews_count ?? 0),
    completed_count: Number(raw.completed_count ?? 0),
    radar_x_pct: Number(raw.radar_x_pct ?? 24 + (idx % 4) * 18),
    radar_y_pct: Number(raw.radar_y_pct ?? 26 + (idx % 3) * 18),
    ...overrides,
  };
}

function normalizeVenue(
  raw: Partial<ApprovedVenue> & { id: string },
  idx: number
): ApprovedVenue {
  return {
    id: raw.id,
    name: raw.name || 'Approved Public Venue',
    locality: raw.locality || 'Gurugram',
    address: raw.address || raw.locality || 'Public Commercial Venue',
    category: raw.category || 'Commercial Plaza',
    active: raw.active !== false,
    lat: raw.lat ?? null,
    lng: raw.lng ?? null,
    geofence_radius_m: Number(raw.geofence_radius_m ?? 300),
    svg_x: Number(raw.svg_x ?? 96 + (idx % 4) * 68),
    svg_y: Number(raw.svg_y ?? 84 + (idx % 3) * 52),
  };
}

function normalizeCustomer(
  raw: Partial<CustomerProfile> & { auth_user_id: string }
): CustomerProfile {
  return {
    auth_user_id: raw.auth_user_id,
    full_name: raw.full_name || (raw.email ? raw.email.split('@')[0] : 'Customer'),
    email: raw.email || '',
    phone: raw.phone || '',
    age_verified: Boolean(raw.age_verified),
    status: raw.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
    notification_prefs: raw.notification_prefs || {
      booking_updates: true,
      chat_alerts: true,
      safety_alerts: true,
      promotions: false,
    },
  };
}

function parseAdminSubRole(value: unknown): AdminSubRole | null {
  if (
    value === 'SUPER_ADMIN' ||
    value === 'VERIFICATION_OFFICER' ||
    value === 'SAFETY_OFFICER' ||
    value === 'FINANCE_MANAGER'
  ) {
    return value;
  }
  return null;
}

function isStaffRole(value: unknown): value is
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'VERIFICATION_OFFICER'
  | 'SAFETY_OFFICER'
  | 'FINANCE_MANAGER' {
  return (
    value === 'ADMIN'
    || value === 'SUPER_ADMIN'
    || value === 'VERIFICATION_OFFICER'
    || value === 'SAFETY_OFFICER'
    || value === 'FINANCE_MANAGER'
  );
}

interface PlatformContextValue {
  apiMode: 'live' | 'demo';
  ambientMotion: boolean;
  setAmbientMotion: React.Dispatch<React.SetStateAction<boolean>>;
  lang: LanguageCode;
  setLang: React.Dispatch<React.SetStateAction<LanguageCode>>;
  toast: ToastNotice | null;
  notify: (type: ToastNotice['type'], code: string, message: string) => void;

  // Core data collections
  globalConfig: GlobalConfig;
  platformFlags: PlatformFlags;
  rankingConfig: RankingConfig;
  cities: CityConfig[];
  categories: CategoryConfig[];
  guardrails: Record<CompanionTier, TierGuardrail>;
  venues: ApprovedVenue[];
  companions: Companion[];
  availability: AvailabilitySlot[];
  blockedDates: BlockedDateRecord[];
  customers: CustomerProfile[];
  bookings: Booking[];
  bookingEvents: BookingEvent[];
  payouts: Payout[];
  reviews: Review[];
  incidents: SafetyIncident[];
  auditLogs: AuditLog[];
  verificationDocs: VerificationDoc[];
  chatMessages: ChatMessage[];
  userBlocks: UserBlock[];

  // Derived selectors
  isKillSwitchActive: boolean;
  activeCityNames: string[];
  activeCategoryNames: string[];
  activeVenues: ApprovedVenue[];
  publicCatalogCompanions: Companion[];
  refreshPublicCatalog: () => Promise<void>;

  // Auth sessions (isolated per environment)
  authHydrating: boolean;
  adminHydrating: boolean;
  passwordRecoveryActive: boolean;
  customerSession: CustomerProfile | null;
  partnerSessionUserId: string | null;
  adminAuthenticated: boolean;
  adminSubRole: AdminSubRole;
  setAdminSubRole: React.Dispatch<React.SetStateAction<AdminSubRole>>;

  // Customer actions
  loginCustomer: (email: string, password?: string) => Promise<boolean>;
  registerCustomer: (params: {
    fullName: string;
    email: string;
    phone: string;
    password?: string;
    ageConfirmed: boolean;
  }) => Promise<boolean | 'verification_required'>;
  logoutCustomer: () => Promise<void>;
  updateCustomerPrefs: (notifBooking: boolean, notifSafety: boolean) => void;
  createCustomerBooking: (params: {
    companionId: string;
    venueId: string;
    activity: string;
    bookingDate: string;
    startTime: string;
    durationHours: number;
    consentAccepted: boolean;
  }) => Promise<boolean>;
  completeTestPayment: (bookingId: string) => Promise<boolean>;
  customerCheckIn: (bookingId: string) => Promise<boolean>;
  cancelCustomerBooking: (bookingId: string) => Promise<boolean>;
  submitVerifiedReview: (bookingId: string, rating: number, text: string) => Promise<boolean>;
  fetchChatMessages: (bookingId: string) => Promise<void>;
  sendChatMessage: (
    bookingId: string,
    senderRole: 'CUSTOMER' | 'PARTNER',
    body: string
  ) => Promise<void>;
  submitSafetyIncident: (
    bookingId: string,
    severity: IncidentSeverity,
    description: string
  ) => Promise<boolean>;
  toggleBlockCompanion: (companionId: string, reason?: string) => Promise<void>;

  // Partner actions
  loginPartner: (authUserIdOrEmail: string, password?: string) => Promise<boolean>;
  logoutPartner: () => Promise<void>;
  applyAsPartner: (params: {
    name: string;
    locality: string;
    tier: CompanionTier;
    hourlyRateINR: number;
    bio: string;
    boundaries: string;
    ageGroup: string;
    gender: string;
    languages: string[];
    activities: string[];
    email?: string;
    password?: string;
  }) => Promise<boolean | 'verification_required'>;
  savePartnerRate: (hourlyRateINR: number) => Promise<boolean>;
  savePartnerProfile: (bio: string, boundaries: string) => Promise<boolean>;
  togglePartnerBookable: () => Promise<boolean>;
  addPartnerAvailability: (dayOfWeek: number, startTime: string, endTime: string) => Promise<boolean>;
  removePartnerAvailability: (slotId: string) => Promise<void>;
  addPartnerBlockedDate: (blockedDate: string, reason?: string) => Promise<boolean>;
  transitionPartnerBooking: (
    bookingId: string,
    nextStatus: 'PAYMENT_PENDING' | 'DECLINED' | 'CHECKED_IN' | 'IN_PROGRESS' | 'COMPLETED'
  ) => Promise<boolean>;
  requestPartnerUploadUrl: (
    kind: 'photo' | 'kyc',
    docType?: 'GOVT_ID' | 'SELFIE_MATCH' | 'INTERVIEW_NOTE'
  ) => Promise<string | null>;

  // Admin actions (strict RBAC)
  loginAdmin: (email?: string, password?: string) => Promise<boolean>;
  logoutAdmin: () => Promise<void>;
  adminToggleVerifyFlag: (
    companionId: string,
    field: 'id_verified' | 'interview_passed'
  ) => Promise<void>;
  adminApproveCompanion: (companionId: string) => Promise<boolean>;
  adminSuspendCompanion: (companionId: string) => Promise<void>;
  adminGenerateSignedKycUrl: (companionId: string, storagePath: string) => Promise<string | null>;
  adminLinkAccountUuid: (
    targetType: 'BOOKING_CUSTOMER' | 'COMPANION_PARTNER',
    recordId: string,
    authUserId: string
  ) => Promise<boolean>;
  adminToggleCustomerStatus: (authUserId: string) => Promise<void>;
  adminToggleCity: (cityId: string) => Promise<void>;
  adminAddCity: (name: string) => Promise<void>;
  adminAddVenue: (
    name: string,
    locality: string,
    address: string,
    lat?: number | null,
    lng?: number | null,
    geofenceRadiusM?: number
  ) => Promise<void>;
  adminToggleVenue: (venueId: string) => Promise<void>;
  adminToggleCategory: (categoryId: string) => Promise<void>;
  adminAddCategory: (name: string) => Promise<void>;
  adminUpdatePricing: (nextCfg: GlobalConfig) => Promise<void>;
  adminSettlePayout: (payoutId: string) => Promise<boolean>;
  adminProcessRefund: (bookingId: string) => Promise<boolean>;
  adminResolveIncident: (incidentId: string) => Promise<void>;
  adminToggleKillSwitch: (
    key: 'bookingsEnabled' | 'maintenanceMode' | 'rollbackFrozen'
  ) => Promise<void>;
  adminAssignSubRole: (targetUuid: string, role: AdminSubRole) => Promise<void>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const apiMode: 'live' | 'demo' =
    import.meta.env.VITE_API_MODE === 'demo' ? 'demo' : 'live';

  const [ambientMotion, setAmbientMotion] = useState<boolean>(true);
  const [lang, setLang] = useState<LanguageCode>('EN');
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const [globalConfig, setGlobalConfig] = useState<GlobalConfig>(SEED_GLOBAL_CONFIG);
  const [platformFlags, setPlatformFlags] = useState<PlatformFlags>(SEED_PLATFORM_FLAGS);
  const [rankingConfig] = useState<RankingConfig>(SEED_RANKING_CONFIG);
  const [cities, setCities] = useState<CityConfig[]>(apiMode === 'demo' ? SEED_CITIES : []);
  const [categories, setCategories] = useState<CategoryConfig[]>(
    apiMode === 'demo' ? SEED_CATEGORIES : []
  );
  const [guardrails] = useState<Record<CompanionTier, TierGuardrail>>(SEED_GUARDRAILS);
  const [venues, setVenues] = useState<ApprovedVenue[]>(apiMode === 'demo' ? SEED_VENUES : []);
  const [companions, setCompanions] = useState<Companion[]>(
    apiMode === 'demo' ? SEED_COMPANIONS : []
  );
  const [availability, setAvailability] = useState<AvailabilitySlot[]>(
    apiMode === 'demo' ? SEED_AVAILABILITY : []
  );
  const [blockedDates, setBlockedDates] = useState<BlockedDateRecord[]>(
    apiMode === 'demo' ? SEED_BLOCKED_DATES : []
  );
  const [customers, setCustomers] = useState<CustomerProfile[]>(
    apiMode === 'demo' ? SEED_CUSTOMERS : []
  );
  const [bookings, setBookings] = useState<Booking[]>(apiMode === 'demo' ? SEED_BOOKINGS : []);
  const [bookingEvents] = useState<BookingEvent[]>(
    apiMode === 'demo' ? SEED_BOOKING_EVENTS : []
  );
  const [payouts, setPayouts] = useState<Payout[]>(apiMode === 'demo' ? SEED_PAYOUTS : []);
  const [reviews, setReviews] = useState<Review[]>(apiMode === 'demo' ? SEED_REVIEWS : []);
  const [incidents, setIncidents] = useState<SafetyIncident[]>(
    apiMode === 'demo' ? SEED_INCIDENTS : []
  );
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(
    apiMode === 'demo' ? SEED_AUDIT_LOGS : []
  );
  const [verificationDocs, setVerificationDocs] = useState<VerificationDoc[]>(
    apiMode === 'demo' ? SEED_VERIFICATION_DOCS : []
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(
    apiMode === 'demo' ? SEED_CHAT : []
  );
  const [userBlocks, setUserBlocks] = useState<UserBlock[]>(
    apiMode === 'demo' ? SEED_BLOCKS : []
  );

  const [customerSessionRaw, setCustomerSessionRaw] = useState<CustomerProfile | null>(
    apiMode === 'demo' ? SEED_CUSTOMERS[0] : null
  );
  const [partnerSessionUserId, setPartnerSessionUserId] = useState<string | null>(
    apiMode === 'demo' ? 'part-uuid-2001' : null
  );
  const [adminAuthenticated, setAdminAuthenticated] = useState<boolean>(apiMode === 'demo');
  const [adminSubRole, setAdminSubRole] = useState<AdminSubRole>('SUPER_ADMIN');
  const [authHydrating, setAuthHydrating] = useState<boolean>(
    apiMode === 'live' && Boolean(getBrowserSupabase())
  );
  const [adminHydrating, setAdminHydrating] = useState<boolean>(false);

  // Deduplication & signup race guards for live Supabase Auth hydration
  const hydrationLockRef = useRef<{ token: string; promise: Promise<void> } | null>(null);
  const lastPartnerLookupRef = useRef<{ token: string; hasProfile: boolean } | null>(null);
  const partnerSignupInFlightRef = useRef<boolean>(false);
  const passwordRecoveryActiveRef = useRef<boolean>(false);
  const [passwordRecoveryActive, setPasswordRecoveryActive] = useState<boolean>(false);
  const publicCatalogInFlightRef = useRef<Promise<void> | null>(null);

  const runDeduplicatedHydration = useCallback(
    async (token: string | null, runner: () => Promise<void>): Promise<void> => {
      if (!token) {
        await runner();
        return;
      }
      if (hydrationLockRef.current?.token === token) {
        await hydrationLockRef.current.promise;
        return;
      }
      const promise = runner();
      hydrationLockRef.current = { token, promise };
      await promise;
    },
    []
  );

  const notify = useCallback(
    (type: ToastNotice['type'], code: string, message: string): void => {
      setToast({ type, code, message });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Live Hydration Helpers
  const hydrateCustomerLive = useCallback(
    async (userId: string, overrideToken?: string | null): Promise<void> => {
      if (apiMode !== 'live') return;
      const [bkRes, blkRes] = await Promise.all([
        apiRequest<{ bookings?: Booking[] }>('/api/customer/bookings', {
          requireAuth: true,
          overrideToken,
        }),
        apiRequest<{
          blocks?: Array<{
            id: string;
            blocked_companion_id: string;
            reason?: string | null;
            is_active?: boolean;
          }>;
        }>('/api/customer/blocks', {
          requireAuth: true,
          overrideToken,
        }),
      ]);

      if (bkRes.ok && Array.isArray(bkRes.data.bookings)) {
        setBookings(bkRes.data.bookings);
      } else {
        setBookings([]);
      }

      if (blkRes.ok && Array.isArray(blkRes.data.blocks)) {
        setUserBlocks(
          blkRes.data.blocks.map((b) => ({
            id: b.id,
            blocker_user_id: userId,
            blocked_companion_id: b.blocked_companion_id,
            reason: b.reason ?? null,
            is_active: b.is_active !== false,
          }))
        );
      } else {
        setUserBlocks([]);
      }
    },
    [apiMode]
  );

  const hydratePartnerLive = useCallback(
    async (userId: string, overrideToken?: string | null): Promise<boolean> => {
      if (apiMode !== 'live') return false;

      const meRes = await apiRequest<{
        profile?: Partial<Companion> & { id: string };
        appMetadataRole?: 'CUSTOMER' | 'PARTNER' | 'ADMIN';
      }>('/api/partner/me', {
        requireAuth: true,
        overrideToken,
      });

      if (!meRes.ok || !meRes.data.profile) {
        return false;
      }

      const effectiveRole: 'CUSTOMER' | 'PARTNER' =
        meRes.data.appMetadataRole === 'PARTNER' ? 'PARTNER' : 'CUSTOMER';

      const partnerProfile = normalizeCompanion(meRes.data.profile, 0, {
        auth_user_id: userId,
        app_metadata_role: effectiveRole,
      });

      setCompanions((prev) => {
        const rest = prev.filter(
          (c) => c.id !== partnerProfile.id && c.auth_user_id !== userId
        );
        return [partnerProfile, ...rest];
      });

      // Unapproved PENDING partners (app_metadata.role === 'CUSTOMER') only need
      // their profile hydrated to render PartnerUnderReviewGate + upload KYC docs.
      if (effectiveRole !== 'PARTNER') {
        return true;
      }

      const [bkRes, availRes] = await Promise.all([
        apiRequest<{
          bookings?: Booking[];
          payouts?: Array<Partial<Payout> & { id: string; booking_id: string }>;
        }>('/api/partner/bookings', {
          requireAuth: true,
          overrideToken,
        }),
        apiRequest<{
          slots?: Array<Partial<AvailabilitySlot> & { id: string }>;
          blockedDates?: Array<Partial<BlockedDateRecord> & { id: string }>;
        }>('/api/partner/availability', {
          requireAuth: true,
          overrideToken,
        }),
      ]);

      const partnerBookings =
        bkRes.ok && Array.isArray(bkRes.data.bookings) ? bkRes.data.bookings : [];
      setBookings(partnerBookings);

      const bookingCompMap = new Map<string, string>();
      for (const bk of partnerBookings) {
        bookingCompMap.set(bk.id, bk.companion_id);
      }
      const fallbackCompId = partnerProfile.id;

      if (bkRes.ok && Array.isArray(bkRes.data.payouts)) {
        setPayouts(
          bkRes.data.payouts.map((p) => ({
            id: p.id,
            booking_id: p.booking_id,
            companion_id: p.companion_id || bookingCompMap.get(p.booking_id) || fallbackCompId,
            companion_name: p.companion_name || partnerProfile.name,
            gross_base_paise: Number(p.gross_base_paise || 0),
            platform_commission_paise: Number(p.platform_commission_paise || 0),
            travel_allowance_paise: Number(p.travel_allowance_paise || 0),
            net_payable_paise: Number(p.net_payable_paise || 0),
            status: p.status === 'SETTLED' ? 'SETTLED' : 'PENDING_RECONCILIATION',
            created_at: p.created_at || '',
          }))
        );
      } else {
        setPayouts([]);
      }

      if (availRes.ok && Array.isArray(availRes.data.slots)) {
        setAvailability(
          availRes.data.slots.map((s) => ({
            id: s.id,
            companion_id: s.companion_id || fallbackCompId,
            day_of_week: Number(s.day_of_week ?? 0),
            start_time: String(s.start_time || '10:00').slice(0, 5),
            end_time: String(s.end_time || '18:00').slice(0, 5),
            is_active: s.is_active !== false,
          }))
        );
      } else {
        setAvailability([]);
      }

      if (availRes.ok && Array.isArray(availRes.data.blockedDates)) {
        setBlockedDates(
          availRes.data.blockedDates.map((d) => ({
            id: d.id,
            companion_id: d.companion_id || fallbackCompId,
            blocked_date: d.blocked_date || '',
            reason: d.reason ?? null,
          }))
        );
      } else {
        setBlockedDates([]);
      }

      return true;
    },
    [apiMode]
  );

  const hydrateAdminLive = useCallback(
    async (overrideToken?: string | null): Promise<void> => {
      if (apiMode !== 'live') return;
      const [compRes, bkRes, custRes, dispRes, cfgRes, rolesRes] = await Promise.all([
        apiRequest<{ companions?: Array<Partial<Companion> & { id: string }> }>(
          '/api/admin/companions',
          { requireAuth: true, overrideToken }
        ),
        apiRequest<{
          bookings?: Booking[];
          payouts?: Array<Partial<Payout> & { id: string; booking_id: string }>;
        }>('/api/admin/bookings', { requireAuth: true, overrideToken }),
        apiRequest<{
          customers?: Array<Partial<CustomerProfile> & { auth_user_id: string }>;
        }>('/api/admin/customers', { requireAuth: true, overrideToken }),
        apiRequest<{ incidents?: SafetyIncident[] }>('/api/admin/disputes', {
          requireAuth: true,
          overrideToken,
        }),
        apiRequest<{
          settings?: Array<{ key: string; value: Record<string, unknown> }>;
          venues?: Array<Partial<ApprovedVenue> & { id: string }>;
        }>('/api/admin/config', { requireAuth: true, overrideToken }),
        apiRequest<{ auditLogs?: AuditLog[] }>('/api/admin/roles', {
          requireAuth: true,
          overrideToken,
        }),
      ]);

      if (compRes.ok && Array.isArray(compRes.data.companions)) {
        setCompanions(compRes.data.companions.map((c, idx) => normalizeCompanion(c, idx)));
      }

      if (bkRes.ok) {
        const fetchedBookings = Array.isArray(bkRes.data.bookings) ? bkRes.data.bookings : [];
        setBookings(fetchedBookings);

        const bkCompMap = new Map<string, string>();
        for (const bk of fetchedBookings) {
          bkCompMap.set(bk.id, bk.companion_id);
        }
        const fetchedPayouts = Array.isArray(bkRes.data.payouts) ? bkRes.data.payouts : [];
        setPayouts(
          fetchedPayouts.map((p) => ({
            id: p.id,
            booking_id: p.booking_id,
            companion_id: p.companion_id || bkCompMap.get(p.booking_id) || '',
            companion_name: p.companion_name || '',
            gross_base_paise: Number(p.gross_base_paise || 0),
            platform_commission_paise: Number(p.platform_commission_paise || 0),
            travel_allowance_paise: Number(p.travel_allowance_paise || 0),
            net_payable_paise: Number(p.net_payable_paise || 0),
            status: p.status === 'SETTLED' ? 'SETTLED' : 'PENDING_RECONCILIATION',
            created_at: p.created_at || '',
          }))
        );
      }

      if (custRes.ok && Array.isArray(custRes.data.customers)) {
        setCustomers(custRes.data.customers.map(normalizeCustomer));
      }

      if (dispRes.ok && Array.isArray(dispRes.data.incidents)) {
        setIncidents(dispRes.data.incidents);
      }

      if (cfgRes.ok) {
        if (Array.isArray(cfgRes.data.venues)) {
          setVenues(cfgRes.data.venues.map((v, idx) => normalizeVenue(v, idx)));
        }
        if (Array.isArray(cfgRes.data.settings)) {
          for (const row of cfgRes.data.settings) {
            if (!row || !row.value || typeof row.value !== 'object') continue;
            if (row.key === 'global_config') {
              const v = row.value;
              setGlobalConfig((prev) => ({
                bookingsEnabled: v.bookingsEnabled !== false,
                defaultTravelFeeINR: Number(v.defaultTravelFeeINR ?? prev.defaultTravelFeeINR),
                customerPlatformFeePct: Number(
                  v.customerPlatformFeePct ?? prev.customerPlatformFeePct
                ),
                gstPct: Number(v.gstPct ?? prev.gstPct),
                platformCommissionPct: Number(
                  v.platformCommissionPct ?? prev.platformCommissionPct
                ),
              }));
            } else if (row.key === 'platform_flags') {
              const v = row.value;
              setPlatformFlags({
                maintenanceMode: v.maintenanceMode === true,
                rollbackFrozen: v.rollbackFrozen === true,
                extensionsActive: v.extensionsActive === true,
                rankingVisibleInProduction: v.rankingVisibleInProduction === true,
              });
            } else if (row.key === 'marketplace_cities' && Array.isArray(row.value.items)) {
              setCities(row.value.items as CityConfig[]);
            } else if (row.key === 'marketplace_categories' && Array.isArray(row.value.items)) {
              setCategories(row.value.items as CategoryConfig[]);
            }
          }
        }
      }

      if (rolesRes.ok && Array.isArray(rolesRes.data.auditLogs)) {
        setAuditLogs(rolesRes.data.auditLogs);
      }
    },
    [apiMode]
  );

  // Hydrate public catalog from /api/public/catalog when in live mode
  const refreshPublicCatalog = useCallback(async (): Promise<void> => {
    if (apiMode !== 'live') return;
    if (publicCatalogInFlightRef.current) {
      await publicCatalogInFlightRef.current;
      return;
    }

    const requestPromise = (async (): Promise<void> => {
      try {
        const res = await apiRequest<{
          venues?: Array<Partial<ApprovedVenue> & { id: string }>;
          companions?: Array<Partial<Companion> & { id: string; companion_photos?: unknown }>;
          reviews?: Review[];
          availability?: AvailabilitySlot[];
          blockedDates?: BlockedDateRecord[];
          cities?: Array<string | (Partial<CityConfig> & { name: string })>;
          categories?: Array<string | (Partial<CategoryConfig> & { name: string })>;
          activeCities?: string[];
          activeCategories?: string[];
          pricing?: {
            defaultTravelFeeINR: number;
            customerPlatformFeePct: number;
            gstPct: number;
          };
          flags?: {
            bookingsEnabled: boolean;
            maintenanceMode: boolean;
            rollbackFrozen: boolean;
            rankingEnabled: boolean;
          };
        }>('/api/public/catalog');

        if (!res.ok) return;

        if (Array.isArray(res.data.venues)) {
          setVenues(res.data.venues.map((v, idx) => normalizeVenue(v, idx)));
        }
        if (Array.isArray(res.data.companions)) {
          const publicNormalized = res.data.companions.map((c, idx) => {
            const photos = Array.isArray(c.companion_photos)
              ? (c.companion_photos as Array<{
                  storage_path?: string | null;
                  moderation_status?: string | null;
                  is_primary?: boolean | null;
                } | null>)
              : [];
            const primary = photos.find(
              (p) => p && p.is_primary === true && p.moderation_status === 'APPROVED'
            );
            return normalizeCompanion(c, idx, {
              app_metadata_role: 'PARTNER',
              photoUrl: primary?.storage_path ?? undefined,
            });
          });
          setCompanions((prev) => {
            const publicIds = new Set(publicNormalized.map((c) => c.id));
            const extraOwn = prev.filter((c) => !publicIds.has(c.id));
            return [...extraOwn, ...publicNormalized];
          });
        }
        if (Array.isArray(res.data.reviews)) setReviews(res.data.reviews);
        if (Array.isArray(res.data.availability)) setAvailability(res.data.availability);
        if (Array.isArray(res.data.blockedDates)) setBlockedDates(res.data.blockedDates);
        if (Array.isArray(res.data.cities) && res.data.cities.length > 0) {
          setCities(
            res.data.cities.map((city, idx) => ({
              id: typeof city === 'string' ? `city-live-${idx + 1}` : city.id || `city-live-${idx + 1}`,
              name: typeof city === 'string' ? city : city.name,
              region: typeof city === 'string' ? 'Delhi NCR' : city.region || 'Delhi NCR',
              active: typeof city === 'string' ? true : city.active !== false,
            }))
          );
        } else if (Array.isArray(res.data.activeCities) && res.data.activeCities.length > 0) {
          setCities(
            res.data.activeCities.map((name, idx) => ({
              id: `city-live-${idx + 1}`,
              name,
              region: 'Delhi NCR',
              active: true,
            }))
          );
        }
        if (Array.isArray(res.data.categories) && res.data.categories.length > 0) {
          setCategories(
            res.data.categories.map((category, idx) => ({
              id:
                typeof category === 'string'
                  ? `cat-live-${idx + 1}`
                  : category.id || `cat-live-${idx + 1}`,
              name: typeof category === 'string' ? category : category.name,
              active: typeof category === 'string' ? true : category.active !== false,
            }))
          );
        } else if (
          Array.isArray(res.data.activeCategories) &&
          res.data.activeCategories.length > 0
        ) {
          setCategories(
            res.data.activeCategories.map((name, idx) => ({
              id: `cat-live-${idx + 1}`,
              name,
              active: true,
            }))
          );
        }
        if (res.data.pricing) {
          setGlobalConfig((prev) => ({
            ...prev,
            defaultTravelFeeINR: res.data.pricing!.defaultTravelFeeINR,
            customerPlatformFeePct: res.data.pricing!.customerPlatformFeePct,
            gstPct: res.data.pricing!.gstPct,
          }));
        }
        if (res.data.flags) {
          setGlobalConfig((prev) => ({
            ...prev,
            bookingsEnabled: res.data.flags!.bookingsEnabled,
          }));
          setPlatformFlags((prev) => ({
            ...prev,
            maintenanceMode: res.data.flags!.maintenanceMode,
            rollbackFrozen: res.data.flags!.rollbackFrozen,
            rankingVisibleInProduction: res.data.flags!.rankingEnabled,
          }));
        }
      } finally {
        publicCatalogInFlightRef.current = null;
      }
    })();

    publicCatalogInFlightRef.current = requestPromise;
    await requestPromise;
  }, [apiMode]);

  useEffect(() => {
    if (apiMode === 'live') void refreshPublicCatalog();
  }, [apiMode, refreshPublicCatalog]);

  // Persist Supabase Auth session across page refreshes in live mode
  useEffect(() => {
    if (apiMode !== 'live') return;
    const sb = getBrowserSupabase();
    if (!sb) return;

    let active = true;

    const applySession = async (session: Session | null): Promise<void> => {
      if (!active || partnerSignupInFlightRef.current) return;

      if (!session?.user) {
        hydrationLockRef.current = null;
        lastPartnerLookupRef.current = null;
        setCustomerSessionRaw(null);
        setPartnerSessionUserId(null);
        setAdminAuthenticated(false);
        setBookings([]);
        setPayouts([]);
        setUserBlocks([]);
        setChatMessages([]);
        setCustomers([]);
        setIncidents([]);
        setAuditLogs([]);
        return;
      }

      const token = session.access_token;
      if (hydrationLockRef.current?.token === token) {
        await hydrationLockRef.current.promise;
        return;
      }

      const user = session.user;
      const appMeta = (user.app_metadata || {}) as Record<string, unknown>;
      const userMeta = (user.user_metadata || {}) as Record<string, unknown>;
      // Normalize app_metadata.role (server-controlled, never user_metadata) so
      // lowercase provisioning (e.g. 'admin') cannot silently demote to CUSTOMER.
      const role =
        typeof appMeta.role === 'string' ? appMeta.role.trim().toUpperCase() : '';
      const adminRoleRaw =
        typeof appMeta.admin_role === 'string' ? appMeta.admin_role.trim().toUpperCase() : '';

      await runDeduplicatedHydration(token, async () => {
        if (!active) return;

        if (role === 'ADMIN' || isStaffRole(role) || isStaffRole(adminRoleRaw)) {
          setCustomerSessionRaw(null);
          setPartnerSessionUserId(null);
          setAdminAuthenticated(true);
          const sub =
            parseAdminSubRole(adminRoleRaw)
            || (typeof role === 'string' ? parseAdminSubRole(role) : null)
            || (role === 'ADMIN' ? 'SUPER_ADMIN' : null);
          if (sub) setAdminSubRole(sub);
          setAuthHydrating(false);
          setAdminHydrating(true);
          try {
            await hydrateAdminLive(token);
          } finally {
            setAdminHydrating(false);
          }
          return;
        }

        if (role === 'PARTNER') {
          setCustomerSessionRaw(null);
          setAdminAuthenticated(false);
          setPartnerSessionUserId(user.id);
          try {
            const hasProfile = await hydratePartnerLive(user.id, token);
            lastPartnerLookupRef.current = { token, hasProfile };
          } catch (err) {
            console.error('[auth] Partner hydration failed:', err);
            lastPartnerLookupRef.current = { token, hasProfile: false };
          }
          return;
        }

        // Non-admin user whose app_metadata.role is still 'CUSTOMER':
        // Check GET /api/partner/me so PENDING partner applicants keep their
        // partnerSessionUserId and render PartnerUnderReviewGate seamlessly.
        setAdminAuthenticated(false);
        let hasPartnerProfile = false;
        try {
          hasPartnerProfile = await hydratePartnerLive(user.id, token);
        } catch (err) {
          console.error('[auth] Partner lookup failed:', err);
        }
        lastPartnerLookupRef.current = { token, hasProfile: hasPartnerProfile };
        if (hasPartnerProfile) {
          setPartnerSessionUserId(user.id);
        } else {
          setPartnerSessionUserId(null);
        }

        const restoredCustomer = normalizeCustomer({
          auth_user_id: user.id,
          full_name: String(userMeta.full_name || user.email?.split('@')[0] || 'Customer'),
          email: user.email || '',
          phone: String(userMeta.phone || ''),
          age_verified: Boolean(userMeta.age_verified),
          status: 'ACTIVE',
        });
        setCustomerSessionRaw(restoredCustomer);
        try {
          await hydrateCustomerLive(user.id, token);
        } catch (err) {
          console.error('[auth] Customer hydration failed:', err);
        }
      });
    };

    void sb.auth
      .getSession()
      .then(async ({ data }) => {
        await applySession(data.session);
      })
      .catch((err) => {
        console.error('[auth] getSession failed:', err);
      })
      .finally(() => {
        if (active) setAuthHydrating(false);
      });

    const { data: authListener } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        passwordRecoveryActiveRef.current = true;
        setPasswordRecoveryActive(true);
        return;
      }
      if (event === 'SIGNED_OUT') {
        passwordRecoveryActiveRef.current = false;
        setPasswordRecoveryActive(false);
      } else if (passwordRecoveryActiveRef.current) {
        return;
      }
      void applySession(session).catch((err) => {
        console.error('[auth] onAuthStateChange applySession failed:', err);
      });
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [
    apiMode,
    hydrateAdminLive,
    hydrateCustomerLive,
    hydratePartnerLive,
    runDeduplicatedHydration,
  ]);

  const appendAuditLocal = (
    actor: string,
    role: string,
    action: string,
    entity: string
  ): void => {
    setAuditLogs((prev) => [
      {
        id: `LOG-${1000 + prev.length + 1}`,
        actor,
        role,
        action,
        entity,
        created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
      },
      ...prev,
    ]);
  };

  const isKillSwitchActive =
    !globalConfig.bookingsEnabled ||
    platformFlags.maintenanceMode ||
    platformFlags.rollbackFrozen;

  const activeCityNames = useMemo(
    () => cities.filter((c) => c.active).map((c) => c.name),
    [cities]
  );

  const activeCategoryNames = useMemo(
    () => categories.filter((c) => c.active).map((c) => c.name),
    [categories]
  );

  const activeVenues = useMemo(
    () =>
      venues.filter(
        (v) =>
          v.active &&
          (activeCityNames.length === 0 || activeCityNames.includes(v.locality))
      ),
    [venues, activeCityNames]
  );

  const customerSession = useMemo(() => {
    if (!customerSessionRaw) return null;
    return (
      customers.find((c) => c.auth_user_id === customerSessionRaw.auth_user_id) ||
      customerSessionRaw
    );
  }, [customerSessionRaw, customers]);

  const blockedCompanionIds = useMemo(() => {
    if (!customerSession) return new Set<string>();
    return new Set(
      userBlocks
        .filter(
          (b) => b.blocker_user_id === customerSession.auth_user_id && b.is_active
        )
        .map((b) => b.blocked_companion_id)
    );
  }, [userBlocks, customerSession]);

  const publicCatalogCompanions = useMemo(
    () =>
      companions.filter(
        (c) =>
          c.status === 'APPROVED' &&
          c.is_bookable &&
          (activeCityNames.length === 0 || activeCityNames.includes(c.locality)) &&
          !blockedCompanionIds.has(c.id)
      ),
    [companions, activeCityNames, blockedCompanionIds]
  );

  // Customer Auth & Actions
  const loginCustomer = async (email: string, password?: string): Promise<boolean> => {
    const sb = getBrowserSupabase();
    if (apiMode === 'live' && sb && password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        notify('error', '401 Auth Failed', error?.message || 'Invalid credentials.');
        return false;
      }
      const profile = normalizeCustomer({
        auth_user_id: data.user.id,
        full_name: String(data.user.user_metadata?.full_name || email.split('@')[0]),
        email: data.user.email || email,
        phone: String(data.user.user_metadata?.phone || ''),
        age_verified: Boolean(data.user.user_metadata?.age_verified),
        status: 'ACTIVE',
      });
      setCustomerSessionRaw(profile);
      const token = data.session?.access_token ?? null;
      await runDeduplicatedHydration(token, async () => {
        await hydrateCustomerLive(data.user.id, token);
      });
      notify('success', '200 Signed In', `Welcome back, ${profile.full_name}.`);
      return true;
    }

    const found = customers.find(
      (c) => c.email.trim().toLowerCase() === email.trim().toLowerCase()
    );
    if (!found) {
      notify('error', '401 Invalid Credentials', 'No customer account matches that email.');
      return false;
    }
    if (found.status === 'SUSPENDED') {
      appendAuditLocal(found.email, 'CUSTOMER', 'BLOCKED_SUSPENDED_LOGIN', found.auth_user_id);
      notify('error', '403 Account Suspended', 'This customer account is suspended.');
      return false;
    }
    setCustomerSessionRaw(found);
    notify('success', '200 Authenticated', `Signed in as ${found.full_name}.`);
    return true;
  };

  const registerCustomer = async (params: {
    fullName: string;
    email: string;
    phone: string;
    password?: string;
    ageConfirmed: boolean;
  }): Promise<boolean | 'verification_required'> => {
    if (!params.ageConfirmed) {
      notify('error', '400 Age Gate', 'You must confirm 18+ eligibility.');
      return false;
    }
    const cleanEmail = params.email.trim().toLowerCase();
    if (customers.some((c) => c.email.trim().toLowerCase() === cleanEmail)) {
      notify('error', '409 Email Exists', 'An account with this email already exists.');
      return false;
    }
    if (!/^\d{10}$/.test(params.phone.trim())) {
      notify('error', '400 Invalid Mobile', 'Enter a valid 10-digit mobile number.');
      return false;
    }

    const sb = getBrowserSupabase();
    if (apiMode === 'live' && sb && params.password) {
      const { data, error } = await sb.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          data: {
            full_name: params.fullName.trim(),
            phone: params.phone.trim(),
            age_verified: true,
          },
        },
      });
      if (error || !data.user) {
        notify('error', '400 Registration Failed', error?.message || 'Unable to register.');
        return false;
      }
      if (!data.session?.access_token) return 'verification_required';
      const created = normalizeCustomer({
        auth_user_id: data.user.id,
        full_name: params.fullName.trim(),
        email: cleanEmail,
        phone: params.phone.trim(),
        age_verified: true,
        status: 'ACTIVE',
      });
      setCustomers((prev) => [...prev, created]);
      setCustomerSessionRaw(created);
      notify('success', '201 Registered', '18+ Customer account created.');
      return true;
    }

    const created = normalizeCustomer({
      auth_user_id: `cust-uuid-${1000 + customers.length + 1}`,
      full_name: params.fullName.trim(),
      email: cleanEmail,
      phone: params.phone.trim(),
      age_verified: true,
      status: 'ACTIVE',
    });
    setCustomers((prev) => [...prev, created]);
    setCustomerSessionRaw(created);
    appendAuditLocal(created.email, 'CUSTOMER', 'REGISTER_18_PLUS_CUSTOMER', created.auth_user_id);
    notify('success', '201 Registered', '18+ Customer account created.');
    return true;
  };

  const logoutCustomer = async (): Promise<void> => {
    hydrationLockRef.current = null;
    lastPartnerLookupRef.current = null;
    const sb = getBrowserSupabase();
    if (sb) await sb.auth.signOut();
    setCustomerSessionRaw(null);
  };

  const updateCustomerPrefs = (notifBooking: boolean, notifSafety: boolean): void => {
    if (!customerSession) return;
    setCustomers((prev) =>
      prev.map((c) =>
        c.auth_user_id === customerSession.auth_user_id
          ? {
              ...c,
              notification_prefs: {
                ...c.notification_prefs,
                booking_updates: notifBooking,
                safety_alerts: notifSafety,
              },
            }
          : c
      )
    );
    notify('success', '200 Preferences Saved', 'Notification preferences updated.');
  };

  const createCustomerBooking = async (params: {
    companionId: string;
    venueId: string;
    activity: string;
    bookingDate: string;
    startTime: string;
    durationHours: number;
    consentAccepted: boolean;
  }): Promise<boolean> => {
    if (!customerSession) {
      notify('error', '401 Unauthorized', 'Sign in as a Customer first.');
      return false;
    }
    if (customerSession.status === 'SUSPENDED') {
      notify('error', '403 Account Suspended', 'Suspended accounts cannot create bookings.');
      return false;
    }
    if (isKillSwitchActive) {
      notify('error', '503 Service Unavailable', 'Bookings are currently paused.');
      return false;
    }

    if (apiMode === 'live') {
      const res = await apiRequest<{ booking: Booking }>('/api/customer/bookings', {
        method: 'POST',
        requireAuth: true,
        body: params,
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setBookings((prev) => [res.data.booking, ...prev]);
      notify('success', '201 Booking Requested', `${res.data.booking.id} created.`);
      return true;
    }

    const comp = companions.find((c) => c.id === params.companionId);
    const venue = activeVenues.find((v) => v.id === params.venueId);
    if (!comp || comp.status !== 'APPROVED' || !comp.is_bookable) {
      notify('error', '403 Unavailable', 'Companion is not approved or bookable.');
      return false;
    }
    if (
      !params.activity ||
      (activeCategoryNames.length > 0 && !activeCategoryNames.includes(params.activity)) ||
      !comp.activities.includes(params.activity)
    ) {
      notify('error', '400 Invalid Category', 'Selected activity category is disabled or unapproved.');
      return false;
    }
    if (!venue) {
      notify('error', '400 Invalid Venue', 'Select an active public commercial venue.');
      return false;
    }
    if (
      blockedDates.some(
        (b) => b.companion_id === comp.id && b.blocked_date === params.bookingDate
      )
    ) {
      notify('error', '409 Blocked Date', `${comp.name} is unavailable on ${params.bookingDate}.`);
      return false;
    }

    const startMin = timeToMinutes(params.startTime);
    const endMin = startMin + params.durationHours * 60;
    const dow = getISTWeekday(params.bookingDate);
    if (dow < 0) {
      notify('error', '400 Invalid Date', 'Booking date must be YYYY-MM-DD.');
      return false;
    }
    // Reject past dates/times in IST (+05:30) before any optimistic write.
    const meetupMs = Date.parse(`${params.bookingDate}T${params.startTime}:00+05:30`);
    if (!Number.isFinite(meetupMs) || meetupMs <= Date.now()) {
      notify('error', '400 Past DateTime', 'Select a future date and time (IST).');
      return false;
    }
    const compSlots = availability.filter(
      (s) => s.companion_id === comp.id && s.is_active
    );
    if (compSlots.length === 0) {
      notify(
        'error',
        '409 Outside Availability',
        `${comp.name} has no active availability windows for booking.`
      );
      return false;
    }
    const fits = compSlots.some(
      (s) =>
        s.day_of_week === dow &&
        startMin >= timeToMinutes(s.start_time) &&
        endMin <= timeToMinutes(s.end_time)
    );
    if (!fits) {
      notify(
        'error',
        '409 Outside Availability',
        `${comp.name} has no active slot on ${DAY_NAMES[dow]} for ${params.startTime}.`
      );
      return false;
    }

    const conflict = bookings.some((b) => {
      if (b.companion_id !== comp.id || b.booking_date !== params.bookingDate) return false;
      if (['CANCELLED', 'DECLINED', 'REFUNDED'].includes(b.status)) return false;
      const s = timeToMinutes(b.start_time);
      const e = s + b.duration_hours * 60;
      return startMin < e && endMin > s;
    });
    if (conflict) {
      notify('error', '409 Slot Conflict', 'Selected time overlaps an existing booking.');
      return false;
    }
    if (!params.consentAccepted) {
      notify('error', '400 Consent Required', 'Accept public-venue conduct rules first.');
      return false;
    }

    const ledger = computeBookingLedgerClient(
      comp.hourly_rate_paise,
      params.durationHours,
      globalConfig
    );
    const newId = `BK-${9023 + bookings.length}`;
    const newBk: Booking = {
      id: newId,
      customer_user_id: customerSession.auth_user_id,
      customer_name: customerSession.full_name,
      customer_email: customerSession.email,
      customer_phone: customerSession.phone,
      companion_id: comp.id,
      companion_name: comp.name,
      companion_tier: comp.tier,
      activity: params.activity,
      venue_id: venue.id,
      venue_name: venue.name,
      locality: venue.locality,
      booking_date: params.bookingDate,
      start_time: params.startTime,
      duration_hours: params.durationHours,
      hourly_rate_paise: comp.hourly_rate_paise,
      ...ledger,
      status: 'REQUESTED',
      idempotency_key: `IDEMP-${Date.now()}`,
      payment_provider: null,
      razorpay_order_id: null,
      razorpay_payment_id: null,
      razorpay_refund_id: null,
      refund_paise: 0,
      reviewed: false,
      created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };
    setBookings((prev) => [newBk, ...prev]);
    appendAuditLocal(
      customerSession.email,
      'CUSTOMER',
      'CREATE_BOOKING',
      `${newId} (${formatINR(ledger.total_paise)})`
    );
    notify('success', '201 Booking Requested', `${newId} sent to ${comp.name}.`);
    return true;
  };

  const verifyCustomerAccess = (bk: Booking): boolean => {
    if (!customerSession) {
      notify('error', '401 Unauthorized', 'Customer sign-in required.');
      return false;
    }
    if (customerSession.status === 'SUSPENDED') {
      notify('error', '403 Account Suspended', 'Your account is suspended.');
      return false;
    }
    if (bk.customer_user_id === null) {
      notify(
        'error',
        '409 ACCOUNT_LINK_REQUIRED',
        `${bk.id} is an unlinked legacy record. Link it in /admin/account-links first.`
      );
      return false;
    }
    if (bk.customer_user_id !== customerSession.auth_user_id) {
      appendAuditLocal(customerSession.email, 'CUSTOMER', 'DENIED_CROSS_USER_BOOKING', bk.id);
      notify('error', '403 Ownership Mismatch', 'Verified UUID does not own this booking.');
      return false;
    }
    return true;
  };

  const completeTestPayment = async (bookingId: string): Promise<boolean> => {
    if (isKillSwitchActive) {
      notify('error', '503 Service Unavailable', 'Checkout paused by platform kill-switch.');
      return false;
    }
    const bk = bookings.find((b) => b.id === bookingId);
    if (!bk || !verifyCustomerAccess(bk)) return false;

    if (apiMode === 'live') {
      const orderRes = await apiRequest<{
        orderId: string;
        amountPaise: number;
        currency: string;
        keyId: string;
      }>('/api/razorpay/create-order', {
        method: 'POST',
        requireAuth: true,
        body: { bookingId },
      });
      if (!orderRes.ok) {
        notify('error', orderRes.error.code, orderRes.error.error);
        return false;
      }

      const RazorpayCtor = (
        window as unknown as { Razorpay?: RazorpayConstructor }
      ).Razorpay;

      if (!RazorpayCtor) {
        notify(
          'error',
          'RAZORPAY_SDK_UNAVAILABLE',
          'Razorpay Checkout script did not load. Refresh the page and retry.'
        );
        return false;
      }

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (outcome: boolean): void => {
          if (settled) return;
          settled = true;
          resolve(outcome);
        };

        try {
          const rzp = new RazorpayCtor({
            key: orderRes.data.keyId,
            amount: orderRes.data.amountPaise,
            currency: orderRes.data.currency,
            order_id: orderRes.data.orderId,
            name: 'VERYA',
            description: `${bk.activity} • ${bk.companion_name}`,
            prefill: {
              name: customerSession?.full_name || bk.customer_name,
              email: customerSession?.email || bk.customer_email,
              contact: customerSession?.phone || bk.customer_phone,
            },
            theme: {
              color: '#FF7EB6',
            },
            handler: (response: RazorpaySuccessResponse) => {
              void (async () => {
                const verifyRes = await apiRequest<{
                  verified: boolean;
                  booking?: {
                    id: string;
                    status: Booking['status'];
                    razorpay_payment_id: string;
                  };
                }>('/api/razorpay/verify-payment', {
                  method: 'POST',
                  requireAuth: true,
                  body: {
                    bookingId,
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                  },
                });

                if (!verifyRes.ok || !verifyRes.data.verified) {
                  notify(
                    'error',
                    verifyRes.ok ? 'VERIFY_FAILED' : verifyRes.error.code,
                    verifyRes.ok
                      ? 'Payment signature verification failed.'
                      : verifyRes.error.error
                  );
                  finish(false);
                  return;
                }

                setBookings((prev) =>
                  prev.map((item) =>
                    item.id === bookingId
                      ? {
                          ...item,
                          status: 'CONFIRMED',
                          payment_provider: 'RAZORPAY',
                          razorpay_order_id: response.razorpay_order_id,
                          razorpay_payment_id: response.razorpay_payment_id,
                        }
                      : item
                  )
                );
                notify(
                  'success',
                  '200 Payment Verified',
                  `${bookingId} confirmed via Razorpay.`
                );
                finish(true);
              })();
            },
            modal: {
              ondismiss: () => {
                notify(
                  'error',
                  'PAYMENT_DISMISSED',
                  'Payment modal closed before completion.'
                );
                finish(false);
              },
            },
          });

          rzp.on('payment.failed', (failure: RazorpayFailureResponse) => {
            notify(
              'error',
              failure.error?.code || 'PAYMENT_FAILED',
              failure.error?.description ||
                'Razorpay payment failed. Please retry checkout.'
            );
            finish(false);
          });

          rzp.open();
        } catch {
          notify(
            'error',
            'CHECKOUT_OPEN_FAILED',
            'Unable to open Razorpay Checkout modal.'
          );
          finish(false);
        }
      });
    }

    const orderId = `order_rzp_test_${bk.id.replace('-', '')}`;
    const paymentId = `pay_rzp_test_${Date.now().toString().slice(-6)}`;
    setBookings((prev) =>
      prev.map((item) =>
        item.id === bk.id
          ? {
              ...item,
              status: 'CONFIRMED',
              payment_provider: 'RAZORPAY',
              razorpay_order_id: orderId,
              razorpay_payment_id: paymentId,
            }
          : item
      )
    );
    appendAuditLocal(
      customerSession?.email || 'customer',
      'CUSTOMER',
      'RAZORPAY_TEST_VERIFIED',
      `${bk.id} -> ${paymentId}`
    );
    notify('success', '200 Confirmed', `${bk.id} confirmed via Razorpay Test Mode.`);
    return true;
  };

  const customerCheckIn = async (bookingId: string): Promise<boolean> => {
    if (isKillSwitchActive) {
      notify('error', '503 Service Unavailable', 'Platform kill-switch / maintenance active.');
      return false;
    }
    const bk = bookings.find((b) => b.id === bookingId);
    if (!bk || !verifyCustomerAccess(bk)) return false;
    if (bk.status !== 'CONFIRMED') {
      notify('error', '409 Invalid State', 'Only CONFIRMED bookings can check in.');
      return false;
    }
    if (apiMode === 'live') {
      const res = await apiRequest<{ booking: Booking }>('/api/customer/bookings/checkin', {
        method: 'POST',
        requireAuth: true,
        body: { bookingId },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? res.data.booking : b)));
      notify('success', '200 Checked In', 'Checked in at approved venue.');
      return true;
    }
    setBookings((prev) =>
      prev.map((item) => (item.id === bk.id ? { ...item, status: 'CHECKED_IN' } : item))
    );
    appendAuditLocal(customerSession?.email || 'customer', 'CUSTOMER', 'VENUE_CHECKIN', bk.id);
    notify('success', '200 Checked In', `Checked in at ${bk.venue_name}.`);
    return true;
  };

  const cancelCustomerBooking = async (bookingId: string): Promise<boolean> => {
    const bk = bookings.find((b) => b.id === bookingId);
    if (!bk || !verifyCustomerAccess(bk)) return false;
    if (!['REQUESTED', 'PAYMENT_PENDING', 'CONFIRMED'].includes(bk.status)) {
      notify('error', '409 Cannot Cancel', 'Booking cannot be cancelled in its current state.');
      return false;
    }

    if (apiMode === 'live') {
      const res = await apiRequest<{ booking: Booking; refundPct: number; refundPaise: number }>(
        '/api/customer/bookings/cancel',
        { method: 'POST', requireAuth: true, body: { bookingId } }
      );
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? res.data.booking : b)));
      notify(
        'info',
        '200 Cancelled',
        `Cancelled (${res.data.refundPct}% eligible refund: ${formatINR(res.data.refundPaise)}).`
      );
      return true;
    }

    const wasPaid = bk.status === 'CONFIRMED' && Boolean(bk.razorpay_payment_id);
    const { refundPaise, refundPct } = wasPaid
      ? computeCancellationRefundPreview({
          bookingDate: bk.booking_date,
          startTime: bk.start_time,
          totalPaise: bk.total_paise,
          cancelledBy: 'CUSTOMER',
        })
      : { refundPaise: 0, refundPct: 0 as const };

    const nextStatus = wasPaid && refundPaise > 0 ? 'REFUND_PENDING' : 'CANCELLED';
    setBookings((prev) =>
      prev.map((item) =>
        item.id === bk.id ? { ...item, status: nextStatus, refund_paise: refundPaise } : item
      )
    );
    appendAuditLocal(
      customerSession?.email || 'customer',
      'CUSTOMER',
      'CANCEL_BOOKING',
      `${bk.id} (${refundPct}% -> ${refundPaise} paise)`
    );
    notify(
      'info',
      nextStatus === 'REFUND_PENDING' ? '202 Refund Queued' : '200 Cancelled',
      `${bk.id} -> ${nextStatus} (${refundPct}% eligible refund: ${formatINR(refundPaise)}).`
    );
    return true;
  };

  const submitVerifiedReview = async (
    bookingId: string,
    rating: number,
    text: string
  ): Promise<boolean> => {
    const bk = bookings.find((b) => b.id === bookingId);
    if (!bk || !verifyCustomerAccess(bk)) return false;
    if (bk.status !== 'COMPLETED' || bk.reviewed) {
      notify('error', '409 Review Blocked', 'Only unreviewed COMPLETED bookings qualify.');
      return false;
    }
    if (apiMode === 'live') {
      const res = await apiRequest<{ review: Review }>('/api/customer/reviews', {
        method: 'POST',
        requireAuth: true,
        body: { bookingId, rating, text },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setReviews((prev) => [res.data.review, ...prev]);
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? { ...b, reviewed: true } : b))
      );
      notify('success', '201 Review Published', 'Verified review saved.');
      return true;
    }

    const newRev: Review = {
      id: `REV-${Date.now()}`,
      booking_id: bk.id,
      companion_id: bk.companion_id,
      author_name: bk.customer_name,
      activity: bk.activity,
      rating,
      text: text.trim(),
      created_at: new Date().toISOString().slice(0, 10),
    };
    setReviews((prev) => [newRev, ...prev]);
    setBookings((prev) =>
      prev.map((b) => (b.id === bookingId ? { ...b, reviewed: true } : b))
    );
    setCompanions((prev) =>
      prev.map((c) => {
        if (c.id !== bk.companion_id) return c;
        const nextCnt = c.reviews_count + 1;
        const nextAvg =
          Math.round(((c.rating_avg * c.reviews_count + rating) / nextCnt) * 10) / 10;
        return { ...c, reviews_count: nextCnt, rating_avg: nextAvg };
      })
    );
    notify('success', '201 Review Published', 'Verified post-completion review published.');
    return true;
  };

  const fetchChatMessages = useCallback(
    async (bookingId: string): Promise<void> => {
      if (apiMode !== 'live' || !bookingId) return;
      const res = await apiRequest<{ messages?: ChatMessage[] }>(
        `/api/customer/chat?bookingId=${encodeURIComponent(bookingId)}`,
        { requireAuth: true }
      );
      if (!res.ok || !Array.isArray(res.data.messages)) return;
      const incoming = res.data.messages;
      setChatMessages((prev) => {
        const otherBookings = prev.filter((m) => m.booking_id !== bookingId);
        const byId = new Map<string, ChatMessage>();
        for (const msg of incoming) {
          byId.set(msg.id, msg);
        }
        return [...otherBookings, ...Array.from(byId.values())];
      });
    },
    [apiMode]
  );

  const sendChatMessage = async (
    bookingId: string,
    senderRole: 'CUSTOMER' | 'PARTNER',
    body: string
  ): Promise<void> => {
    if (senderRole === 'CUSTOMER' && customerSession?.status === 'SUSPENDED') {
      notify('error', '403 Account Suspended', 'Suspended accounts cannot send messages.');
      return;
    }
    if (apiMode === 'live') {
      const res = await apiRequest<{ message: ChatMessage }>('/api/customer/chat', {
        method: 'POST',
        requireAuth: true,
        body: { bookingId, body },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        if (res.status === 422) {
          await fetchChatMessages(bookingId);
        }
        return;
      }
      setChatMessages((prev) => [...prev, res.data.message]);
      return;
    }

    const unsafe =
      /(\b\d{10}\b|\+91|whatsapp|insta|instagram|telegram|hotel|private\s*room|flat|apartment|call\s*me)/i.test(
        body
      );
    if (unsafe) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `MSG-${Date.now()}`,
          booking_id: bookingId,
          sender_role: 'SYSTEM',
          body: 'Message blocked by VERYA Safety Guard: off-platform contact details or private venues are prohibited.',
          blocked_by_filter: true,
          created_at: new Date().toTimeString().slice(0, 5),
        },
      ]);
      setIncidents((prev) => [
        {
          id: `INC-${400 + prev.length + 1}`,
          booking_id: bookingId,
          reporter: `Moderated Chat (${senderRole})`,
          severity: 'HIGH',
          category: 'OFF_PLATFORM_OR_PRIVATE_VENUE',
          description: `Blocked unsafe message on ${bookingId}.`,
          status: 'OPEN',
          created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
        },
        ...prev,
      ]);
      notify('error', '422 Safety Filter', 'Unsafe message blocked & incident logged.');
      return;
    }

    setChatMessages((prev) => [
      ...prev,
      {
        id: `MSG-${Date.now()}`,
        booking_id: bookingId,
        sender_role: senderRole,
        body: body.trim(),
        blocked_by_filter: false,
        created_at: new Date().toTimeString().slice(0, 5),
      },
    ]);
  };

  const submitSafetyIncident = async (
    bookingId: string,
    severity: IncidentSeverity,
    description: string
  ): Promise<boolean> => {
    if (apiMode === 'live') {
      const res = await apiRequest<{ incident: SafetyIncident }>('/api/customer/incidents', {
        method: 'POST',
        requireAuth: true,
        body: { bookingId: bookingId || null, severity, description },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setIncidents((prev) => [res.data.incident, ...prev]);
      notify('success', '201 Logged', 'Safety incident routed to Admin Safety Queue.');
      return true;
    }

    const id = `INC-${400 + incidents.length + 1}`;
    setIncidents((prev) => [
      {
        id,
        booking_id: bookingId || 'GENERAL',
        reporter: customerSession?.email || 'customer@verya.internal',
        severity,
        category: 'CUSTOMER_SAFETY_REPORT',
        description: description.trim(),
        status: 'OPEN',
        created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
      },
      ...prev,
    ]);
    appendAuditLocal(
      customerSession?.email || 'customer',
      'CUSTOMER',
      'LOG_SAFETY_INCIDENT',
      `${id} (${bookingId || 'GENERAL'})`
    );
    notify('success', '201 Incident Logged', `${id} routed to Admin Safety Queue.`);
    return true;
  };

  const toggleBlockCompanion = async (
    companionId: string,
    reason?: string
  ): Promise<void> => {
    if (!customerSession) {
      notify('error', '401 Unauthorized', 'Sign in to report or block a companion.');
      return;
    }
    const currentlyBlocked = blockedCompanionIds.has(companionId);
    if (apiMode === 'live') {
      await apiRequest('/api/customer/blocks', {
        method: 'POST',
        requireAuth: true,
        body: { companionId, reason, active: !currentlyBlocked },
      });
    }
    setUserBlocks((prev) => {
      const filtered = prev.filter(
        (b) =>
          !(
            b.blocker_user_id === customerSession.auth_user_id &&
            b.blocked_companion_id === companionId
          )
      );
      if (currentlyBlocked) return filtered;
      return [
        ...filtered,
        {
          id: `BLK-${Date.now()}`,
          blocker_user_id: customerSession.auth_user_id,
          blocked_companion_id: companionId,
          reason: reason || 'User safety block',
          is_active: true,
        },
      ];
    });
    notify(
      'info',
      currentlyBlocked ? '200 Unblocked' : '200 Blocked',
      currentlyBlocked
        ? 'Companion removed from your block list.'
        : 'Companion blocked and hidden from your discovery & bookings.'
    );
  };

  // Partner Auth & Actions
  const loginPartner = async (
    authUserIdOrEmail: string,
    password?: string
  ): Promise<boolean> => {
    const sb = getBrowserSupabase();
    if (apiMode === 'live' && sb && password) {
      const { data, error } = await sb.auth.signInWithPassword({
        email: authUserIdOrEmail,
        password,
      });
      if (error || !data.user) {
        notify('error', '401 Partner Login Failed', error?.message || 'Invalid credentials.');
        return false;
      }

      const appMeta = (data.user.app_metadata || {}) as Record<string, unknown>;
      if (appMeta.role === 'ADMIN' || isStaffRole(appMeta.role) || isStaffRole(appMeta.admin_role)) {
        await sb.auth.signOut();
        notify(
          'error',
          '403 Partner Login Forbidden',
          'Admin and staff accounts must use the Admin Portal.'
        );
        return false;
      }

      const token = data.session?.access_token ?? null;
      await runDeduplicatedHydration(token, async () => {
        const hasProfile = await hydratePartnerLive(data.user.id, token);
        if (token) {
          lastPartnerLookupRef.current = { token, hasProfile };
        }
      });

      const foundProfile =
        token && lastPartnerLookupRef.current?.token === token
          ? lastPartnerLookupRef.current.hasProfile
          : false;

      if (!foundProfile) {
        notify(
          'info',
          '202 Partner Onboarding Required',
          'Authenticated, but no companion application exists. Complete Partner Onboarding.'
        );
        setPartnerSessionUserId(data.user.id);
        return true;
      }

      setPartnerSessionUserId(data.user.id);
      notify('success', '200 Partner Authenticated', 'Partner session active.');
      return true;
    }

    const found = companions.find((c) => c.auth_user_id === authUserIdOrEmail);
    if (!found || !found.auth_user_id) {
      notify(
        'error',
        '409 ACCOUNT_LINK_REQUIRED',
        'Unlinked legacy companion profile. Link UUID via /admin/account-links first.'
      );
      return false;
    }
    setPartnerSessionUserId(found.auth_user_id);
    notify('success', '200 Signed In', `Partner session: ${found.name}.`);
    return true;
  };

  const logoutPartner = async (): Promise<void> => {
    hydrationLockRef.current = null;
    lastPartnerLookupRef.current = null;
    const sb = getBrowserSupabase();
    if (sb) await sb.auth.signOut();
    setPartnerSessionUserId(null);
  };

  const applyAsPartner = async (params: {
    name: string;
    locality: string;
    tier: CompanionTier;
    hourlyRateINR: number;
    bio: string;
    boundaries: string;
    ageGroup: string;
    gender: string;
    languages: string[];
    activities: string[];
    email?: string;
    password?: string;
  }): Promise<boolean | 'verification_required'> => {
    const rule = guardrails[params.tier];
    if (
      !Number.isFinite(params.hourlyRateINR) ||
      params.hourlyRateINR < rule.minHourlyINR ||
      params.hourlyRateINR > rule.maxHourlyINR
    ) {
      notify(
        'error',
        '400 Rate Guardrail',
        `${params.tier} tier allows ₹${rule.minHourlyINR}–₹${rule.maxHourlyINR}/hr.`
      );
      return false;
    }

    const applicantAge = Number(params.ageGroup);
    if (!Number.isFinite(applicantAge) || applicantAge < 18) {
      notify(
        'error',
        '400 Age Gate',
        'Partner applicants must be 18 years of age or older.'
      );
      return false;
    }

    if (apiMode === 'live') {
      const sb = getBrowserSupabase();
      if (!sb) {
        notify('error', '500 Config Error', 'Supabase Auth client is not configured.');
        return false;
      }

      const existingSession = (await sb.auth.getSession()).data.session;
      let accessToken = existingSession?.access_token ?? null;
      let userId = existingSession?.user?.id ?? null;

      if (existingSession?.user) {
        const existingMeta = (existingSession.user.app_metadata || {}) as Record<string, unknown>;
        if (
          existingMeta.role === 'ADMIN'
          || isStaffRole(existingMeta.role)
          || isStaffRole(existingMeta.admin_role)
        ) {
          notify(
            'error',
            '403 Partner Onboarding Forbidden',
            'Admin and staff accounts cannot submit partner applications.'
          );
          return false;
        }
      }

      partnerSignupInFlightRef.current = true;
      try {
        if (!accessToken || !userId) {
          const cleanEmail = (params.email || '').trim().toLowerCase();
          const cleanPassword = params.password || '';
          if (!cleanEmail || cleanPassword.length < 8) {
            notify(
              'error',
              '400 Credentials Required',
              'Enter a valid email and password (min 8 characters) to register.'
            );
            return false;
          }

          const { data: signUpData, error: signUpErr } = await sb.auth.signUp({
            email: cleanEmail,
            password: cleanPassword,
            options: {
              data: {
                full_name: params.name.trim(),
              },
            },
          });

          if (signUpErr || !signUpData.user) {
            notify(
              'error',
              '400 Signup Failed',
              signUpErr?.message || 'Unable to create partner Auth account.'
            );
            return false;
          }

          if (!signUpData.session?.access_token) {
            return 'verification_required';
          }

          accessToken = signUpData.session.access_token;
          userId = signUpData.user.id;
        }

        // Prevent onAuthStateChange from racing before POST /api/partner/apply writes the row
        hydrationLockRef.current = { token: accessToken, promise: Promise.resolve() };
        lastPartnerLookupRef.current = { token: accessToken, hasProfile: true };

        const res = await apiRequest<{ application: Partial<Companion> & { id: string } }>(
          '/api/partner/apply',
          {
            method: 'POST',
            requireAuth: true,
            overrideToken: accessToken,
            body: {
              name: params.name,
              ageGroup: params.ageGroup,
              gender: params.gender,
              locality: params.locality,
              tier: params.tier,
              hourlyRateINR: params.hourlyRateINR,
              languages: params.languages,
              activities: params.activities,
              bio: params.bio,
              boundaries: params.boundaries,
            },
          }
        );

        if (!res.ok || !res.data.application) {
          hydrationLockRef.current = null;
          lastPartnerLookupRef.current = null;
          notify(
            'error',
            res.ok ? 'APPLY_FAILED' : res.error.code,
            res.ok ? 'Unable to submit partner application.' : res.error.error
          );
          return false;
        }

        const pendingProfile = normalizeCompanion(res.data.application, 0, {
          auth_user_id: userId,
          app_metadata_role: 'CUSTOMER',
          status: 'PENDING',
          is_bookable: false,
          bio: params.bio.trim(),
          boundaries: 'Strictly public commercial venues only.',
        });

        setCompanions((prev) => {
          const rest = prev.filter(
            (c) => c.id !== pendingProfile.id && c.auth_user_id !== userId
          );
          return [pendingProfile, ...rest];
        });
        setPartnerSessionUserId(userId);
        notify(
          'success',
          '201 Application Submitted',
          'Pending Admin verification. Upload your Govt ID to continue.'
        );
        return true;
      } finally {
        partnerSignupInFlightRef.current = false;
      }
    }

    const newUuid = `part-uuid-${2000 + companions.length + 1}`;
    const newId = `comp-${companions.length + 1}`;
    const created = normalizeCompanion(
      {
        id: newId,
        auth_user_id: newUuid,
        app_metadata_role: 'CUSTOMER',
        slug: `${params.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${newId}`,
        name: params.name.trim(),
        locality: params.locality,
        tier: params.tier,
        hourly_rate_paise: Math.round(params.hourlyRateINR * 100),
        activities: ['Coffee & conversation'],
        bio: params.bio.trim(),
        boundaries: 'Strictly public commercial venues only.',
        kyc_ref: `KYC-PENDING-${newId.toUpperCase()}`,
        id_verified: false,
        interview_passed: false,
        is_bookable: false,
        status: 'PENDING',
        avatar_bg: '#3F1426',
        portrait_hue: 'rose',
        radar_x_pct: 52,
        radar_y_pct: 46,
      },
      companions.length
    );
    setCompanions((prev) => [...prev, created]);
    setPartnerSessionUserId(newUuid);
    appendAuditLocal(params.name.trim(), 'APPLICANT', 'SUBMIT_PARTNER_APPLICATION', newId);
    notify(
      'info',
      '201 Application Submitted',
      'Status: PENDING. Admin approval required before Partner workspace unlocks.'
    );
    return true;
  };

  const savePartnerRate = async (hourlyRateINR: number): Promise<boolean> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner) return false;
    const rule = guardrails[partner.tier];
    if (
      !Number.isFinite(hourlyRateINR) ||
      hourlyRateINR < rule.minHourlyINR ||
      hourlyRateINR > rule.maxHourlyINR
    ) {
      notify(
        'error',
        '400 Guardrail Violation',
        `${partner.tier} tier allows ₹${rule.minHourlyINR}–₹${rule.maxHourlyINR}/hr.`
      );
      return false;
    }

    if (apiMode === 'live') {
      const res = await apiRequest('/api/partner/me', {
        method: 'PATCH',
        requireAuth: true,
        body: { hourlyRateINR },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
    }

    setCompanions((prev) =>
      prev.map((c) =>
        c.id === partner.id
          ? { ...c, hourly_rate_paise: Math.round(hourlyRateINR * 100) }
          : c
      )
    );
    appendAuditLocal(partner.name, 'PARTNER', 'PARTNER_UPDATE_RATE', `${partner.id} -> ₹${hourlyRateINR}/hr`);
    notify('success', '200 Rate Saved', `Hourly rate updated to ₹${hourlyRateINR}/hr.`);
    return true;
  };

  const savePartnerProfile = async (bio: string, boundaries: string): Promise<boolean> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner) return false;
    if (apiMode === 'live') {
      const res = await apiRequest('/api/partner/me', {
        method: 'PATCH',
        requireAuth: true,
        body: { bio, boundaries },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
    }
    setCompanions((prev) =>
      prev.map((c) =>
        c.id === partner.id ? { ...c, bio: bio.trim(), boundaries: boundaries.trim() } : c
      )
    );
    notify('success', '200 Profile Saved', 'Hosting bio & boundaries updated.');
    return true;
  };

  const togglePartnerBookable = async (): Promise<boolean> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner || partner.status !== 'APPROVED') return false;
    const nextVal = !partner.is_bookable;
    if (apiMode === 'live') {
      const res = await apiRequest('/api/partner/me', {
        method: 'PATCH',
        requireAuth: true,
        body: { isBookable: nextVal },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
    }
    setCompanions((prev) =>
      prev.map((c) => (c.id === partner.id ? { ...c, is_bookable: nextVal } : c))
    );
    notify('info', '200 Visibility Updated', nextVal ? 'Profile is now LIVE.' : 'Profile PAUSED.');
    return true;
  };

  const addPartnerAvailability = async (
    dayOfWeek: number,
    startTime: string,
    endTime: string
  ): Promise<boolean> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner) return false;
    const sMin = timeToMinutes(startTime);
    const eMin = timeToMinutes(endTime);
    if (sMin < 0 || eMin <= sMin) {
      notify('error', '400 Invalid Window', 'End time must exceed start time.');
      return false;
    }
    const overlaps = availability.some(
      (sl) =>
        sl.companion_id === partner.id &&
        sl.is_active &&
        sl.day_of_week === dayOfWeek &&
        sMin < timeToMinutes(sl.end_time) &&
        eMin > timeToMinutes(sl.start_time)
    );
    if (overlaps) {
      notify('error', '409 Overlap Exclusion', 'Overlaps an existing active window on that day.');
      return false;
    }

    if (apiMode === 'live') {
      const res = await apiRequest<{ slot: AvailabilitySlot }>('/api/partner/availability', {
        method: 'POST',
        requireAuth: true,
        body: { kind: 'slot', dayOfWeek, startTime, endTime },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setAvailability((prev) => [
        ...prev,
        {
          ...res.data.slot,
          companion_id: res.data.slot.companion_id || partner.id,
          start_time: String(res.data.slot.start_time).slice(0, 5),
          end_time: String(res.data.slot.end_time).slice(0, 5),
        },
      ]);
      notify('success', '201 Slot Saved', 'Weekly availability added.');
      return true;
    }

    setAvailability((prev) => [
      ...prev,
      {
        id: `av-${Date.now()}`,
        companion_id: partner.id,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        is_active: true,
      },
    ]);
    notify('success', '201 Slot Added', 'Weekly availability window saved.');
    return true;
  };

  const removePartnerAvailability = async (slotId: string): Promise<void> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner) return;
    if (apiMode === 'live') {
      await apiRequest(`/api/partner/availability?id=${encodeURIComponent(slotId)}`, {
        method: 'DELETE',
        requireAuth: true,
      });
    }
    setAvailability((prev) => prev.filter((s) => s.id !== slotId));
  };

  const addPartnerBlockedDate = async (
    blockedDate: string,
    reason?: string
  ): Promise<boolean> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner) return false;
    if (
      blockedDates.some(
        (b) => b.companion_id === partner.id && b.blocked_date === blockedDate
      )
    ) {
      notify('error', '409 Duplicate Date', 'Date is already blocked.');
      return false;
    }
    if (apiMode === 'live') {
      const res = await apiRequest<{ blockedDate: BlockedDateRecord }>('/api/partner/availability', {
        method: 'POST',
        requireAuth: true,
        body: { kind: 'blocked_date', blockedDate, reason },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setBlockedDates((prev) => [
        ...prev,
        {
          ...res.data.blockedDate,
          companion_id: res.data.blockedDate.companion_id || partner.id,
        },
      ]);
      notify('success', '201 Date Blocked', `${blockedDate} blocked.`);
      return true;
    }
    setBlockedDates((prev) => [
      ...prev,
      {
        id: `blk-${Date.now()}`,
        companion_id: partner.id,
        blocked_date: blockedDate,
        reason: reason || null,
      },
    ]);
    notify('success', '201 Date Blocked', `${blockedDate} blocked.`);
    return true;
  };

  const transitionPartnerBooking = async (
    bookingId: string,
    nextStatus: 'PAYMENT_PENDING' | 'DECLINED' | 'CHECKED_IN' | 'IN_PROGRESS' | 'COMPLETED'
  ): Promise<boolean> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner || partner.app_metadata_role !== 'PARTNER') {
      notify('error', '403 Partner Role Required', 'Approved PARTNER role required.');
      return false;
    }
    if (isKillSwitchActive) {
      notify('error', '503 Platform Paused', 'Platform kill-switch / maintenance active.');
      return false;
    }
    const bk = bookings.find((b) => b.id === bookingId);
    if (!bk || bk.companion_id !== partner.id) {
      notify('error', '403 Ownership Mismatch', 'You are not assigned to this booking.');
      return false;
    }

    if (apiMode === 'live') {
      const res = await apiRequest<{ booking: Booking }>('/api/partner/bookings/transition', {
        method: 'POST',
        requireAuth: true,
        body: { bookingId, nextStatus },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      setBookings((prev) =>
        prev.map((item) => (item.id === bookingId ? { ...item, status: nextStatus } : item))
      );
      if (nextStatus === 'COMPLETED' && partnerSessionUserId) {
        await hydratePartnerLive(partnerSessionUserId);
      }
      notify('success', '200 Updated', `${bookingId} -> ${nextStatus}.`);
      return true;
    }

    setBookings((prev) =>
      prev.map((item) => (item.id === bookingId ? { ...item, status: nextStatus } : item))
    );
    if (nextStatus === 'COMPLETED') {
      setPayouts((prev) => {
        if (prev.some((p) => p.booking_id === bookingId)) return prev;
        return [
          {
            id: `PAY-${800 + prev.length + 1}`,
            booking_id: bk.id,
            companion_id: partner.id,
            companion_name: partner.name,
            gross_base_paise: bk.subtotal_paise,
            platform_commission_paise: bk.platform_commission_paise,
            travel_allowance_paise: bk.travel_fee_paise,
            net_payable_paise: bk.companion_share_paise,
            status: 'PENDING_RECONCILIATION',
            created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
          },
          ...prev,
        ];
      });
      setCompanions((prev) =>
        prev.map((c) =>
          c.id === partner.id ? { ...c, completed_count: c.completed_count + 1 } : c
        )
      );
    }
    appendAuditLocal(partner.name, 'PARTNER', `PARTNER_TRANSITION_${nextStatus}`, bookingId);
    notify('success', '200 Updated', `${bookingId} moved to ${nextStatus}.`);
    return true;
  };

  const requestPartnerUploadUrl = async (
    kind: 'photo' | 'kyc',
    docType: 'GOVT_ID' | 'SELFIE_MATCH' | 'INTERVIEW_NOTE' = 'GOVT_ID'
  ): Promise<string | null> => {
    const partner = companions.find((c) => c.auth_user_id === partnerSessionUserId);
    if (!partner) return null;

    if (apiMode === 'live') {
      const endpoint =
        kind === 'photo'
          ? '/api/partner/photos/upload-url'
          : '/api/partner/verification/upload-url';
      const res = await apiRequest<{ storagePath: string }>(endpoint, {
        method: 'POST',
        requireAuth: true,
        body:
          kind === 'photo'
            ? { contentType: 'image/webp' }
            : { docType, contentType: 'application/pdf' },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return null;
      }
      return res.data.storagePath;
    }

    const simulatedPath =
      kind === 'photo'
        ? `${partner.id}/portrait-${Date.now()}.webp`
        : `${partner.id}/${docType.toLowerCase()}-${Date.now()}.pdf`;

    if (kind === 'kyc') {
      setVerificationDocs((prev) => [
        {
          id: `DOC-${900 + prev.length + 1}`,
          companion_id: partner.id,
          doc_type: docType,
          storage_path: simulatedPath,
          review_status: 'PENDING',
          created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
        },
        ...prev,
      ]);
      appendAuditLocal(partner.name, 'APPLICANT', 'UPLOAD_PRIVATE_KYC_DOC', simulatedPath);
    }
    notify('success', '201 Signed Upload URL', `Uploaded to ${simulatedPath}`);
    return simulatedPath;
  };

  // Admin Auth & Actions (Strict Server-Aligned RBAC)
  const canVerify =
    adminSubRole === 'SUPER_ADMIN' || adminSubRole === 'VERIFICATION_OFFICER';
  const canSafety =
    adminSubRole === 'SUPER_ADMIN' || adminSubRole === 'SAFETY_OFFICER';
  const canFinance =
    adminSubRole === 'SUPER_ADMIN' || adminSubRole === 'FINANCE_MANAGER';
  const isSuperAdmin = adminSubRole === 'SUPER_ADMIN';

  const loginAdmin = async (email?: string, password?: string): Promise<boolean> => {
    const sb = getBrowserSupabase();
    if (apiMode === 'live' && sb && email && password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        notify('error', '401 Admin Auth Failed', error?.message || 'Invalid credentials.');
        return false;
      }
      const meta = (data.user.app_metadata || {}) as Record<string, unknown>;
      if (meta.role !== 'ADMIN' && !isStaffRole(meta.role) && !isStaffRole(meta.admin_role)) {
        hydrationLockRef.current = null;
        lastPartnerLookupRef.current = null;
        await sb.auth.signOut();
        notify('error', '403 Forbidden', 'Account lacks ADMIN app_metadata role.');
        return false;
      }
      setAdminAuthenticated(true);
      const sub =
        parseAdminSubRole(meta.admin_role)
        || (typeof meta.role === 'string' ? parseAdminSubRole(meta.role) : null)
        || (meta.role === 'ADMIN' ? 'SUPER_ADMIN' : null);
      if (sub) setAdminSubRole(sub);
      const token = data.session?.access_token ?? null;
      await runDeduplicatedHydration(token, async () => {
        await hydrateAdminLive(token);
      });
      return true;
    }
    setAdminAuthenticated(true);
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'ADMIN_JWT_LOGIN', '/admin');
    return true;
  };

  const logoutAdmin = async (): Promise<void> => {
    hydrationLockRef.current = null;
    lastPartnerLookupRef.current = null;
    const sb = getBrowserSupabase();
    if (sb) await sb.auth.signOut();
    setAdminAuthenticated(false);
  };

  const notifyApiError = (res: { status: number; error: ApiError }) => {
    console.error('[admin] API request failed', res.status, res.error);
    notify('error', `${res.status} ${res.error.code}`, res.error.error);
  };

  const adminToggleVerifyFlag = async (
    companionId: string,
    field: 'id_verified' | 'interview_passed'
  ): Promise<void> => {
    if (!canVerify) {
      appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'DENIED_VERIFY_FLAG', companionId);
      notify('error', '403 Forbidden', 'VERIFICATION_OFFICER or SUPER_ADMIN required.');
      return;
    }
    const target = companions.find((c) => c.id === companionId);
    if (!target) return;
    const nextVal = !target[field];
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/companions', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          companionId,
          [field === 'id_verified' ? 'idVerified' : 'interviewPassed']: nextVal,
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setCompanions((prev) =>
      prev.map((c) => (c.id === companionId ? { ...c, [field]: nextVal } : c))
    );
  };

  const adminApproveCompanion = async (companionId: string): Promise<boolean> => {
    if (!canVerify) {
      appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'DENIED_APPROVE_PARTNER', companionId);
      notify('error', '403 Forbidden', 'VERIFICATION_OFFICER or SUPER_ADMIN required.');
      return false;
    }
    const comp = companions.find((c) => c.id === companionId);
    if (!comp) return false;
    if (!comp.id_verified || !comp.interview_passed) {
      appendAuditLocal(
        `admin:${adminSubRole}`,
        adminSubRole,
        'BLOCKED_UNVERIFIED_APPROVAL',
        companionId
      );
      notify(
        'error',
        '400 QA Gate Blocked',
        'Both ID Verification and Interview check must pass before approval.'
      );
      return false;
    }

    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/companions', {
        method: 'PATCH',
        requireAuth: true,
        body: { companionId, status: 'APPROVED' },
      });
      if (!res.ok) {
        notifyApiError(res);
        return false;
      }
    }

    setCompanions((prev) =>
      prev.map((c) =>
        c.id === companionId
          ? { ...c, status: 'APPROVED', is_bookable: true, app_metadata_role: 'PARTNER' }
          : c
      )
    );
    appendAuditLocal(
      `admin:${adminSubRole}`,
      adminSubRole,
      'APPROVE_PARTNER_AND_PROMOTE_ROLE',
      `${companionId} -> app_metadata.role=PARTNER`
    );
    notify(
      'success',
      '200 Approved & Promoted',
      `${comp.name} approved and promoted to PARTNER role.`
    );
    return true;
  };

  const adminSuspendCompanion = async (companionId: string): Promise<void> => {
    if (!canVerify && !canSafety) {
      notify('error', '403 Forbidden', 'Insufficient RBAC role.');
      return;
    }
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/companions', {
        method: 'PATCH',
        requireAuth: true,
        body: { companionId, status: 'SUSPENDED' },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setCompanions((prev) =>
      prev.map((c) =>
        c.id === companionId ? { ...c, status: 'SUSPENDED', is_bookable: false } : c
      )
    );
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'SUSPEND_PARTNER', companionId);
    notify('info', '200 Suspended', `${companionId} suspended.`);
  };

  const adminGenerateSignedKycUrl = async (
    companionId: string,
    storagePath: string
  ): Promise<string | null> => {
    if (!canVerify) {
      appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'DENIED_KYC_SIGNED_URL', companionId);
      notify('error', '403 Forbidden', 'VERIFICATION_OFFICER or SUPER_ADMIN required.');
      return null;
    }
    if (apiMode === 'live') {
      const res = await apiRequest<{ signedUrl: string }>(
        '/api/admin/verifications/signed-url',
        { method: 'POST', requireAuth: true, body: { companionId, storagePath } }
      );
      if (!res.ok) {
        notifyApiError(res);
        return null;
      }
      return res.data.signedUrl;
    }
    appendAuditLocal(
      `admin:${adminSubRole}`,
      adminSubRole,
      'GENERATE_60S_SIGNED_KYC_URL',
      storagePath
    );
    notify('info', '200 Signed URL (60s)', 'Private KYC signed URL generated and audited.');
    return `https://storage.supabase.internal/kyc-documents/${storagePath}?token=signed_60s`;
  };

  const adminLinkAccountUuid = async (
    targetType: 'BOOKING_CUSTOMER' | 'COMPANION_PARTNER',
    recordId: string,
    authUserId: string
  ): Promise<boolean> => {
    if (!isSuperAdmin) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN only.');
      return false;
    }
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/account-links', {
        method: 'POST',
        requireAuth: true,
        body: { targetType, recordId, authUserId },
      });
      if (!res.ok) {
        notifyApiError(res);
        return false;
      }
    }

    if (targetType === 'BOOKING_CUSTOMER') {
      setBookings((prev) =>
        prev.map((b) => (b.id === recordId ? { ...b, customer_user_id: authUserId } : b))
      );
    } else {
      setCompanions((prev) =>
        prev.map((c) => (c.id === recordId ? { ...c, auth_user_id: authUserId } : c))
      );
    }
    appendAuditLocal(
      `admin:${adminSubRole}`,
      'SUPER_ADMIN',
      `LINK_${targetType}`,
      `${recordId} -> ${authUserId}`
    );
    notify('success', '200 Linked', `${recordId} linked to ${authUserId}.`);
    return true;
  };

  const adminToggleCustomerStatus = async (authUserId: string): Promise<void> => {
    if (!canSafety) {
      notify('error', '403 Forbidden', 'SAFETY_OFFICER or SUPER_ADMIN required.');
      return;
    }
    const target = customers.find((c) => c.auth_user_id === authUserId);
    if (!target) return;
    const nextStatus: CustomerStatus = target.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/customers', {
        method: 'PATCH',
        requireAuth: true,
        body: { authUserId, status: nextStatus },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setCustomers((prev) =>
      prev.map((c) => (c.auth_user_id === authUserId ? { ...c, status: nextStatus } : c))
    );
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, `CUSTOMER_${nextStatus}`, authUserId);
    notify('info', `200 ${nextStatus}`, `${target.full_name} is now ${nextStatus}.`);
  };

  const adminToggleCity = async (cityId: string): Promise<void> => {
    if (!isSuperAdmin) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN only.');
      return;
    }
    const next = cities.map((c) => (c.id === cityId ? { ...c, active: !c.active } : c));
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_cities',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setCities(next);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'TOGGLE_CITY', cityId);
  };

  const adminAddCity = async (name: string): Promise<void> => {
    if (!isSuperAdmin || !name.trim()) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN + valid city name required.');
      return;
    }
    const next: CityConfig[] = [
      ...cities,
      { id: `city-${Date.now()}`, name: name.trim(), region: 'Delhi NCR', active: true },
    ];
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_cities',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setCities(next);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'ADD_CITY', name.trim());
    notify('success', '201 City Added', `${name.trim()} added.`);
  };

  const adminAddVenue = async (
    name: string,
    locality: string,
    address: string,
    lat?: number | null,
    lng?: number | null,
    geofenceRadiusM = 300
  ): Promise<void> => {
    if (!isSuperAdmin || !name.trim() || !address.trim()) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN + venue name and address required.');
      return;
    }
    const id = `ven-${Date.now()}`;
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPSERT_VENUE',
          venue: {
            id,
            name: name.trim(),
            locality,
            address: address.trim(),
            active: true,
            lat: lat ?? null,
            lng: lng ?? null,
            geofence_radius_m: geofenceRadiusM,
          },
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setVenues((prev) => [
      ...prev,
      {
        id,
        name: name.trim(),
        locality,
        address: address.trim(),
        category: 'Commercial Plaza',
        active: true,
        lat: lat ?? null,
        lng: lng ?? null,
        geofence_radius_m: geofenceRadiusM,
        svg_x: 200,
        svg_y: 155,
      },
    ]);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'ADD_VENUE', name.trim());
    notify('success', '201 Venue Added', `${name.trim()} added.`);
  };

  const adminToggleVenue = async (venueId: string): Promise<void> => {
    if (!isSuperAdmin) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN only.');
      return;
    }
    const target = venues.find((v) => v.id === venueId);
    if (!target) return;
    const nextActive = !target.active;
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: { action: 'TOGGLE_VENUE', venueId, active: nextActive },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setVenues((prev) =>
      prev.map((v) => (v.id === venueId ? { ...v, active: nextActive } : v))
    );
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'TOGGLE_VENUE', venueId);
  };

  const adminToggleCategory = async (categoryId: string): Promise<void> => {
    if (!isSuperAdmin) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN only.');
      return;
    }
    const next = categories.map((c) =>
      c.id === categoryId ? { ...c, active: !c.active } : c
    );
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_categories',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setCategories(next);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'TOGGLE_CATEGORY', categoryId);
  };

  const adminAddCategory = async (name: string): Promise<void> => {
    if (!isSuperAdmin || !name.trim()) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN + valid category required.');
      return;
    }
    const next: CategoryConfig[] = [
      ...categories,
      { id: `cat-${Date.now()}`, name: name.trim(), active: true },
    ];
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_categories',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setCategories(next);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'ADD_CATEGORY', name.trim());
    notify('success', '201 Category Added', `${name.trim()} added.`);
  };

  const adminUpdatePricing = async (nextCfg: GlobalConfig): Promise<void> => {
    if (!isSuperAdmin && !canFinance) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN or FINANCE_MANAGER required.');
      return;
    }
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'global_config',
          value: nextCfg as unknown as Record<string, unknown>,
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setGlobalConfig(nextCfg);
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'UPDATE_GLOBAL_PRICING', 'global_config');
    notify('success', '200 Pricing Updated', 'Live pricing & commission rules updated.');
  };

  const adminSettlePayout = async (payoutId: string): Promise<boolean> => {
    if (!canFinance) {
      notify('error', '403 Forbidden', 'FINANCE_MANAGER or SUPER_ADMIN required.');
      return false;
    }
    const payout = payouts.find((p) => p.id === payoutId);
    if (!payout) return false;
    const hasLinkedIncident = incidents.some(
      (i) =>
        i.booking_id === payout.booking_id &&
        i.status === 'OPEN' &&
        ['HIGH', 'CRITICAL'].includes(i.severity)
    );
    if (hasLinkedIncident) {
      notify(
        'error',
        '409 Safety Hold',
        `Blocked: linked booking ${payout.booking_id} has an OPEN HIGH/CRITICAL incident.`
      );
      return false;
    }
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/payouts/settle', {
        method: 'POST',
        requireAuth: true,
        body: { payoutId },
      });
      if (!res.ok) {
        notifyApiError(res);
        return false;
      }
    }
    setPayouts((prev) =>
      prev.map((p) => (p.id === payoutId ? { ...p, status: 'SETTLED' } : p))
    );
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'SETTLE_PAYOUT', payoutId);
    notify('success', '200 Settled', `${payoutId} marked SETTLED.`);
    return true;
  };

  const adminProcessRefund = async (bookingId: string): Promise<boolean> => {
    if (!canFinance) {
      notify('error', '403 Forbidden', 'FINANCE_MANAGER or SUPER_ADMIN required.');
      return false;
    }
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/refunds/process', {
        method: 'POST',
        requireAuth: true,
        body: { bookingId },
      });
      if (!res.ok) {
        notifyApiError(res);
        return false;
      }
    }
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? { ...b, status: 'REFUNDED', razorpay_refund_id: `rfnd_${Date.now()}` }
          : b
      )
    );
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'AUTHORISE_RAZORPAY_REFUND', bookingId);
    notify('success', '200 Refunded', `${bookingId} refunded.`);
    return true;
  };

  const adminResolveIncident = async (incidentId: string): Promise<void> => {
    if (!canSafety) {
      notify('error', '403 Forbidden', 'SAFETY_OFFICER or SUPER_ADMIN required.');
      return;
    }
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/disputes', {
        method: 'PATCH',
        requireAuth: true,
        body: { incidentId, status: 'RESOLVED' },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setIncidents((prev) =>
      prev.map((i) => (i.id === incidentId ? { ...i, status: 'RESOLVED' } : i))
    );
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'RESOLVE_INCIDENT', incidentId);
    notify('success', '200 Resolved', `${incidentId} resolved.`);
  };

  const adminToggleKillSwitch = async (
    key: 'bookingsEnabled' | 'maintenanceMode' | 'rollbackFrozen'
  ): Promise<void> => {
    if (!isSuperAdmin) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN only.');
      return;
    }
    if (key === 'bookingsEnabled') {
      const next = { ...globalConfig, bookingsEnabled: !globalConfig.bookingsEnabled };
      if (apiMode === 'live') {
        const res = await apiRequest('/api/admin/config', {
          method: 'PATCH',
          requireAuth: true,
          body: {
            action: 'UPDATE_SETTING',
            key: 'global_config',
            value: next as unknown as Record<string, unknown>,
          },
        });
        if (!res.ok) {
          notifyApiError(res);
          return;
        }
      }
      setGlobalConfig(next);
      appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'TOGGLE_BOOKINGS_ENABLED', String(next.bookingsEnabled));
      return;
    }

    const nextFlags = { ...platformFlags, [key]: !platformFlags[key] };
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'platform_flags',
          value: nextFlags as unknown as Record<string, unknown>,
        },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    setPlatformFlags(nextFlags);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', `TOGGLE_${key.toUpperCase()}`, String(nextFlags[key]));
  };

  const adminAssignSubRole = async (
    targetUuid: string,
    role: AdminSubRole
  ): Promise<void> => {
    if (!isSuperAdmin) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN only.');
      return;
    }
    if (apiMode === 'live') {
      const res = await apiRequest('/api/admin/roles', {
        method: 'POST',
        requireAuth: true,
        body: { authUserId: targetUuid, adminRole: role },
      });
      if (!res.ok) {
        notifyApiError(res);
        return;
      }
    }
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'ASSIGN_ADMIN_ROLE', `${targetUuid} -> ${role}`);
    notify('success', '200 Role Updated', `Assigned ${role} to ${targetUuid}.`);
  };

  return (
    <PlatformContext.Provider
      value={{
        apiMode,
        ambientMotion,
        setAmbientMotion,
        lang,
        setLang,
        toast,
        notify,
        globalConfig,
        platformFlags,
        rankingConfig,
        cities,
        categories,
        guardrails,
        venues,
        companions,
        availability,
        blockedDates,
        customers,
        bookings,
        bookingEvents,
        payouts,
        reviews,
        incidents,
        auditLogs,
        verificationDocs,
        chatMessages,
        userBlocks,
        isKillSwitchActive,
        activeCityNames,
        activeCategoryNames,
        activeVenues,
        publicCatalogCompanions,
        refreshPublicCatalog,
        authHydrating,
        adminHydrating,
        passwordRecoveryActive,
        customerSession,
        partnerSessionUserId,
        adminAuthenticated,
        adminSubRole,
        setAdminSubRole,
        loginCustomer,
        registerCustomer,
        logoutCustomer,
        updateCustomerPrefs,
        createCustomerBooking,
        completeTestPayment,
        customerCheckIn,
        cancelCustomerBooking,
        submitVerifiedReview,
        fetchChatMessages,
        sendChatMessage,
        submitSafetyIncident,
        toggleBlockCompanion,
        loginPartner,
        logoutPartner,
        applyAsPartner,
        savePartnerRate,
        savePartnerProfile,
        togglePartnerBookable,
        addPartnerAvailability,
        removePartnerAvailability,
        addPartnerBlockedDate,
        transitionPartnerBooking,
        requestPartnerUploadUrl,
        loginAdmin,
        logoutAdmin,
        adminToggleVerifyFlag,
        adminApproveCompanion,
        adminSuspendCompanion,
        adminGenerateSignedKycUrl,
        adminLinkAccountUuid,
        adminToggleCustomerStatus,
        adminToggleCity,
        adminAddCity,
        adminAddVenue,
        adminToggleVenue,
        adminToggleCategory,
        adminAddCategory,
        adminUpdatePricing,
        adminSettlePayout,
        adminProcessRefund,
        adminResolveIncident,
        adminToggleKillSwitch,
        adminAssignSubRole,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
