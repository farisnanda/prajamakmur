import type { LandingData } from "@/lib/landing";
import { LandingHeader, LandingHero } from "./LandingHero";
import {
  LandingCtaAndFooter,
  LandingFactsAndBenefits,
  LandingFaqAndNews,
  LandingSavingsAndJoin,
  type LandingNews,
  type LandingOffer,
} from "./LandingSections";

export type { LandingNews, LandingOffer };

export function LandingView({
  c,
  news,
  offer,
}: {
  c: LandingData;
  news: LandingNews[];
  offer: LandingOffer;
}) {
  return (
    <>
      <a
        href="#konten"
        className="sr-only z-50 rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Lewati ke konten
      </a>
      <main
        id="konten"
        tabIndex={-1}
        className="landing-page min-h-screen bg-white text-slate-950 outline-none"
      >
        <LandingHeader />
        <LandingHero c={c} />
        <LandingFactsAndBenefits c={c} offer={offer} />
        <LandingSavingsAndJoin c={c} offer={offer} />
        <LandingFaqAndNews news={news} />
        <LandingCtaAndFooter c={c} />
      </main>
    </>
  );
}
