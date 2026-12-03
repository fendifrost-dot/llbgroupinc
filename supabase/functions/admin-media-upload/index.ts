// admin-media-upload
//
// Lets a signed-in admin put course files into the private buckets without the
// service role key ever leaving the backend. The caller asks for a bucket and an
// object path; the function checks the admin role server-side and returns a
// one-time signed upload URL. The bytes then go straight to storage with a PUT,
// so file size is bounded by the bucket limit, not by this function.
//
//   POST { bucket: "course-media", path: "c1/LLB_C1_M1_v1.mp4", upsert?: true }
//   ->   { signedUrl, token, path }
//
// Then: PUT <signedUrl> with the file as the body and its Content-Type.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, fail, json } from "../_shared/cors.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const BUCKETS = new Set(["course-media", "course-docs", "course-public"]);
// Plain relative object keys only: no leading slash, no "..", no empty segments.
const SAFE_PATH = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._\-/]{1,300}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const scoped = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userError } = await scoped.auth.getUser();
    if (userError || !userData.user) return json({ error: "Unauthorized" }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: isAdmin, error: roleError } = await admin.rpc("has_role", {
      p_user_id: userData.user.id,
      p_role: "admin",
    });
    if (roleError) return fail("admin-media-upload role", roleError);
    if (!isAdmin) return json({ error: "Forbidden" }, 403);

    const { bucket, path, upsert } = await req.json();
    if (!BUCKETS.has(bucket)) return json({ error: "Unknown bucket" }, 400);
    if (typeof path !== "string" || !SAFE_PATH.test(path)) return json({ error: "Invalid path" }, 400);

    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUploadUrl(path, { upsert: upsert === true });
    if (error || !data) return fail("admin-media-upload sign", error);

    console.log(`[admin-media-upload] ${userData.user.email} -> ${bucket}/${path}`);
    return json({ signedUrl: data.signedUrl, token: data.token, path: data.path });
  } catch (error) {
    return fail("admin-media-upload", error);
  }
});
