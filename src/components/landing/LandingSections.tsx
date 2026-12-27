import Link from "next/link";
import { ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { formatDateLong, formatRupiahCompact as rupiah } from "@/lib/format";
import { mediaUrl, type LandingData } from "@/lib/landing";
import {
  landingButton as button,
  landingContainer as container,
  landingH2 as h2,
  landingLede as lede,
} from "./LandingHero";

export type LandingNews = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  imageUrl: string;
  eventDate: Date;
};

export type LandingOffer = {
  principal: number;
  mandatoryPns: number;
  mandatoryPppk: number;
  activeMembers: number;
};

const faqs = [
  [
    "Siapa yang bisa menjadi anggota?",
    "Pegawai BKD Provinsi Jawa Timur berstatus PNS, PPPK, atau PPPK Paruh Waktu. Pendaftaran dilakukan melalui pengurus koperasi.",
  ],
  [
    "Berapa pinjaman yang bisa saya ajukan?",
    "Anggota PNS hingga Rp50 juta. Anggota PPPK dan PPPK Paruh Waktu hingga Rp40 juta. Tenor paling lama 20 bulan.",
  ],
  [
    "Bagaimana bunga dan cicilan dihitung?",
    "Bunga 10% per tahun dengan skema anuitas, jadi cicilan tetap sama setiap bulan. Seluruh bunga dibayar lebih dulu dari cicilan awal, lalu sisa cicilan mengurangi pokok.",
  ],
  [
    "Siapa yang menyetujui pinjaman?",
    "Pengajuan diperiksa Bendahara, disetujui Ketua Koperasi, lalu dicairkan. Setiap tahap bisa Anda lihat di akun anggota.",
  ],
  [
    "Apakah simpanan bisa ditarik?",
    "Simpanan sukarela bisa ditarik lewat pengajuan dari akun anggota, lalu diverifikasi pengurus.",
  ],
] as const;

export function LandingFactsAndBenefits({
  c,
  offer,
}: {
  c: LandingData;
  offer: LandingOffer;
}) {
  const facts = [
    [
      "Plafon pinjaman",
      "Rp50 juta",
      "Anggota PNS. PPPK dan Paruh Waktu hingga Rp40 juta.",
    ],
    ["Bunga per tahun", "10%", "Anuitas: cicilan sama besar setiap bulan."],
    [
      "Tenor maksimal",
      "20 bulan",
      "Anda bisa memilih tenor 1 sampai 20 bulan.",
    ],
    [
      "Simpanan pokok",
      rupiah(offer.principal),
      "Dibayar sekali, saat mendaftar.",
    ],
  ] as const;

  const benefits = [
    [
      c.feature2Title,
      `${c.feature2Text} Plafon Rp50 juta untuk PNS dan Rp40 juta untuk PPPK.`,
    ],
    [
      "Bagi hasil usaha",
      "Keuntungan koperasi kembali ke anggota lewat pembagian SHU pada Rapat Anggota Tahunan.",
    ],
    [c.feature1Title, c.feature1Text],
  ] as const;

  return (
    <>
      <section
        aria-label="Ketentuan pinjaman dan simpanan"
        className="border-y border-slate-200/70 bg-slate-50/60"
      >
        <dl className={`${container} grid grid-cols-2 lg:grid-cols-4`}>
          {facts.map(([label, value, note], i) => (
            <div
              key={label}
              className={`py-7 pr-4 sm:py-9 lg:px-8 lg:first:pl-0 ${
                i % 2 === 1 ? "pl-4 sm:pl-8" : ""
              } ${i > 0 ? "lg:border-l lg:border-slate-200/70" : ""} ${
                i % 2 === 1 ? "border-l border-slate-200/70" : ""
              } ${i > 1 ? "border-t border-slate-200/70 lg:border-t-0" : ""}`}
            >
              <dt className="text-sm font-medium text-slate-500">{label}</dt>
              <dd className="mt-2 text-[clamp(1.5rem,1.2vw+1.1rem,2.125rem)] leading-tight font-semibold tracking-[-0.025em] text-slate-950">
                {value}
              </dd>
              <dd className="mt-2 text-sm leading-snug text-slate-500">
                {note}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="keuntungan" className="py-20 lg:py-28">
        <div className={container}>
          <h2 className={`${h2} max-w-2xl`}>{c.featureTitle}</h2>
          <p className={lede}>{c.featureText}</p>
          <ul className="mt-12 grid gap-10 md:grid-cols-3 md:gap-12">
            {benefits.map(([title, text]) => (
              <li
                key={title}
                className="lp-rule lp-surface -mx-3 px-3 pt-6 pb-5"
              >
                <h3 className="text-lg font-semibold tracking-[-0.01em]">
                  {title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
                  {text}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

export function LandingSavingsAndJoin({
  c,
  offer,
}: {
  c: LandingData;
  offer: LandingOffer;
}) {
  return (
    <>
      <section id="simpanan" className="bg-slate-50 py-20 lg:py-28">
        <div
          className={`${container} grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20`}
        >
          <div>
            <h2 className={h2}>Mulai dengan {rupiah(offer.principal)}</h2>
            <p className={lede}>
              Simpanan menjadi dasar hak Anda atas pinjaman dan bagi hasil.
              Semua setoran tercatat dan bisa diperiksa dari akun anggota.
            </p>
          </div>
          <dl className="divide-y divide-slate-200 border-y border-slate-200">
            <SavingRow
              name="Simpanan pokok"
              amount={rupiah(offer.principal)}
              note="Sekali, saat mendaftar"
            />
            <SavingRow
              name="Simpanan wajib"
              amount={`${rupiah(offer.mandatoryPns)} / bulan`}
              note={`PNS. PPPK dan Paruh Waktu ${rupiah(offer.mandatoryPppk)} / bulan`}
            />
            <SavingRow
              name="Simpanan sukarela"
              amount="Bebas"
              note="Setor kapan saja, bisa ditarik"
            />
          </dl>
        </div>
      </section>

      <section id="bergabung" className="py-20 lg:py-28">
        <div
          className={`${container} grid gap-12 ${c.showcaseImage2 ? "lg:grid-cols-2 lg:items-center lg:gap-16" : ""}`}
        >
          <div>
            <h2 className={h2}>Tiga langkah menjadi anggota</h2>
            <p className={lede}>
              Pendaftaran melalui pengurus koperasi. Setelah terdaftar, Anda
              mendapat akun untuk mengurus simpanan dan pinjaman sendiri.
            </p>
            <ol
              className={`mt-10 grid gap-8 ${c.showcaseImage2 ? "" : "md:grid-cols-3 md:gap-10"}`}
            >
              <Step
                n={1}
                title="Daftar ke pengurus"
                text="Siapkan NIP/NI dan data kepegawaian Anda."
              />
              <Step
                n={2}
                title={`Setor pokok ${rupiah(offer.principal)}`}
                text="Dibayar sekali. Sejak itu Anda tercatat sebagai anggota."
              />
              <Step
                n={3}
                title="Masuk ke akun anggota"
                text="Pantau simpanan dan ajukan pinjaman secara online."
              />
            </ol>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link href="/login" className={`${button} lp-btn-primary`}>
                Sudah anggota? Masuk <ArrowRight size={17} />
              </Link>
            </div>
          </div>
          {c.showcaseImage2 && (
            <div className="lp-media">
              {/* eslint-disable-next-line @next/next/no-img-element -- CMS-uploaded WebP media served via /uploads */}
              <img
                src={mediaUrl(c.showcaseImage2)}
                alt="Kegiatan anggota Koperasi Praja Makmur"
                loading="lazy"
                decoding="async"
                className="aspect-[4/3.4] w-full object-cover"
              />
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export function LandingFaqAndNews({ news }: { news: LandingNews[] }) {
  return (
    <>
      <section
        id="faq"
        className="border-t border-slate-200/70 py-20 lg:py-28"
      >
        <div
          className={`${container} grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20`}
        >
          <div>
            <h2 className={h2}>Pertanyaan sebelum bergabung</h2>
            <p className={lede}>
              Pertanyaan lain bisa Anda sampaikan langsung kepada pengurus.
            </p>
          </div>
          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {faqs.map(([question, answer], i) => (
              <details
                key={question}
                className="landing-faq group"
                open={i === 0}
              >
                <summary className="lp-surface -mx-3 flex cursor-pointer list-none items-center justify-between gap-6 px-3 py-5 text-base font-semibold hover:text-blue-700">
                  {question}
                  <Plus
                    size={18}
                    className="landing-faq-icon shrink-0 text-slate-400 transition-transform duration-300"
                  />
                </summary>
                <p className="max-w-[60ch] pr-10 pb-6 text-[15px] leading-relaxed text-slate-600">
                  {answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {news.length > 0 && (
        <section
          id="berita"
          className="border-t border-slate-200/70 py-20 lg:py-28"
        >
          <div className={container}>
            <h2 className={h2}>Kabar koperasi</h2>
            <ul className="mt-10 grid gap-8 md:grid-cols-3">
              {news.map((post) => (
                <li key={post.id}>
                  <Link
                    href={`/berita/${post.slug}`}
                    className="landing-card group block"
                  >
                    <div className="lp-media">
                      {/* eslint-disable-next-line @next/next/no-img-element -- CMS-uploaded WebP media served via /uploads */}
                      <img
                        src={mediaUrl(post.imageUrl)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="aspect-[16/10] w-full object-cover"
                      />
                    </div>
                    <time className="mt-4 block text-xs font-medium text-slate-500">
                      {formatDateLong(post.eventDate)}
                    </time>
                    <h3 className="mt-1.5 text-lg leading-snug font-semibold [text-wrap:balance] group-hover:text-blue-700">
                      {post.title}
                    </h3>
                    <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-blue-700">
                      Baca <ArrowUpRight size={15} className="lp-arrow" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}

export function LandingCtaAndFooter({ c }: { c: LandingData }) {
  return (
    <>
      <section className="bg-slate-950 py-20 text-white lg:py-24">
        <div
          className={`${container} flex flex-col gap-8 md:flex-row md:items-center md:justify-between`}
        >
          <div className="max-w-xl">
            <h2 className="text-[clamp(1.75rem,2vw+1rem,2.5rem)] leading-[1.12] font-semibold tracking-[-0.025em] [text-wrap:balance]">
              {c.ctaTitle}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-300">
              {c.ctaText}
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            <a href="#bergabung" className={`${button} lp-btn-light`}>
              Gabung sekarang
            </a>
            <Link href="/login" className={`${button} lp-btn-outline`}>
              Masuk anggota
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200/70">
        <div
          className={`${container} flex flex-col gap-4 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between`}
        >
          <p>
            © {new Date().getFullYear()} Koperasi Pegawai Praja Makmur. Badan
            Hukum No. 682/BH/XVI.37/2015.
          </p>
          <nav aria-label="Tautan footer" className="flex gap-6 font-medium">
            <a href="#faq" className="lp-link py-2 hover:text-slate-900">
              FAQ
            </a>
            <Link href="/login" className="lp-link py-2 hover:text-slate-900">
              Masuk
            </Link>
          </nav>
        </div>
      </footer>
    </>
  );
}

function SavingRow({
  name,
  amount,
  note,
}: {
  name: string;
  amount: string;
  note: string;
}) {
  return (
    <div className="lp-surface -mx-4 flex flex-col gap-1 px-4 py-6 sm:flex-row sm:items-baseline sm:justify-between sm:gap-8">
      <div>
        <dt className="text-base font-semibold">{name}</dt>
        <dd className="mt-1 text-sm text-slate-500">{note}</dd>
      </div>
      <dd className="text-xl font-semibold tracking-[-0.01em] tabular-nums sm:text-right sm:whitespace-nowrap">
        {amount}
      </dd>
    </div>
  );
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <li className="group lp-surface -mx-3 flex gap-4 p-3">
      <span className="lp-step flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-300 text-sm font-semibold text-slate-700 tabular-nums">
        {n}
      </span>
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="mt-1 max-w-xs text-[15px] leading-relaxed text-slate-600">
          {text}
        </p>
      </div>
    </li>
  );
}
