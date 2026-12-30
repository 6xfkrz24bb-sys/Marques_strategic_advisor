import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import { blockedIsolatedApi, isolatedAnalyticsEnvironment } from '@/lib/analytics-fixtures';

export async function proxy(request: NextRequest) {
  if (isolatedAnalyticsEnvironment()) {
    if (blockedIsolatedApi(request.nextUrl.pathname, request.method)) {
      return NextResponse.json({ok:false,error:'Serviço real indisponível na homologação.'}, {
        status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}
      });
    }
    // Never refresh a real Supabase session on this environment.
    const response = NextResponse.next();
    response.headers.set('X-Robots-Tag','noindex, nofollow');
    response.headers.set('Content-Security-Policy', "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com");
    return response;
  }
  return await updateSession(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)']
};
