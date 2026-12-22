import { NextResponse } from 'next/server';
import { computeNewPlanExpiry, evaluatePlanSwitch } from '@/lib/config/plans';
import { verifyMidtransSignature } from '@/lib/payments/midtrans';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

interface MidtransNotificationBody {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as MidtransNotificationBody;
    const orderId = String(body.order_id || '');
    const statusCode = String(body.status_code || '');
    const grossAmount = String(body.gross_amount || '');
    const signatureKey = String(body.signature_key || '');
    const txStatus = String(body.transaction_status || '').toLowerCase();
    const fraudStatus = String(body.fraud_status || '').toLowerCase();

    if (!orderId || !statusCode || !grossAmount || !signatureKey) {
      return NextResponse.json({ error: 'Missing required webhook fields.' }, { status: 400 });
    }

    const valid = verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey,
    });

    if (!valid) {
      return NextResponse.json({ error: 'Invalid signature key.' }, { status: 403 });
    }

    let mappedStatus: 'pending' | 'settlement' | 'capture' | 'deny' | 'cancel' | 'expire' = 'pending';
    if (txStatus === 'settlement') mappedStatus = 'settlement';
    else if (txStatus === 'capture' && (fraudStatus === 'accept' || !fraudStatus)) mappedStatus = 'capture';
    else if (txStatus === 'deny') mappedStatus = 'deny';
    else if (txStatus === 'cancel') mappedStatus = 'cancel';
    else if (txStatus === 'expire') mappedStatus = 'expire';

    const admin = createSupabaseAdminClient();
    if (admin) {
      const { data: order } = await admin
        .from('payment_orders')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();

      if (order) {
        // Idempotent guard: do not re-apply or downgrade already-settled orders
        const alreadyPaid = order.status === 'settlement' || order.status === 'capture';
        if (!alreadyPaid) {
          await admin
            .from('payment_orders')
            .update({
              status: mappedStatus,
              payment_type: body.payment_type || null,
              midtrans_payload: body,
              paid_at: mappedStatus === 'settlement' || mappedStatus === 'capture' ? new Date().toISOString() : null,
            })
            .eq('id', order.id);

          if (mappedStatus === 'settlement' || mappedStatus === 'capture') {
            const { data: profile } = await admin
              .from('profiles')
              .select('plan, plan_expires_at')
              .eq('id', order.user_id)
              .maybeSingle();

            const check = evaluatePlanSwitch(
              profile?.plan,
              profile?.plan_expires_at,
              order.plan_id
            );

            if (check.allowed) {
              const expires = computeNewPlanExpiry(
                profile?.plan,
                profile?.plan_expires_at,
                order.plan_id
              );
              await admin
                .from('profiles')
                .update({
                  plan: order.plan_id,
                  plan_expires_at: expires.toISOString(),
                })
                .eq('id', order.user_id);
            }
          }
        }
      }
    }

    return NextResponse.json({ status: 'OK', orderId, mappedStatus });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook processing failed.' },
      { status: 500 }
    );
  }
}
