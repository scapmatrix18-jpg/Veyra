export type AppRole = 'CUSTOMER' | 'PARTNER' | 'ADMIN';
export type AdminSubRole =
  | 'SUPER_ADMIN'
  | 'VERIFICATION_OFFICER'
  | 'SAFETY_OFFICER'
  | 'FINANCE_MANAGER';

export type CompanionTier = 'Essential' | 'Comfort' | 'Signature';
export type CompanionStatus = 'PENDING' | 'APPROVED' | 'SUSPENDED';
export type CustomerStatus = 'ACTIVE' | 'SUSPENDED';
export type LanguageCode = 'EN' | 'HI';

export type BookingStatus =
  | 'REQUESTED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_FAILED'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'DECLINED';

export type PayoutStatus = 'PENDING_RECONCILIATION' | 'SETTLED';
export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type IncidentStatus = 'OPEN' | 'RESOLVED';

export interface AvailabilitySlot {
  id: string;
  companion_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
}

export interface BlockedDateRecord {
  id: string;
  companion_id: string;
  blocked_date: string;
  reason?: string | null;
}

export interface Companion {
  id: string;
  auth_user_id: string | null;
  app_metadata_role: 'CUSTOMER' | 'PARTNER';
  slug: string;
  name: string;
  age_group: string;
  gender: string;
  locality: string;
  secondary_areas: string[];
  tier: CompanionTier;
  hourly_rate_paise: number;
  languages: string[];
  activities: string[];
  bio: string;
  boundaries: string;
  kyc_ref?: string;
  id_verified: boolean;
  interview_passed: boolean;
  is_bookable: boolean;
  status: CompanionStatus;
  avatar_initials: string;
  avatar_bg: string;
  portrait_hue: 'rose' | 'violet' | 'amber' | 'crimson';
  rating_avg: number;
  reviews_count: number;
  completed_count: number;
  radar_x_pct: number;
  radar_y_pct: number;
  photoUrl?: string;
}

export interface ApprovedVenue {
  id: string;
  name: string;
  locality: string;
  address: string;
  category: string;
  active: boolean;
  lat?: number | null;
  lng?: number | null;
  geofence_radius_m?: number;
  svg_x: number;
  svg_y: number;
}

export interface Booking {
  id: string;
  customer_user_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  companion_id: string;
  companion_name: string;
  companion_tier: CompanionTier;
  activity: string;
  venue_id: string;
  venue_name: string;
  locality: string;
  booking_date: string;
  start_time: string;
  duration_hours: number;
  hourly_rate_paise: number;
  subtotal_paise: number;
  travel_fee_paise: number;
  platform_fee_paise: number;
  gst_paise: number;
  total_paise: number;
  companion_share_paise: number;
  platform_commission_paise: number;
  status: BookingStatus;
  idempotency_key: string;
  payment_provider: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_refund_id: string | null;
  refund_paise: number;
  reviewed: boolean;
  created_at: string;
}

export interface BookingEvent {
  id: string;
  booking_id: string;
  event_type: string;
  actor_label: string;
  note: string;
  created_at: string;
}

export interface CustomerProfile {
  auth_user_id: string;
  full_name: string;
  email: string;
  phone: string;
  age_verified: boolean;
  status: CustomerStatus;
  notification_prefs: {
    booking_updates: boolean;
    chat_alerts: boolean;
    safety_alerts: boolean;
    promotions: boolean;
  };
}

export interface Payout {
  id: string;
  booking_id: string;
  companion_id: string;
  companion_name: string;
  gross_base_paise: number;
  platform_commission_paise: number;
  travel_allowance_paise: number;
  net_payable_paise: number;
  status: PayoutStatus;
  created_at: string;
}

export interface Review {
  id: string;
  booking_id: string;
  companion_id: string;
  author_name: string;
  activity: string;
  rating: number;
  text: string;
  created_at: string;
}

export interface SafetyIncident {
  id: string;
  booking_id: string;
  reporter: string;
  severity: IncidentSeverity;
  category: string;
  description: string;
  status: IncidentStatus;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  created_at: string;
}

export interface VerificationDoc {
  id: string;
  companion_id: string;
  doc_type: 'GOVT_ID' | 'SELFIE_MATCH' | 'INTERVIEW_NOTE';
  storage_path: string;
  review_status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_at: string;
}

export interface ChatMessage {
  id: string;
  booking_id: string;
  sender_role: 'CUSTOMER' | 'PARTNER' | 'ADMIN' | 'SYSTEM';
  body: string;
  blocked_by_filter: boolean;
  created_at: string;
}

export interface UserBlock {
  id: string;
  blocker_user_id: string;
  blocked_companion_id: string;
  reason: string | null;
  is_active: boolean;
}

export interface CityConfig {
  id: string;
  name: string;
  region: string;
  active: boolean;
}

export interface CategoryConfig {
  id: string;
  name: string;
  active: boolean;
}

export interface TierGuardrail {
  minHourlyINR: number;
  maxHourlyINR: number;
}

export interface GlobalConfig {
  bookingsEnabled: boolean;
  defaultTravelFeeINR: number;
  customerPlatformFeePct: number;
  gstPct: number;
  platformCommissionPct: number;
}

export interface PlatformFlags {
  maintenanceMode: boolean;
  rollbackFrozen: boolean;
  extensionsActive: boolean;
  rankingVisibleInProduction: boolean;
}

export interface RankingConfig {
  enabled: boolean;
  approvalStatus: 'PENDING_OWNER_APPROVAL' | 'APPROVED';
  minCompletedBookingsForLeaderboard: number;
  weights: {
    rating: number;
    completion: number;
    responseSpeed: number;
    safety: number;
    profile: number;
  };
}

export interface ApiError {
  code: string;
  error: string;
}

export interface ToastNotice {
  type: 'success' | 'error' | 'info';
  code: string;
  message: string;
}
