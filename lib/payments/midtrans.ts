import 'server-only';
import crypto from 'crypto';
import { getAppUrl, isMidtransConfigured, isMidtransProduction } from '@/lib/config/env';
import { getPlanDefinition } from '@/lib/config/plans';

export interface CreateSnapResult {
  mode: 'midtrans' | 'demo_sandbox';
  orderId: string;
  grossAmount: number;
  planId: 'pro' | 'semester';
  token: string | null;
  redirectUrl: string | null;
  clientKey: string;
  snapScriptUrl: string;
}

export function getMidtransSnapScriptUrl(): string {
  return isMidtransProduction()
    ? 'https://app.midtrans.com/snap/snap.js'
    : 'https://app.sandbox.midtrans.com/snap/snap.js';
}

export async function createSnapTransaction(params: {
  orderId: string;
  planId: 'pro' | 'semester';
  customerName: string;
  customerEmail: string;
}): Promise<CreateSnapResult> {
  const plan = getPlanDefinition(params.planId);
  const grossAmount = plan.grossAmountIdr;
  const clientKey =
    process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY?.trim() ||
    process.env.MIDTRANS_CLIENT_KEY?.trim() ||
    '';

  if (!isMidtransConfigured()) {
    return {
      mode: 'demo_sandbox',
      orderId: params.orderId,
      grossAmount,
      planId: params.planId,
      token: null,
      redirectUrl: null,
      clientKey: '',
      snapScriptUrl: getMidtransSnapScriptUrl(),
    };
  }

  const serverKey = process.env.MIDTRANS_SERVER_KEY!.trim();
  const authHeader = Buffer.from(`${serverKey}:`).toString('base64');
  const snapEndpoint = isMidtransProduction()
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

  const appUrl = getAppUrl();

  const res = await fetch(snapEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Basic ${authHeader}`,
    },
    body: JSON.stringify({
      transaction_details: {
        order_id: params.orderId,
        gross_amount: grossAmount,
      },
      item_details: [
        {
          id: `nehra-${plan.id}`,
          price: grossAmount,
          quantity: 1,
          name: `Nehra AI ${plan.nameId}`,
        },
      ],
      customer_details: {
        first_name: params.customerName || 'Mahasiswa',
        email: params.customerEmail || 'student@nehra.app',
      },
      callbacks: {
        finish: `${appUrl}/billing?order_id=${encodeURIComponent(params.orderId)}`,
      },
    }),
  });

  const payload = (await res.json()) as {
    token?: string;
    redirect_url?: string;
    error_messages?: string[];
  };

  if (!res.ok || !payload.token) {
    throw new Error(payload.error_messages?.join(', ') || `Midtrans HTTP ${res.status}`);
  }

  return {
    mode: 'midtrans',
    orderId: params.orderId,
    grossAmount,
    planId: params.planId,
    token: payload.token,
    redirectUrl: payload.redirect_url || null,
    clientKey,
    snapScriptUrl: getMidtransSnapScriptUrl(),
  };
}

export function computeMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string
): string {
  const secretKey =
    process.env.MIDTRANS_SIGNATURE_SECRET_KEY?.trim() ||
    process.env.MIDTRANS_SERVER_KEY?.trim() ||
    '';
  return crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${secretKey}`)
    .digest('hex');
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
}): boolean {
  const secretKey =
    process.env.MIDTRANS_SIGNATURE_SECRET_KEY?.trim() ||
    process.env.MIDTRANS_SERVER_KEY?.trim() ||
    '';
  if (!secretKey || !params.signatureKey) return false;

  const expectedHex = computeMidtransSignature(
    params.orderId,
    params.statusCode,
    params.grossAmount
  );

  try {
    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(params.signatureKey, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
