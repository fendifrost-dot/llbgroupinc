// resend-order-email
//
// Support tool: sends a paid order's download email again, for a buyer who
// says they never got their link. Service role only: the caller must send the
// project's service role key as the bearer token (scripts/resend-order-email.mjs
// does this, and so does Lovable's agent). It never takes a recipient address;
// the email always goes to the address recorded on the order.
//
//   POST { sessionId }  -> resend that order
//   POST { email }      -> resend every paid order for that address
//   ->   { results: [{ sessionId, product, email, sent }] }

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, fail, json } from "../_shared/cors.ts";
import { sendOrderEmail } from "../_shared/order-email.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const bearer = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!serviceRoleKey || bearer !== serviceRoleKey) return json({ error: "Unauthorized" }, 401);

  try {
    const { sessionId, email } = await req.json();
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

    let query = admin
      .from("purchases")
      .select("stripe_session_id, email, product_id")
      .eq("status", "paid");
    if (typeof sessionId === "string" && sessionId) query = query.eq("stripe_session_id", sessionId);
    else if (typeof email === "string" && email) query = query.ilike("email", email.trim());
    else return json({ error: "sessionId or email is required" }, 400);

    const { data: orders, error } = await query;
    if (error) throw error;
    if (!orders?.length) return json({ results: [], note: "no paid order matches" }, 404);

    const resendId = Date.now().toString(36);
    const results = [];
    for (const order of orders) {
      const { data: product } = await admin
        .from("products")
        .select("title")
        .eq("id", order.product_id)
        .maybeSingle();
      const title = (product?.title as string | undefined) ?? "Your order";
      const sent = order.email
        ? await sendOrderEmail(admin, {
          sessionId: order.stripe_session_id as string,
          email: order.email as string,
          productTitle: title,
          resendId,
        })
        : false;
      results.push({ sessionId: order.stripe_session_id, product: title, email: order.email, sent });
    }
    return json({ results });
  } catch (error) {
    return fail("resend-order-email", error);
  }
});
