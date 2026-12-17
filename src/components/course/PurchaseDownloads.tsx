import { useEffect, useState } from "react";
import { Download, FileText, Headphones, Loader2, Video } from "lucide-react";
import { callFunction } from "@/lib/supabase-app";

type Item = { label: string; kind: "video" | "audio" | "pdf"; url: string };
type Group = { title: string; items: Item[] };
type Result = { status: "ready" | "pending" | "refunded"; groups?: Group[] };

const ICONS = { video: Video, audio: Headphones, pdf: FileText };
const RETRY_MS = 3000;
const MAX_TRIES = 20;

/**
 * Everything a paid order includes, as direct download links. Works without an
 * account: the Stripe session id in the page address is the buyer's receipt,
 * and purchase-downloads turns it into signed links. Payment confirmation can
 * trail the redirect by a few seconds, so "pending" is retried for a minute.
 */
export function PurchaseDownloads({ sessionId }: { sessionId: string }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "pending" | "refunded" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let tries = 0;

    const load = async () => {
      tries += 1;
      try {
        const result = await callFunction<Result>("purchase-downloads", { sessionId });
        if (cancelled) return;
        if (result.status === "ready") {
          setGroups(result.groups ?? []);
          setState("ready");
        } else if (result.status === "refunded") {
          setState("refunded");
        } else if (tries < MAX_TRIES) {
          timer = window.setTimeout(load, RETRY_MS);
        } else {
          setState("pending");
        }
      } catch {
        if (cancelled) return;
        if (tries < MAX_TRIES) timer = window.setTimeout(load, RETRY_MS);
        else setState("error");
      }
    };
    load();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [sessionId]);

  if (state === "loading") {
    return (
      <p className="flex items-center gap-3 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Confirming your payment and preparing your downloads.
      </p>
    );
  }

  if (state === "refunded") {
    return <p className="text-muted-foreground">This order was refunded, so its downloads are no longer available.</p>;
  }

  if (state !== "ready" || !groups?.length) {
    return (
      <p className="text-muted-foreground leading-relaxed">
        We could not load your downloads just now. Refresh this page in a
        minute. If they still do not appear, reach us through
        wearelivinglifebalanced.com/book and we will send them to you.
      </p>
    );
  }

  return (
    <div className="space-y-10">
      <p className="text-sm text-muted-foreground leading-relaxed">
        Save or bookmark this page. You can come back to it any time to
        download your files again.
      </p>
      {groups.map((group) => (
        <div key={group.title}>
          <h3 className="font-serif text-xl font-semibold text-foreground mb-4">{group.title}</h3>
          <ul className="divide-y divide-border border-y border-border">
            {group.items.map((item) => {
              const Icon = ICONS[item.kind];
              return (
                <li key={item.url}>
                  <a
                    href={item.url}
                    className="flex items-center gap-3 py-3 text-foreground hover:text-primary transition-colors"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="flex-1">{item.label}</span>
                    <Download className="h-4 w-4 shrink-0" />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
