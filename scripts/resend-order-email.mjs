#!/usr/bin/env node
/**
 * Resend a buyer's order email (the link to their download page).
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... npm run support:resend-order -- buyer@example.com
 *   SUPABASE_SERVICE_ROLE_KEY=... npm run support:resend-order -- cs_live_...
 *
 * Calls the resend-order-email edge function, which only ever emails the
 * address recorded on the order. The service role key is in Lovable Cloud's
 * backend settings; never commit it.
 */
import { readFileSync } from "node:fs";

const target = process.argv[2];
if (!target) {
  console.error("usage: npm run support:resend-order -- <buyer email | Stripe session id>");
  process.exit(1);
}
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is required");
  process.exit(1);
}
let url = process.env.SUPABASE_URL;
if (!url) {
  try {
    url = /VITE_SUPABASE_URL\s*=\s*"?([^"\n]+)"?/.exec(readFileSync(".env", "utf8"))?.[1];
  } catch {
    // fall through to the error below
  }
}
if (!url) {
  console.error("SUPABASE_URL is not set and VITE_SUPABASE_URL was not found in .env");
  process.exit(1);
}

const body = target.startsWith("cs_") ? { sessionId: target } : { email: target };
const response = await fetch(`${url.replace(/\/$/, "")}/functions/v1/resend-order-email`, {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const result = await response.json().catch(() => ({}));
console.log(JSON.stringify(result, null, 2));
process.exit(response.ok && result.results?.every((row) => row.sent) ? 0 : 2);
