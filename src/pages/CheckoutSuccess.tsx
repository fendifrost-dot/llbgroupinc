import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout/Layout";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { PurchaseDownloads } from "@/components/course/PurchaseDownloads";

/**
 * Stripe Embedded Checkout returns here with ?session_id=... Entitlements are
 * granted by payments-webhook, not here; this page only reports and refetches
 * the cached entitlement list so a signed-in buyer sees their new program
 * without a hard refresh. Every buyer, signed in or not, also gets direct
 * download links for the order (PurchaseDownloads), keyed on the session id.
 */
const CheckoutSuccess = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get("session_id");

  useEffect(() => {
    if (!user) return;
    // Stripe returns the buyer at roughly the same moment it delivers the
    // webhook that grants access, so refetch every two seconds for a while.
    const invalidate = () =>
      queryClient.invalidateQueries({ queryKey: ["entitlements", user.id] });
    invalidate();
    const interval = window.setInterval(invalidate, 2000);
    const stop = window.setTimeout(() => window.clearInterval(interval), 30000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(stop);
    };
  }, [user, queryClient]);

  return (
    <Layout>
      <PageHeader
        overline="Enrollment Confirmed"
        title="Thank You"
        description="Your payment was received. Your downloads are below."
      />

      <section className="py-20 lg:py-28">
        <div className="section-container">
          <div className="max-w-2xl">
            {sessionId && (
              <div className="mb-12">
                <h2 className="font-serif text-2xl font-semibold text-foreground mb-4">
                  Your Downloads
                </h2>
                <PurchaseDownloads sessionId={sessionId} />
              </div>
            )}

            {user ? (
              <Button variant="hero" asChild>
                <Link to="/learn">
                  Go to Your Programs
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <div>
                <h2 className="font-serif text-2xl font-semibold text-foreground mb-4">
                  Want an Account? (Optional)
                </h2>
                <p className="text-muted-foreground leading-relaxed mb-4">
                  An account lets you watch your program inside the site and
                  keep track of your progress. We sent an invitation to the
                  email address you used at checkout, with the subject line
                  "You have been invited". Open it and choose "Accept the
                  invite" to set your password.
                </p>
                <p className="text-sm text-muted-foreground leading-relaxed mb-8">
                  Prefer not to? You can skip it. Your downloads above are
                  everything you purchased. Already have an account with that
                  address? Sign in and your program is waiting in My Learning.
                </p>
                <Button variant="hero-outline" asChild>
                  <Link to="/signin">Sign In</Link>
                </Button>
              </div>
            )}

            <p className="mt-12 pt-8 border-t border-border text-xs text-muted-foreground leading-relaxed">
              A receipt has been sent by our payment processor. For questions
              about your enrollment, reach us through wearelivinglifebalanced.com/book.
            </p>
          </div>
        </div>
      </section>
    </Layout>
  );
};

export default CheckoutSuccess;
