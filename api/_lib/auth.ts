import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { writeAuditLog } from './audit.js';
import { DEFAULT_PRICING_CONFIG, type PricingConfig } from './pricing.js';

export type AppRole = 'CUSTOMER' | 'PARTNER' | 'ADMIN';
export type AdminSubRole =
  | 'SUPER_ADMIN'
  | 'VERIFICATION_OFFICER'
  | 'SAFETY_OFFICER'
  | 'FINANCE_MANAGER';

export interface VerifiedActor {
  id: string;
  email: string;
  role: AppRole;
  adminRole: AdminSubRole | null;
  ageVerified: boolean;
}

export interface PlatformRuntimeSettings {
  globalConfig: PricingConfig & { bookingsEnabled: boolean };
  platformFlags: {
    maintenanceMode: boolean;
    rollbackFrozen: boolean;
    extensionsActive: boolean;
    rankingVisibleInProduction: boolean;
  };
  activeCities: string[];
  activeCategories: string[];
  pricingGuardrails: Record<string, { minHourlyINR: number; maxHourlyINR: number }>;
  rankingEnabled: boolean;
}

function extractBearerToken(req: VercelRequest): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function verifyBearerUser(
  req: VercelRequest,
  res: VercelResponse
): Promise<VerifiedActor | null> {
  const token = extractBearerToken(req);
  if (!token) {
    await writeAuditLog({
      actor: 'anonymous',
      role: 'ANONYMOUS',
      action: 'AUTH_401_MISSING_TOKEN',
      entity: req.url || 'unknown',
    });
    res.status(401).json({ code: 'UNAUTHORIZED', error: 'Missing Authorization Bearer token.' });
    return null;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    await writeAuditLog({
      actor: 'invalid_token',
      role: 'ANONYMOUS',
      action: 'AUTH_401_INVALID_JWT',
      entity: req.url || 'unknown',
    });
    const status = typeof error?.status === 'number' && error.status >= 500 ? 502 : 401;
    res.status(status).json({
      code: status === 502 ? 'AUTH_PROVIDER_ERROR' : 'INVALID_TOKEN',
      error: `Invalid or expired authentication token${error?.message ? `: ${error.message}` : '.'}`,
    });
    return null;
  }

  const appMeta = (data.user.app_metadata || {}) as Record<string, unknown>;
  const userMeta = (data.user.user_metadata || {}) as Record<string, unknown>;
  // Normalize app_metadata.role (server-controlled, never user_metadata) so
  // lowercase provisioning (e.g. 'admin') is promoted instead of silently
  // demoted to CUSTOMER -> 403 on admin endpoints.
  const rawRole =
    typeof appMeta.role === 'string' ? appMeta.role.trim().toUpperCase() : '';
  const role: AppRole =
    rawRole === 'ADMIN' || rawRole === 'PARTNER' || rawRole === 'CUSTOMER'
      ? rawRole
      : 'CUSTOMER';

  const rawAdminRole =
    typeof appMeta.admin_role === 'string' ? appMeta.admin_role.trim().toUpperCase() : '';
  let adminRole: AdminSubRole | null = null;
  if (role === 'ADMIN') {
    if (
      rawAdminRole === 'SUPER_ADMIN' ||
      rawAdminRole === 'VERIFICATION_OFFICER' ||
      rawAdminRole === 'SAFETY_OFFICER' ||
      rawAdminRole === 'FINANCE_MANAGER'
    ) {
      adminRole = rawAdminRole;
    } else if (!rawAdminRole) {
      // Legacy admins were provisioned with app_metadata.role = 'ADMIN' only.
      // app_metadata is server-controlled, and the admin UI already treats these
      // accounts as SUPER_ADMIN, so mirror that on the server.
      adminRole = 'SUPER_ADMIN';
    }
  }

  return {
    id: data.user.id,
    email: data.user.email || '',
    role,
    adminRole,
    ageVerified: Boolean(userMeta.age_verified),
  };
}

export async function requireCustomer(
  req: VercelRequest,
  res: VercelResponse
): Promise<VerifiedActor | null> {
  const actor = await verifyBearerUser(req, res);
  if (!actor) return null;

  if (actor.role !== 'CUSTOMER') {
    await writeAuditLog({
      actor: actor.email || actor.id,
      role: actor.role,
      action: 'AUTH_403_CUSTOMER_ROLE_REQUIRED',
      entity: req.url || 'unknown',
    });
    res.status(403).json({ code: 'FORBIDDEN', error: 'Customer role required.' });
    return null;
  }

  const supabase = getSupabaseAdmin();
  const { data: profile } = await supabase
    .from('customer_profiles')
    .select('status, age_verified')
    .eq('auth_user_id', actor.id)
    .maybeSingle();

  if (profile && profile.status === 'SUSPENDED') {
    await writeAuditLog({
      actor: actor.email || actor.id,
      role: 'CUSTOMER',
      action: 'AUTH_403_SUSPENDED_CUSTOMER',
      entity: actor.id,
    });
    res.status(403).json({ code: 'ACCOUNT_SUSPENDED', error: 'Customer account is suspended.' });
    return null;
  }

  return {
    ...actor,
    ageVerified: Boolean(profile?.age_verified ?? actor.ageVerified),
  };
}

export async function requirePartner(
  req: VercelRequest,
  res: VercelResponse
): Promise<{ actor: VerifiedActor; companionId: string; companionStatus: string; tier: string } | null> {
  const actor = await verifyBearerUser(req, res);
  if (!actor) return null;

  if (actor.role !== 'PARTNER') {
    await writeAuditLog({
      actor: actor.email || actor.id,
      role: actor.role,
      action: 'AUTH_403_PARTNER_ROLE_REQUIRED',
      entity: req.url || 'unknown',
    });
    res.status(403).json({ code: 'FORBIDDEN', error: 'Approved PARTNER role required.' });
    return null;
  }

  const supabase = getSupabaseAdmin();
  const { data: comp } = await supabase
    .from('companion_profiles')
    .select('id, status, tier, auth_user_id')
    .eq('auth_user_id', actor.id)
    .maybeSingle();

  if (!comp) {
    res.status(409).json({
      code: 'ACCOUNT_LINK_REQUIRED',
      error: 'Partner profile is not linked to your verified Auth UUID.',
    });
    return null;
  }

  if (comp.status === 'SUSPENDED') {
    res.status(403).json({ code: 'PARTNER_SUSPENDED', error: 'Partner profile is suspended.' });
    return null;
  }

  return {
    actor,
    companionId: String(comp.id),
    companionStatus: String(comp.status),
    tier: String(comp.tier),
  };
}

export async function requireAdmin(
  req: VercelRequest,
  res: VercelResponse,
  allowedSubRoles: AdminSubRole[]
): Promise<VerifiedActor | null> {
  const actor = await verifyBearerUser(req, res);
  if (!actor) return null;

  if (actor.role !== 'ADMIN' || !actor.adminRole || !allowedSubRoles.includes(actor.adminRole)) {
    await writeAuditLog({
      actor: actor.email || actor.id,
      role: actor.adminRole || actor.role,
      action: 'AUTH_403_ADMIN_RBAC_DENIED',
      entity: req.url || 'unknown',
    });
    res.status(403).json({
      code: 'FORBIDDEN',
      error:
        actor.role !== 'ADMIN'
          ? `Admin role required. Your account has app_metadata.role = "${actor.role}".`
          : !actor.adminRole
            ? 'Admin account has an unrecognized app_metadata.admin_role value.'
            : `This action requires ${allowedSubRoles.join(' or ')}; your admin_role is ${actor.adminRole}.`,
    });
    return null;
  }

  return actor;
}

export async function loadRuntimeSettings(): Promise<PlatformRuntimeSettings> {
  const supabase = getSupabaseAdmin();
  let settingsRows: Array<{ key: string; value: Record<string, unknown> }> | null = null;
  try {
    const { data, error } = await supabase.from('system_settings').select('key, value');
    if (error) throw error;
    settingsRows = data || null;
  } catch (err) {
    // Fail closed: if config cannot be read from the DB, never silently assume
    // bookingsEnabled = true. assertPlatformOperational will return 503.
    console.error('[auth] loadRuntimeSettings DB read failed:', err);
    return {
      globalConfig: { ...DEFAULT_PRICING_CONFIG, bookingsEnabled: false },
      platformFlags: {
        maintenanceMode: false,
        rollbackFrozen: false,
        extensionsActive: false,
        rankingVisibleInProduction: false,
      },
      activeCities: [],
      activeCategories: [],
      pricingGuardrails: {},
      rankingEnabled: false,
    };
  }

  const map = new Map<string, Record<string, unknown>>();
  for (const row of settingsRows || []) {
    if (row && typeof row.key === 'string' && row.value && typeof row.value === 'object') {
      map.set(row.key, row.value as Record<string, unknown>);
    }
  }

  const gc = map.get('global_config') || {};
  const pf = map.get('platform_flags') || {};
  const rc = map.get('ranking_config') || {};
  const mc = map.get('marketplace_cities') || {};
  const mcat = map.get('marketplace_categories') || {};
  const pg = map.get('pricing_guardrails') || {};

  const cityItems = Array.isArray(mc.items) ? (mc.items as Array<{ name?: string; active?: boolean }>) : [];
  const activeCities = cityItems
    .filter((item) => item && item.active === true && typeof item.name === 'string')
    .map((item) => String(item.name));

  const catItems = Array.isArray(mcat.items) ? (mcat.items as Array<{ name?: string; active?: boolean }>) : [];
  const activeCategories = catItems
    .filter((item) => item && item.active === true && typeof item.name === 'string')
    .map((item) => String(item.name));

  const weights = rc.weights;
  let weightsSumTo100 = false;
  if (weights && typeof weights === 'object' && !Array.isArray(weights)) {
    const weightMap = weights as Record<string, unknown>;
    const weightValues = ['rating', 'completion', 'responseSpeed', 'safety', 'profile'].map(
      (key) => weightMap[key]
    );
    weightsSumTo100 =
      weightValues.every((value) => typeof value === 'number' && Number.isFinite(value))
      && weightValues.reduce<number>(
        (sum, value) => sum + (typeof value === 'number' ? value : 0),
        0
      ) === 100;
  }

  const tiers = (pg.tiers && typeof pg.tiers === 'object' ? pg.tiers : {}) as Record<
    string,
    { minHourlyINR: number; maxHourlyINR: number }
  >;

  return {
    globalConfig: {
      bookingsEnabled: gc.bookingsEnabled !== false,
      defaultTravelFeeINR: Number(gc.defaultTravelFeeINR ?? DEFAULT_PRICING_CONFIG.defaultTravelFeeINR),
      customerPlatformFeePct: Number(gc.customerPlatformFeePct ?? DEFAULT_PRICING_CONFIG.customerPlatformFeePct),
      gstPct: Number(gc.gstPct ?? DEFAULT_PRICING_CONFIG.gstPct),
      platformCommissionPct: Number(gc.platformCommissionPct ?? DEFAULT_PRICING_CONFIG.platformCommissionPct),
    },
    platformFlags: {
      maintenanceMode: pf.maintenanceMode === true,
      rollbackFrozen: pf.rollbackFrozen === true,
      extensionsActive: pf.extensionsActive === true,
      rankingVisibleInProduction: pf.rankingVisibleInProduction === true,
    },
    activeCities,
    activeCategories,
    pricingGuardrails: tiers,
    rankingEnabled:
      rc.enabled === true
      && rc.approvalStatus === 'APPROVED'
      && pf.rankingVisibleInProduction === true
      && rc.weights !== null
      && typeof rc.weights === 'object'
      && weightsSumTo100,
  };
}

/**
 * Unified Kill-Switch & Maintenance Gate:
 * Blocks mutations (503) whenever global_config.bookingsEnabled === false
 * OR platform_flags.maintenanceMode === true
 * OR platform_flags.rollbackFrozen === true.
 */
export async function assertPlatformOperational(
  res: VercelResponse
): Promise<PlatformRuntimeSettings | null> {
  const settings = await loadRuntimeSettings();
  if (
    settings.globalConfig.bookingsEnabled === false ||
    settings.platformFlags.maintenanceMode === true ||
    settings.platformFlags.rollbackFrozen === true
  ) {
    res.status(503).json({
      code: 'PLATFORM_PAUSED',
      error: 'Platform bookings and transactional mutations are temporarily paused.',
    });
    return null;
  }
  return settings;
}
