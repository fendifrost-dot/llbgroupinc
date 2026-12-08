// purchase-downloads
//
// Lets a buyer download what they paid for straight from the site, with no
// account. The checkout success page sends the Stripe Checkout session id it
// was returned with; that id is long, random and only known to the buyer, so
// it acts as the receipt. The function confirms the session is paid, works
// out which products it covers (a bundle fans out to its children) and
// returns short-lived signed links for every file those products include.
//
//   POST { sessionId }
//   ->   { status: "ready", groups: [{ title, items: [{ label, kind, url }] }] }
//   ->   { status: "pending" }   payment not confirmed yet; ask again shortly
//
// Nothing is hard-coded per course: files come from the products, courses and
// modules tables, so a new course or module is included as soon as its rows
// and files exist.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, fail, json } from "../_shared/cors.ts";
import { createStripeClient, type StripeEnv } from "../_shared/stripe.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const SIGNED_URL_TTL_SECONDS = 6 * 60 * 60; // The page asks again on every load.
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{20,}$/;
const EBOOK_PATH = "course-docs/ebook/LLB_EBOOK_7_PRINCIPLES_v1.pdf";

// deno-lint-ignore no-explicit-any
type Admin = ReturnType<typeof createClient<any, "public", any>>;
type Item = { label: string; kind: "video" | "audio" | "pdf"; url: string };
type Group = { title: string; items: Item[] };

const fileName = (title: string, ext: string) =>
  `${title.replace(/[^A-Za-z0-9]+/g, " ").trim().replace(/ /g, "-")}.${ext}`;

async function sign(admin: Admin, stored: string | null, downloadAs: string): Promise<string | null> {
  if (!stored) return null;
  const slash = stored.indexOf("/");
  if (slash <= 0) return null;
  const { data, error } = await admin.storage
    .from(stored.slice(0, slash))
    .createSignedUrl(stored.slice(slash + 1), SIGNED_URL_TTL_SECONDS, { download: downloadAs });
  if (error || !data) {
    console.warn(`[purchase-downloads] no object at ${stored}`, error);
    return null;
  }
  return data.signedUrl;
}

/** The product a paid session bought: from our own record, else from Stripe. */
async function paidProductId(admin: Admin, sessionId: string): Promise<string | "refunded" | null> {
  const { data: purchase } = await admin
    .from("purchases")
    .select("product_id, status")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (purchase?.status === "refunded") return "refunded";
  if (purchase?.status === "paid" && purchase.product_id) return purchase.product_id as string;

  // The webhook has not recorded it (yet). Ask Stripe directly so a buyer is
  // never left waiting on our own bookkeeping.
  const env: StripeEnv = sessionId.startsWith("cs_live_") ? "live" : "sandbox";
  try {
    const session = await createStripeClient(env).checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== "paid") return null;
    const productId = session.metadata?.product_id;
    return typeof productId === "string" && productId ? productId : null;
  } catch (error) {
    console.warn("[purchase-downloads] stripe lookup failed", error);
    return null;
  }
}

async function groupsFor(admin: Admin, productId: string): Promise<Group[]> {
  const { data: children } = await admin
    .from("bundle_items")
    .select("child_product_id")
    .eq("bundle_product_id", productId);
  const ids = children?.length ? children.map((row) => row.child_product_id as string) : [productId];

  const { data: products } = await admin
    .from("products")
    .select("id, title, type, sort")
    .in("id", ids)
    .order("sort");

  const groups: Group[] = [];
  for (const product of products ?? []) {
    const items: Item[] = [];
    if (product.type === "download") {
      const url = await sign(admin, EBOOK_PATH, fileName(product.title as string, "pdf"));
      if (url) items.push({ label: "E-book (PDF)", kind: "pdf", url });
    }
    const { data: courses } = await admin
      .from("courses")
      .select("id, title, workbook_path")
      .eq("product_id", product.id);
    for (const course of courses ?? []) {
      const workbook = await sign(admin, course.workbook_path as string | null, fileName(`${course.title} Workbook`, "pdf"));
      if (workbook) items.push({ label: "Workbook (PDF)", kind: "pdf", url: workbook });
      const { data: modules } = await admin
        .from("modules")
        .select("sort, title, video_path, audio_path")
        .eq("course_id", course.id)
        .order("sort");
      for (const module of modules ?? []) {
        const name = `Module ${module.sort} ${module.title}`;
        const video = await sign(admin, module.video_path as string | null, fileName(name, "mp4"));
        if (video) items.push({ label: `Module ${module.sort}: ${module.title} (video)`, kind: "video", url: video });
        const audio = await sign(admin, module.audio_path as string | null, fileName(name, "mp3"));
        if (audio) items.push({ label: `Module ${module.sort}: ${module.title} (audio)`, kind: "audio", url: audio });
      }
    }
    if (items.length) groups.push({ title: product.title as string, items });
  }
  return groups;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { sessionId } = await req.json();
    if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) {
      return json({ error: "A valid order reference is required." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const productId = await paidProductId(admin, sessionId);
    if (productId === "refunded") return json({ status: "refunded" });
    if (!productId) return json({ status: "pending" });

    return json({ status: "ready", groups: await groupsFor(admin, productId) });
  } catch (error) {
    return fail("purchase-downloads", error);
  }
});
