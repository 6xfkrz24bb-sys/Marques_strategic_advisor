import { fixtureCheckoutResponse } from '@/lib/analytics-fixtures';
export const dynamic='force-dynamic';
export function GET(request: Request) { return fixtureCheckoutResponse(request); }
