// admin-media-upload
//
// Loads course files into the private buckets without the service role key
// ever leaving the backend. The caller sends a one-time upload token (its
// SHA-256 hash must be an unexpired row in media_upload_tokens) plus a bucket
// and object path, and gets back a signed upload URL. The bytes then go
// straight to storage with a PUT, so size is bounded by the bucket limit.
//
//   POST  x-upload-token: <token>
//         { bucket: "course-media", path: "c1/LLB_C1_M1_v1.mp4", upsert?: true }
//   ->    { signedUrl, token, path }
//
// Then: PUT <signedUrl> with the file as the body and its Content-Type.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, fail, json } from "../_shared/cors.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const BUCKETS = new Set(["course-media", "course-docs", "course-public"]);
// Plain relative object keys only: no leading slash, no "..", no empty segments.
const SAFE_PATH = /^(?!\/)(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9._\-/]{1,300}$/;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const token = req.headers.get("x-upload-token") ?? "";
    if (token.length < 32) return json({ error: "Unauthorized" }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: row, error: tokenError } = await admin
      .from("media_upload_tokens")
      .select("expires_at")
      .eq("token_sha256", await sha256Hex(token))
      .maybeSingle();
    if (tokenError) return fail("admin-media-upload token", tokenError);
    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
      return json({ error: "Unauthorized" }, 401);
    }

    const { bucket, path, upsert } = await req.json();
    if (!BUCKETS.has(bucket)) return json({ error: "Unknown bucket" }, 400);
    if (typeof path !== "string" || !SAFE_PATH.test(path)) return json({ error: "Invalid path" }, 400);

    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUploadUrl(path, { upsert: upsert === true });
    if (error || !data) return fail("admin-media-upload sign", error);

    console.log(`[admin-media-upload] ${bucket}/${path}`);
    return json({ signedUrl: data.signedUrl, token: data.token, path: data.path });
  } catch (error) {
    return fail("admin-media-upload", error);
  }
});
