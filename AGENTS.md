
- App emails send only through `supabase/functions/_shared/transactional-email-templates/send-email.ts` (Lovable managed email; no queue, tables or unsubscribe page). `send-transactional-email` is a service-role-only wrapper with a template allow-list, kept because `_shared/order-email.ts` invokes it; never expose sending to the browser.
