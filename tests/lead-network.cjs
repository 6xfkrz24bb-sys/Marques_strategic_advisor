// Loaded only by the local Next.js test process.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.href === 'https://api.mailersend.com/v1/email') {
    return realFetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/test-mail`, options);
  }
  if (url.origin !== process.env.NEXT_PUBLIC_SUPABASE_URL) {
    throw new Error(`External fetch blocked by lead tests: ${url.origin}`);
  }
  return realFetch(input, options);
};
