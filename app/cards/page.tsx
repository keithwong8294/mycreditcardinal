import type { Metadata } from "next";
import Link from "next/link";
import { COMPARISONS, PUBLIC_CARDS, SAMPLE_MONTHLY, cardSlug, dollars, fullName, sampleScore } from "@/lib/cardPages";
import { CardArt } from "@/components/CardArt";
import { PublicShell } from "@/components/PublicShell";

export const metadata: Metadata = {
  title: "Every card, valued at real spending — MyCreditCardinal",
  description:
    "What each popular credit card is worth in a year after its annual fee, at typical spending, plus head-to-head comparisons. No affiliate links.",
  alternates: { canonical: "/cards" },
};

export default function CardsIndex() {
  const issuers = [...new Set(PUBLIC_CARDS.map((c) => c.issuer))];
  return (
    <PublicShell>
      <h1 className="font-serif text-[38px] sm:text-[48px] leading-[1.02]">Every card, valued</h1>
      <p className="mt-3 text-[15px] text-[#57534e] max-w-2xl">
        What each card is worth a year after its fee, on its own at {dollars(SAMPLE_MONTHLY)} a month of typical spending,
        with points at cash-out value. Open a card for its earn rates, credits and year 1 value.
      </p>

      <div className="mt-10 space-y-10">
        {issuers.map((issuer) => (
          <section key={issuer}>
            <h2 className="text-[17px] font-semibold">{issuer}</h2>
            <div className="mt-3 grid sm:grid-cols-2 gap-2">
              {PUBLIC_CARDS.filter((c) => c.issuer === issuer).map((c) => (
                <Link
                  key={c.id}
                  href={`/cards/${cardSlug(c)}`}
                  className="flex items-center gap-3 bg-white border border-[#1c1917]/10 rounded-lg p-2.5 hover:border-[#1c1917]/30"
                >
                  <CardArt card={c} className="w-14 h-[35px] rounded-[4px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium truncate">{c.name}</span>
                    <span className="block text-[12px] text-[#78716c]">{c.fee ? `$${c.fee} fee` : "No fee"}</span>
                  </span>
                  <span className="font-mono text-[14px] text-[#b3261e] shrink-0">{dollars(sampleScore([c.id]).floor.net)}/yr</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="mt-14">
        <h2 className="text-[17px] font-semibold">Popular comparisons</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {COMPARISONS.map((p) => (
            <Link
              key={p.slug}
              href={`/compare/${p.slug}`}
              className="px-3 py-1.5 rounded-full bg-white border border-[#1c1917]/15 text-[13px] hover:border-[#1c1917]/40"
            >
              {fullName(p.a)} vs {fullName(p.b)}
            </Link>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
