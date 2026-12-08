// Order email: the buyer's link back to everything they bought.
//
// Every paid order gets one email with a link to its download page,
// <SITE_URL>/checkout/success?session_id=<Stripe session id>. That page works
// without an account (purchase-downloads turns the session id into fresh
// signed links on every visit), so the link keeps working after the buyer
// closes the tab, and it is the same for a guest and a signed-in buyer.
//
// Sending goes through Lovable's built-in app email: one shared edge function,
// send-transactional-email, with the "order-downloads" template registered in
// _shared/transactional-email-templates/. Until that function and the sender
// domain exist, the call fails, the failure is logged, and nothing else in the
// purchase is affected: an email is never allowed to break an order.

type AdminClient = {
  functions: {
    // deno-lint-ignore no-explicit-any
    invoke: (name: string, options: { body: Record<string, unknown> }) => Promise<{ data: any; error: any }>;
  };
};

export const ORDER_EMAIL_TEMPLATE = "order-downloads";

export interface OrderEmail {
  sessionId: string;
  email: string;
  name?: string | null;
  productTitle: string;
  /** Distinguishes a deliberate resend from Stripe retrying the same webhook. */
  resendId?: string;
}

export function downloadPageUrl(siteUrl: string, sessionId: string): string {
  return `${siteUrl.replace(/\/$/, "")}/checkout/success?session_id=${encodeURIComponent(sessionId)}`;
}

/** Returns true when the email was accepted for sending. Never throws. */
export async function sendOrderEmail(admin: AdminClient, order: OrderEmail): Promise<boolean> {
  const siteUrl = Deno.env.get("SITE_URL") ?? "";
  if (!siteUrl) {
    console.error(`[order-email] SITE_URL is not set; no email for ${order.sessionId}`);
    return false;
  }
  try {
    const { data, error } = await admin.functions.invoke("send-transactional-email", {
      body: {
        templateName: ORDER_EMAIL_TEMPLATE,
        recipientEmail: order.email,
        // Stripe retries a webhook until it gets a 2xx; the key keeps a retry
        // from sending a second copy. A resend gets its own key.
        idempotencyKey: order.resendId
          ? `${ORDER_EMAIL_TEMPLATE}-${order.sessionId}-resend-${order.resendId}`
          : `${ORDER_EMAIL_TEMPLATE}-${order.sessionId}`,
        templateData: {
          productTitle: order.productTitle,
          downloadUrl: downloadPageUrl(siteUrl, order.sessionId),
          buyerName: order.name ?? "",
        },
      },
    });
    if (error || (data && typeof data === "object" && "error" in data)) {
      console.error(`[order-email] send failed for ${order.sessionId}`, error ?? data);
      return false;
    }
    console.log(`[order-email] sent ${ORDER_EMAIL_TEMPLATE} for ${order.sessionId}`);
    return true;
  } catch (error) {
    console.error(`[order-email] send failed for ${order.sessionId}`, error);
    return false;
  }
}
