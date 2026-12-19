import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyStrictCors } from './_lib/cors.js';
import { ServerConfigError } from './_lib/supabaseAdmin.js';
import healthHandler from './_handlers/health.js';

import adminAccountLinksHandler from './_handlers/admin/account-links.js';
import adminBookingsHandler from './_handlers/admin/bookings.js';
import adminCompanionsHandler from './_handlers/admin/companions.js';
import adminConfigHandler from './_handlers/admin/config.js';
import adminCustomersHandler from './_handlers/admin/customers.js';
import adminDisputesHandler from './_handlers/admin/disputes.js';
import adminOverviewHandler from './_handlers/admin/overview.js';
import adminPayoutsSettleHandler from './_handlers/admin/payouts/settle.js';
import adminRefundsProcessHandler from './_handlers/admin/refunds/process.js';
import adminRolesHandler from './_handlers/admin/roles.js';
import adminVerificationsSignedUrlHandler from './_handlers/admin/verifications/signed-url.js';
import adminVenuesHandler from './_handlers/admin/venues.js';
import customerBlocksHandler from './_handlers/customer/blocks.js';
import customerBookingsHandler from './_handlers/customer/bookings.js';
import customerBookingsCancelHandler from './_handlers/customer/bookings/cancel.js';
import customerBookingsCheckinHandler from './_handlers/customer/bookings/checkin.js';
import customerChatHandler from './_handlers/customer/chat.js';
import customerIncidentsHandler from './_handlers/customer/incidents.js';
import customerReviewsHandler from './_handlers/customer/reviews.js';
import bookingsLocationPingHandler from './_handlers/bookings/location-ping.js';
import partnerApplyHandler from './_handlers/partner/apply.js';
import partnerAvailabilityHandler from './_handlers/partner/availability.js';
import partnerBookingsHandler from './_handlers/partner/bookings.js';
import partnerBookingsTransitionHandler from './_handlers/partner/bookings/transition.js';
import partnerMeHandler from './_handlers/partner/me.js';
import partnerPhotosUploadUrlHandler from './_handlers/partner/photos/upload-url.js';
import partnerVerificationUploadUrlHandler from './_handlers/partner/verification/upload-url.js';
import publicCatalogHandler from './_handlers/public/catalog.js';
import razorpayCreateOrderHandler from './_handlers/razorpay/create-order.js';
import razorpayVerifyPaymentHandler from './_handlers/razorpay/verify-payment.js';
import razorpayWebhookHandler from './_handlers/razorpay/webhook.js';
import supabaseLegacyHandler from './_handlers/supabase.js';

// Keep raw body stream intact so razorpay/webhook can verify HMAC-SHA256 signatures.
// JSON payloads for all other routes are parsed explicitly below.
export const config = {
  api: {
    bodyParser: false,
  },
};

type RouteHandler = (req: VercelRequest, res: VercelResponse) => Promise<void> | void;

const ROUTES: Record<string, RouteHandler> = {
  'supabase': supabaseLegacyHandler,
  'health': healthHandler,
  'public/catalog': publicCatalogHandler,
  'customer/blocks': customerBlocksHandler,
  'customer/bookings': customerBookingsHandler,
  'customer/bookings/cancel': customerBookingsCancelHandler,
  'customer/bookings/checkin': customerBookingsCheckinHandler,
  'customer/chat': customerChatHandler,
  'customer/incidents': customerIncidentsHandler,
  'customer/reviews': customerReviewsHandler,
  'bookings/location-ping': bookingsLocationPingHandler,
  'partner/apply': partnerApplyHandler,
  'partner/availability': partnerAvailabilityHandler,
  'partner/bookings': partnerBookingsHandler,
  'partner/bookings/transition': partnerBookingsTransitionHandler,
  'partner/me': partnerMeHandler,
  'partner/photos/upload-url': partnerPhotosUploadUrlHandler,
  'partner/verification/upload-url': partnerVerificationUploadUrlHandler,
  'admin/account-links': adminAccountLinksHandler,
  'admin/bookings': adminBookingsHandler,
  'admin/companions': adminCompanionsHandler,
  'admin/config': adminConfigHandler,
  'admin/customers': adminCustomersHandler,
  'admin/disputes': adminDisputesHandler,
  'admin/overview': adminOverviewHandler,
  'admin/payouts/settle': adminPayoutsSettleHandler,
  'admin/refunds/process': adminRefundsProcessHandler,
  'admin/roles': adminRolesHandler,
  'admin/verifications/signed-url': adminVerificationsSignedUrlHandler,
  'admin/venues': adminVenuesHandler,
  'razorpay/create-order': razorpayCreateOrderHandler,
  'razorpay/verify-payment': razorpayVerifyPaymentHandler,
  'razorpay/webhook': razorpayWebhookHandler,
};

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB safety limit

function resolveRouteKey(req: VercelRequest): string {
  const rawUrl = req.url || '';
  try {
    const pathname = new URL(rawUrl, 'http://localhost').pathname;
    const stripped = pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
    if (stripped && stripped !== '[...route]' && stripped !== 'index') {                        
      return stripped;
    }
  } catch {
    // Fall back to req.query.route
  }

  const routeParam = req.query?.route;
  if (Array.isArray(routeParam)) {
    return routeParam.filter(Boolean).join('/').replace(/^\/+|\/+$/g, '');
  }
  if (typeof routeParam === 'string') {
    return routeParam.replace(/^\/+|\/+$/g, '');
  }
  return '';
}

async function readRawBuffer(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function describeError(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof ServerConfigError) {
    return { status: err.status, code: err.code, message: err.message };
  }
  if (err instanceof Error) {
    const code = (err as { code?: unknown }).code;
    return {
      status: 500,
      code: typeof code === 'string' && code ? code : 'INTERNAL_SERVER_ERROR',
      message: err.message || 'Unexpected server error.',
    };
  }
  return { status: 500, code: 'INTERNAL_SERVER_ERROR', message: String(err) };
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const routeKey = resolveRouteKey(req);
  try {
    // Answer CORS preflight before any auth, rate limiting, or body parsing.
    if ((req.method || '').toUpperCase() === 'OPTIONS') {
      applyStrictCors(req, res);
      return;
    }
    await routeRequest(routeKey, req, res);
  } catch (err) {
    const { status, code, message } = describeError(err);
    console.error(`[api] Unhandled error on ${req.method} /api/${routeKey}: ${code}: ${message}`, err);
    if (!res.headersSent) {
      res.status(status).json({ code, error: message, route: `/api/${routeKey}` });
    } else {
      res.end();
    }
  }
}

async function routeRequest(
  routeKey: string,
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  const targetHandler = ROUTES[routeKey];

  if (!targetHandler) {
    if (applyStrictCors(req, res)) return;
    res.status(404).json({
      code: 'API_ROUTE_NOT_FOUND',
      error: `Unknown API route: /api/${routeKey}`,
    });
    return;
  }

  // Forward raw stream untouched to Razorpay webhook for exact HMAC-SHA256 verification
  if (routeKey === 'razorpay/webhook') {
    await targetHandler(req, res);
    return;
  }

  // Parse request body for non-webhook mutation requests when bodyParser is disabled
  const method = (req.method || 'GET').toUpperCase();
  if (
    req.body === undefined &&
    !['GET', 'HEAD', 'OPTIONS'].includes(method)
  ) {
    let rawBuf: Buffer;
    try {
      rawBuf = await readRawBuffer(req);
    } catch (err) {
      if (applyStrictCors(req, res)) return;
      const msg = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE'
        ? 'Request payload exceeds 1 MB limit.'
        : 'Unable to read request body.';
      res.status(err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400).json({
        code: 'INVALID_BODY',
        error: msg,
      });
      return;
    }

    const rawText = rawBuf.toString('utf8').trim();
    const contentType = String(req.headers['content-type'] || '').toLowerCase();

    if (rawText.length === 0) {
      (req as { body?: unknown }).body = {};
    } else if (
      contentType.includes('application/json') ||
      rawText.startsWith('{') ||
      rawText.startsWith('[')
    ) {
      try {
        (req as { body?: unknown }).body = JSON.parse(rawText) as unknown;
      } catch {
        if (applyStrictCors(req, res)) return;
        res.status(400).json({
          code: 'INVALID_JSON',
          error: 'Malformed JSON request body.',
        });
        return;
      }
    } else {
      (req as { body?: unknown }).body = rawText;
    }
  }

  await targetHandler(req, res);
}
