// send-transactional-email
//
// Internal sender for the order email. _shared/order-email.ts (used by
// payments-webhook and resend-order-email) invokes this function through the
// service role client with
//   { templateName, recipientEmail, idempotencyKey, templateData }
// and it renders and sends through Lovable's managed app email
// (_shared/transactional-email-templates/send-email.ts).
//
// Service role only: the bearer token must be the project's service role key,
// which functions.invoke() on a service role client sends by default. It is
// never callable from the browser, and it only sends the templates listed in
// ALLOWED_TEMPLATES, so it cannot be used as a general-purpose mailer.
//
//   200 { sent: true }
//   200 { sent: false, error: "recipient_suppressed" }  (bounced, complained or unsubscribed)
//   4xx/5xx { error }

import { z } from "npm:zod@3.23.8";
import { EmailAPIError } from "npm:@lovable.dev/email-js@0.17.0";
import { corsHeaders, json } from "../_shared/cors.ts";
import { sendTemplateEmail } from "../_shared/transactional-email-templates/send-email.ts";

const ALLOWED_TEMPLATES = ["order-downloads"] as const;
const ESSENTIAL_TEMPLATES = new Set<string>(["order-downloads"]);

const BodySchema = z.object({
  templateName: z.enum(ALLOWED_TEMPLATES),
  recipientEmail: z.string().trim().email().max(320),
  idempotencyKey: z.string().min(1).max(255),
  templateData: z
    .object({
      productTitle: z.string().max(300).optional(),
      downloadUrl: z.string().url().max(2000).optional(),
      buyerName: z.string().max(200).optional(),
    })
    .default({}),
});

const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const bearer = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!serviceRoleKey || !sameSecret(bearer, serviceRoleKey)) {
    return json({ error: "Unauthorized" }, 401);
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid request", fields: parsed.error.flatten().fieldErrors }, 400);
  }
  const { templateName, recipientEmail, idempotencyKey, templateData } = parsed.data;

  try {
    const result = await sendTemplateEmail(templateName, recipientEmail, {
      templateData,
      idempotencyKey,
      // The order email is the buyer's only emailed route to what they paid
      // for, so it is a transactional record: no unsubscribe footer, and an
      // earlier unsubscribe must not stop it.
      essential: ESSENTIAL_TEMPLATES.has(templateName),
    });
    if (result.sent) return json({ sent: true });
    // Expected outcome, not a fault: the address bounced, complained or unsubscribed.
    console.log(`[send-transactional-email] ${templateName} not sent: ${result.reason} (${idempotencyKey})`);
    return json({ sent: false, error: result.reason });
  } catch (error) {
    if (error instanceof EmailAPIError) {
      console.error(
        `[send-transactional-email] ${templateName} failed: ${error.code} (${error.status}) ${error.message}`,
      );
      return json({ error: error.code ?? "send_failed" }, error.status === 429 ? 429 : 502);
    }
    console.error("[send-transactional-email]", error);
    return json({ error: "send_failed" }, 500);
  }
});
