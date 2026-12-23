import { NextResponse } from 'next/server';
import { analyticsConfig } from '@/lib/analytics-config';

export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return NextResponse.json(analyticsConfig(new URL(request.url)), {
    headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' }
  });
}
