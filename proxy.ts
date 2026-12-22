import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getSupabasePublishableKey, isSupabaseConfigured } from '@/lib/config/env';

function isPublicPath(pathname: string, supabaseConfigured: boolean): boolean {
  if (pathname === '/login' || pathname.startsWith('/auth/callback')) return true;
  if (pathname === '/api/majors') return true;
  if (pathname === '/api/payments/midtrans/webhook') return true;
  if (pathname === '/api/auth/logout') return true;
  if (pathname === '/api/auth/demo' && !supabaseConfigured) return true;
  return false;
}

function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname.startsWith('/api/admin/') ||
    pathname === '/api/ai/compare-model' ||
    pathname === '/lab/models' ||
    pathname === '/lab/economics'
  );
}

function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie);
  });
  return to;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const supabaseConfigured = isSupabaseConfigured();
  let response = NextResponse.next({ request });

  if (supabaseConfigured) {
    // Block demo endpoint completely when Supabase is connected
    if (pathname === '/api/auth/demo') {
      return NextResponse.json(
        { error: 'Demo mode disabled when Supabase is configured.' },
        { status: 403 }
      );
    }

    // Fast path: zero Supabase RTT when no auth cookie is present
    const hasSbCookie = request.cookies
      .getAll()
      .some((c) => c.name.startsWith('sb-'));

    if (!hasSbCookie) {
      if (isPublicPath(pathname, true)) {
        return response;
      }
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.search = '';
      const nextValue = `${pathname}${search}`;
      if (nextValue && nextValue !== '/') {
        loginUrl.searchParams.set('next', nextValue);
      }
      return NextResponse.redirect(loginUrl);
    }

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      getSupabasePublishableKey(),
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            response = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    // Local JWKS JWT verification (~1ms); fall back to getUser() only if expired/invalid
    let authedUserId: string | null = null;
    const claimsRes = await supabase.auth.getClaims();
    if (!claimsRes.error && claimsRes.data?.claims?.sub) {
      authedUserId = String(claimsRes.data.claims.sub);
    } else if (claimsRes.error) {
      const userRes = await supabase.auth.getUser();
      if (!userRes.error && userRes.data?.user?.id) {
        authedUserId = userRes.data.user.id;
      }
    }
    const isAuthed = Boolean(authedUserId);

    if (isAuthed && pathname === '/login') {
      const target = request.nextUrl.clone();
      target.pathname = '/';
      target.search = '';
      return copyCookies(response, NextResponse.redirect(target));
    }

    if (!isAuthed && !isPublicPath(pathname, true)) {
      if (pathname.startsWith('/api/')) {
        return copyCookies(
          response,
          NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        );
      }
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.search = '';
      const nextValue = `${pathname}${search}`;
      if (nextValue && nextValue !== '/') {
        loginUrl.searchParams.set('next', nextValue);
      }
      return copyCookies(response, NextResponse.redirect(loginUrl));
    }

    if (isAuthed && authedUserId && isAdminPath(pathname)) {
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', authedUserId)
        .maybeSingle();

      if (profErr || prof?.role !== 'admin') {
        if (pathname.startsWith('/api/')) {
          return copyCookies(
            response,
            NextResponse.json({ error: 'Admin access required.' }, { status: 403 })
          );
        }
        const homeUrl = request.nextUrl.clone();
        homeUrl.pathname = '/';
        homeUrl.search = '';
        return copyCookies(response, NextResponse.redirect(homeUrl));
      }

      if (pathname === '/lab/models' || pathname === '/lab/economics') {
        const destUrl = request.nextUrl.clone();
        destUrl.pathname = pathname === '/lab/models' ? '/admin/models' : '/admin/economics';
        destUrl.search = '';
        return copyCookies(response, NextResponse.redirect(destUrl));
      }
    }

    return response;
  }

  // Local fallback mode (only when Supabase env vars are absent)
  const demoPlan = request.cookies.get('nehra_demo_session')?.value;
  const hasDemoSession = demoPlan === 'free' || demoPlan === 'pro';

  if (hasDemoSession && pathname === '/login') {
    const target = request.nextUrl.clone();
    target.pathname = '/';
    target.search = '';
    return NextResponse.redirect(target);
  }

  if (!hasDemoSession && !isPublicPath(pathname, false)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    const nextValue = `${pathname}${search}`;
    if (nextValue && nextValue !== '/') {
      loginUrl.searchParams.set('next', nextValue);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (isAdminPath(pathname)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/';
    homeUrl.search = '';
    return NextResponse.redirect(homeUrl);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
