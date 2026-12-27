import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { mediaUrl, type LandingData } from "@/lib/landing";
import { LandingSimulator } from "./LandingSimulator";

export const landingContainer = "mx-auto w-full max-w-6xl px-5 sm:px-8";
export const landingH2 =
  "text-[clamp(1.75rem,2vw+1rem,2.5rem)] font-semibold leading-[1.12] tracking-[-0.025em] text-slate-950 [text-wrap:balance]";
export const landingLede =
  "mt-4 max-w-xl text-base leading-relaxed text-slate-600 [text-wrap:pretty]";
export const landingButton =
  "lp-btn inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold";

export function LandingHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
      <div
        className={`${landingContainer} flex h-16 items-center justify-between gap-6`}
      >
        <Link
          href="/"
          className="flex items-center gap-2.5"
          aria-label="Praja Makmur, beranda"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-[13px] font-bold text-white">
            PM
          </span>
          <span className="text-[15px] font-semibold">Praja Makmur</span>
        </Link>
        <nav
          aria-label="Navigasi halaman"
          className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex"
        >
          <a href="#keuntungan" className="lp-link hover:text-slate-950">
            Keuntungan
          </a>
          <a href="#simpanan" className="lp-link hover:text-slate-950">
            Simpanan
          </a>
          <a href="#bergabung" className="lp-link hover:text-slate-950">
            Cara bergabung
          </a>
          <a href="#faq" className="lp-link hover:text-slate-950">
            FAQ
          </a>
        </nav>
        <Link
          href="/login"
          className="lp-btn inline-flex h-10 items-center rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Masuk
        </Link>
      </div>
    </header>
  );
}

export function LandingHero({ c }: { c: LandingData }) {
  return (
    <section className="landing-hero relative isolate overflow-hidden">
      {c.heroPhoto && (
        <div
          aria-hidden="true"
          className="landing-photo absolute inset-x-0 top-0 -z-10 h-[36rem] lg:inset-0 lg:h-auto"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- CMS-uploaded WebP media served via /uploads */}
          <img
            src={mediaUrl(c.heroPhoto)}
            alt=""
            fetchPriority="high"
            decoding="async"
            className="landing-photo-img h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-slate-950/70 lg:bg-transparent lg:bg-gradient-to-r lg:from-slate-950/85 lg:via-slate-950/60 lg:to-slate-950/15" />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-white lg:hidden" />
        </div>
      )}
      <div
        className={`${landingContainer} grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1fr_26rem] lg:gap-20 lg:py-24`}
      >
        <div>
          <h1
            className={`text-[clamp(2.25rem,3.4vw+1rem,3.75rem)] leading-[1.06] font-semibold tracking-[-0.035em] [text-wrap:balance] ${c.heroPhoto ? "text-white" : ""}`}
          >
            {c.heroTitle}
          </h1>
          <p
            className={`mt-6 max-w-lg text-[clamp(1rem,0.3vw+0.95rem,1.125rem)] leading-relaxed [text-wrap:pretty] ${c.heroPhoto ? "text-slate-200" : "text-slate-600"}`}
          >
            Pinjaman hingga{" "}
            <b
              className={`font-semibold ${c.heroPhoto ? "text-white" : "text-slate-950"}`}
            >
              Rp50 juta
            </b>{" "}
            dengan bunga{" "}
            <b
              className={`font-semibold ${c.heroPhoto ? "text-white" : "text-slate-950"}`}
            >
              10% per tahun
            </b>
            , simpanan yang tercatat rapi, dan bagi hasil untuk setiap anggota.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a href="#bergabung" className={`${landingButton} lp-btn-primary`}>
              Gabung jadi anggota <ArrowRight size={17} />
            </a>
            <Link
              href={c.primaryUrl}
              className={`${landingButton} lp-btn-ghost ${c.heroPhoto ? "lp-btn-on-photo" : ""}`}
            >
              {c.primaryLabel}
            </Link>
          </div>
        </div>
        <div id="simulasi">
          <LandingSimulator />
        </div>
      </div>
    </section>
  );
}
