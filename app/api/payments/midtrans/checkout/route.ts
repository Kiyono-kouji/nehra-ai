import { NextResponse } from 'next/server';
import { z } from 'zod';
import { evaluatePlanSwitch } from '@/lib/config/plans';
import { createSnapTransaction } from '@/lib/payments/midtrans';
import { getAuthenticatedSupabaseUser, recordPendingOrderInDb, requireApiAuth } from '@/lib/supabase/repository';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const CheckoutSchema = z.object({
  planId: z.enum(['pro', 'semester']),
  customerName: z.string().optional().default('Mahasiswa'),
  customerEmail: z.string().optional().default('student@nehra.app'),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const parsed = CheckoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid checkout request.' }, { status: 400 });
    }

    const supaUser = await getAuthenticatedSupabaseUser();
    if (supaUser) {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('plan, plan_expires_at')
          .eq('id', supaUser.id)
          .maybeSingle();

        const check = evaluatePlanSwitch(
          profile?.plan,
          profile?.plan_expires_at,
          parsed.data.planId
        );
        if (!check.allowed) {
          return NextResponse.json(
            {
              error:
                check.reason === 'already_active'
                  ? 'Your current plan is already active.'
                  : 'Cannot switch to a lower-tier plan while your current paid package is still active.',
            },
            { status: 409 }
          );
        }
      }
    }

    const orderId = `NEHRA-${parsed.data.planId.toUpperCase()}-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const result = await createSnapTransaction({
      orderId,
      planId: parsed.data.planId,
      customerName: parsed.data.customerName,
      customerEmail: parsed.data.customerEmail,
    });

    if (supaUser) {
      await recordPendingOrderInDb({
        orderId: result.orderId,
        userId: supaUser.id,
        planId: result.planId,
        grossAmount: result.grossAmount,
        snapToken: result.token,
        redirectUrl: result.redirectUrl,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create Midtrans transaction.' },
      { status: 500 }
    );
  }
}
