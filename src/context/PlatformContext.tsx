import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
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
import { getBrowserSupabase } from '../services/supabaseClient';
import {
  DAY_NAMES,
  computeBookingLedgerClient,
  computeCancellationRefundPreview,
  formatINR,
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

  // Auth sessions (isolated per environment)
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
  }) => Promise<boolean>;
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
  }) => Promise<boolean>;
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
  adminAddVenue: (name: string, locality: string, address: string) => Promise<void>;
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
  const [rankingConfig, setRankingConfig] = useState<RankingConfig>(SEED_RANKING_CONFIG);
  const [cities, setCities] = useState<CityConfig[]>(SEED_CITIES);
  const [categories, setCategories] = useState<CategoryConfig[]>(SEED_CATEGORIES);
  const [guardrails] = useState<Record<CompanionTier, TierGuardrail>>(SEED_GUARDRAILS);
  const [venues, setVenues] = useState<ApprovedVenue[]>(SEED_VENUES);
  const [companions, setCompanions] = useState<Companion[]>(SEED_COMPANIONS);
  const [availability, setAvailability] = useState<AvailabilitySlot[]>(SEED_AVAILABILITY);
  const [blockedDates, setBlockedDates] = useState<BlockedDateRecord[]>(SEED_BLOCKED_DATES);
  const [customers, setCustomers] = useState<CustomerProfile[]>(SEED_CUSTOMERS);
  const [bookings, setBookings] = useState<Booking[]>(SEED_BOOKINGS);
  const [bookingEvents, setBookingEvents] = useState<BookingEvent[]>(SEED_BOOKING_EVENTS);
  const [payouts, setPayouts] = useState<Payout[]>(SEED_PAYOUTS);
  const [reviews, setReviews] = useState<Review[]>(SEED_REVIEWS);
  const [incidents, setIncidents] = useState<SafetyIncident[]>(SEED_INCIDENTS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(SEED_AUDIT_LOGS);
  const [verificationDocs, setVerificationDocs] = useState<VerificationDoc[]>(SEED_VERIFICATION_DOCS);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(SEED_CHAT);
  const [userBlocks, setUserBlocks] = useState<UserBlock[]>(SEED_BLOCKS);

  const [customerSessionRaw, setCustomerSessionRaw] = useState<CustomerProfile | null>(
    apiMode === 'demo' ? SEED_CUSTOMERS[0] : null
  );
  const [partnerSessionUserId, setPartnerSessionUserId] = useState<string | null>(
    apiMode === 'demo' ? 'part-uuid-2001' : null
  );
  const [adminAuthenticated, setAdminAuthenticated] = useState<boolean>(apiMode === 'demo');
  const [adminSubRole, setAdminSubRole] = useState<AdminSubRole>('SUPER_ADMIN');

  const notify = (type: ToastNotice['type'], code: string, message: string): void => {
    setToast({ type, code, message });
  };

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Hydrate public catalog from /api/public/catalog when in live mode
  useEffect(() => {
    if (apiMode !== 'live') return;
    void (async () => {
      const res = await apiRequest<{
        venues?: ApprovedVenue[];
        companions?: Companion[];
        reviews?: Review[];
        availability?: AvailabilitySlot[];
        blockedDates?: BlockedDateRecord[];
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

      if (res.ok) {
        if (Array.isArray(res.data.venues) && res.data.venues.length > 0) {
          setVenues(
            res.data.venues.map((v, idx) => ({
              ...v,
              svg_x: v.svg_x ?? 96 + idx * 68,
              svg_y: v.svg_y ?? 84 + (idx % 3) * 52,
            }))
          );
        }
        if (Array.isArray(res.data.companions) && res.data.companions.length > 0) {
          const hues: Companion['portrait_hue'][] = ['rose', 'violet', 'amber', 'crimson'];
          setCompanions(
            res.data.companions.map((c, idx) => ({
              ...c,
              auth_user_id: c.auth_user_id ?? null,
              app_metadata_role: 'PARTNER',
              portrait_hue: c.portrait_hue ?? hues[idx % hues.length],
              rating_avg: c.rating_avg ?? 4.9,
              reviews_count: c.reviews_count ?? 12,
              completed_count: c.completed_count ?? 14,
              radar_x_pct: c.radar_x_pct ?? 24 + idx * 18,
              radar_y_pct: c.radar_y_pct ?? 26 + (idx % 3) * 16,
            }))
          );
        }
        if (Array.isArray(res.data.reviews)) setReviews(res.data.reviews);
        if (Array.isArray(res.data.availability)) setAvailability(res.data.availability);
        if (Array.isArray(res.data.blockedDates)) setBlockedDates(res.data.blockedDates);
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
      }
    })();
  }, [apiMode]);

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
    () => venues.filter((v) => v.active && activeCityNames.includes(v.locality)),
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
          activeCityNames.includes(c.locality) &&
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
      const profile: CustomerProfile = {
        auth_user_id: data.user.id,
        full_name: String(data.user.user_metadata?.full_name || email.split('@')[0]),
        email: data.user.email || email,
        phone: String(data.user.user_metadata?.phone || ''),
        age_verified: Boolean(data.user.user_metadata?.age_verified),
        status: 'ACTIVE',
        notification_prefs: {
          booking_updates: true,
          chat_alerts: true,
          safety_alerts: true,
          promotions: false,
        },
      };
      setCustomerSessionRaw(profile);
      const bkRes = await apiRequest<{ bookings: Booking[] }>('/api/customer/bookings', {
        requireAuth: true,
      });
      if (bkRes.ok) setBookings(bkRes.data.bookings);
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
  }): Promise<boolean> => {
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
      const created: CustomerProfile = {
        auth_user_id: data.user.id,
        full_name: params.fullName.trim(),
        email: cleanEmail,
        phone: params.phone.trim(),
        age_verified: true,
        status: 'ACTIVE',
        notification_prefs: {
          booking_updates: true,
          chat_alerts: true,
          safety_alerts: true,
          promotions: false,
        },
      };
      setCustomers((prev) => [...prev, created]);
      setCustomerSessionRaw(created);
      notify('success', '201 Registered', '18+ Customer account created.');
      return true;
    }

    const created: CustomerProfile = {
      auth_user_id: `cust-uuid-${1000 + customers.length + 1}`,
      full_name: params.fullName.trim(),
      email: cleanEmail,
      phone: params.phone.trim(),
      age_verified: true,
      status: 'ACTIVE',
      notification_prefs: {
        booking_updates: true,
        chat_alerts: true,
        safety_alerts: true,
        promotions: false,
      },
    };
    setCustomers((prev) => [...prev, created]);
    setCustomerSessionRaw(created);
    appendAuditLocal(created.email, 'CUSTOMER', 'REGISTER_18_PLUS_CUSTOMER', created.auth_user_id);
    notify('success', '201 Registered', '18+ Customer account created.');
    return true;
  };

  const logoutCustomer = async (): Promise<void> => {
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
    if (!params.activity || !activeCategoryNames.includes(params.activity) || !comp.activities.includes(params.activity)) {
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
    const compSlots = availability.filter(
      (s) => s.companion_id === comp.id && s.is_active
    );
    if (compSlots.length > 0) {
      const dow = new Date(`${params.bookingDate}T00:00:00+05:30`).getDay();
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
      const orderRes = await apiRequest<{ orderId: string; amountPaise: number; currency: string; keyId: string }>(
        '/api/razorpay/create-order',
        { method: 'POST', requireAuth: true, body: { bookingId } }
      );
      if (!orderRes.ok) {
        notify('error', orderRes.error.code, orderRes.error.error);
        return false;
      }
      notify('info', '200 Order Created', `Razorpay Order ${orderRes.data.orderId} ready.`);
      return true;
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
        body: { bookingId: bookingId || 'GENERAL', severity, description },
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
  }): Promise<boolean> => {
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

    if (apiMode === 'live') {
      const res = await apiRequest<{ application: Companion }>('/api/partner/apply', {
        method: 'POST',
        requireAuth: true,
        body: {
          name: params.name,
          ageGroup: '25',
          gender: 'Other',
          locality: params.locality,
          tier: params.tier,
          hourlyRateINR: params.hourlyRateINR,
          bio: params.bio,
          boundaries: 'Strictly public commercial venues only.',
        },
      });
      if (!res.ok) {
        notify('error', res.error.code, res.error.error);
        return false;
      }
      notify('success', '201 Application Submitted', 'Pending Admin verification.');
      return true;
    }

    const newUuid = `part-uuid-${2000 + companions.length + 1}`;
    const newId = `comp-${companions.length + 1}`;
    const initials = params.name
      .trim()
      .split(/\s+/)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || 'VP';

    const created: Companion = {
      id: newId,
      auth_user_id: newUuid,
      app_metadata_role: 'CUSTOMER',
      slug: `${params.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${newId}`,
      name: params.name.trim(),
      age_group: '25',
      gender: 'Other',
      locality: params.locality,
      secondary_areas: [],
      tier: params.tier,
      hourly_rate_paise: Math.round(params.hourlyRateINR * 100),
      languages: ['English', 'Hindi'],
      activities: ['Coffee & conversation'],
      bio: params.bio.trim(),
      boundaries: 'Strictly public commercial venues only.',
      kyc_ref: `KYC-PENDING-${newId.toUpperCase()}`,
      id_verified: false,
      interview_passed: false,
      is_bookable: false,
      status: 'PENDING',
      avatar_initials: initials,
      avatar_bg: '#3F1426',
      portrait_hue: 'rose',
      rating_avg: 0,
      reviews_count: 0,
      completed_count: 0,
      radar_x_pct: 52,
      radar_y_pct: 46,
    };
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
      setAvailability((prev) => [...prev, res.data.slot]);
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
      setBlockedDates((prev) => [...prev, res.data.blockedDate]);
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
      if (meta.role !== 'ADMIN') {
        notify('error', '403 Forbidden', 'Account lacks ADMIN app_metadata role.');
        return false;
      }
      setAdminAuthenticated(true);
      if (
        meta.admin_role === 'SUPER_ADMIN' ||
        meta.admin_role === 'VERIFICATION_OFFICER' ||
        meta.admin_role === 'SAFETY_OFFICER' ||
        meta.admin_role === 'FINANCE_MANAGER'
      ) {
        setAdminSubRole(meta.admin_role);
      }
      return true;
    }
    setAdminAuthenticated(true);
    appendAuditLocal(`admin:${adminSubRole}`, adminSubRole, 'ADMIN_JWT_LOGIN', '/admin');
    return true;
  };

  const logoutAdmin = async (): Promise<void> => {
    const sb = getBrowserSupabase();
    if (sb) await sb.auth.signOut();
    setAdminAuthenticated(false);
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
      await apiRequest('/api/admin/companions', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          companionId,
          [field === 'id_verified' ? 'idVerified' : 'interviewPassed']: nextVal,
        },
      });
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
        notify('error', res.error.code, res.error.error);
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
      await apiRequest('/api/admin/companions', {
        method: 'PATCH',
        requireAuth: true,
        body: { companionId, status: 'SUSPENDED' },
      });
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
        notify('error', res.error.code, res.error.error);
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
        notify('error', res.error.code, res.error.error);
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
      await apiRequest('/api/admin/customers', {
        method: 'PATCH',
        requireAuth: true,
        body: { authUserId, status: nextStatus },
      });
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
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_cities',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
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
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_cities',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
    }
    setCities(next);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'ADD_CITY', name.trim());
    notify('success', '201 City Added', `${name.trim()} added.`);
  };

  const adminAddVenue = async (
    name: string,
    locality: string,
    address: string
  ): Promise<void> => {
    if (!isSuperAdmin || !name.trim() || !address.trim()) {
      notify('error', '403 Forbidden', 'SUPER_ADMIN + venue name and address required.');
      return;
    }
    const id = `ven-${Date.now()}`;
    if (apiMode === 'live') {
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPSERT_VENUE',
          venue: { id, name: name.trim(), locality, address: address.trim(), active: true },
        },
      });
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
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: { action: 'TOGGLE_VENUE', venueId, active: nextActive },
      });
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
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_categories',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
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
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'marketplace_categories',
          value: { approvalStatus: 'APPROVED', items: next },
        },
      });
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
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'global_config',
          value: nextCfg as unknown as Record<string, unknown>,
        },
      });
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
        notify('error', res.error.code, res.error.error);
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
        notify('error', res.error.code, res.error.error);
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
      await apiRequest('/api/admin/disputes', {
        method: 'PATCH',
        requireAuth: true,
        body: { incidentId, status: 'RESOLVED' },
      });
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
        await apiRequest('/api/admin/config', {
          method: 'PATCH',
          requireAuth: true,
          body: {
            action: 'UPDATE_SETTING',
            key: 'global_config',
            value: next as unknown as Record<string, unknown>,
          },
        });
      }
      setGlobalConfig(next);
      appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'TOGGLE_BOOKINGS_ENABLED', String(next.bookingsEnabled));
      return;
    }

    const nextFlags = { ...platformFlags, [key]: !platformFlags[key] };
    if (apiMode === 'live') {
      await apiRequest('/api/admin/config', {
        method: 'PATCH',
        requireAuth: true,
        body: {
          action: 'UPDATE_SETTING',
          key: 'platform_flags',
          value: nextFlags as unknown as Record<string, unknown>,
        },
      });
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
        notify('error', res.error.code, res.error.error);
        return;
      }
    }
    setAdminSubRole(role);
    appendAuditLocal(`admin:${adminSubRole}`, 'SUPER_ADMIN', 'ASSIGN_ADMIN_ROLE', `${targetUuid} -> ${role}`);
    notify('success', '200 Role Updated', `Active role set to ${role}.`);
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
