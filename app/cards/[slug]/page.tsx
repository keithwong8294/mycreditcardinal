import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CATEGORIES } from "@/lib/categories";
import { CURRENCY_MAP } from "@/lib/currencies";
import { categoryRate, rateLabel } from "@/lib/cardDisplay";
import {
  PUBLIC_CARDS,
  SAMPLE_MONTHLY,
  cardBySlug,
  cardSlug,
  dollars,
  fullName,
  relatedComparisons,
  sampleScore,
} from "@/lib/cardPages";
import { portalRateFor } from "@/lib/portal";
import { CardArt } from "@/components/CardArt";
import { PointValueToggle } from "@/components/PointValueToggle";
import { PublicShell, PV } from "@/components/PublicShell";

export const dynamicParams = false;

export function generateStaticParams() {
  return PUBLIC_CARDS.map((c) => ({ slug: cardSlug(c) }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const card = cardBySlug((await params).slug);
  if (!card) return {};
  const s = sampleScore([card.id]).floor;
  const name = fullName(card);
  return {
    title: `${name}: what it's really worth a year — MyCreditCardinal`,
    description: `${name} earns about ${dollars(s.net)} a year at ${dollars(SAMPLE_MONTHLY)}/month of typical spending, after its ${
      card.fee ? `$${card.fee} annual fee` : "$0 annual fee"
    }${s.subs ? `, and ${dollars(s.firstYear)} in year 1 with the sign-up bonus` : ""}. Earn rates, credits and where they can be used.`,
    alternates: { canonical: `/cards/${cardSlug(card)}` },
  };
}

const ficoLabel = (min: number | null) =>
  min == null ? "Not published" : min >= 750 ? `Excellent (${min}+)` : min >= 700 ? `Good (${min}+)` : min >= 660 ? `Fair (${min}+)` : `Building (${min}+)`;

const cents = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}¢`;

export default async function CardPage({ params }: { params: Promise<{ slug: string }> }) {
  const card = cardBySlug((await params).slug);
  if (!card) notFound();

  const score = sampleScore([card.id]);
  const currency = CURRENCY_MAP[card.currency];
  const credits = card.perks_json.filter((p) => p.annual_credit || p.annual_points);
  const otherPerks = card.perks_json.filter((p) => !p.annual_credit && !p.annual_points);
  const related = relatedComparisons(card);
  const floorCpp = (currency?.floor ?? 100) / 100;
  const mccCpp = (currency?.composite ?? 100) / 100;
  const isCash = card.currency === "cash" || card.currency === "discover";
  const bonusLabel = (pts: number) =>
    isCash
      ? `$${(pts / 100).toLocaleString()} back`
      : `${pts.toLocaleString()} ${/miles/i.test(currency?.name ?? "") ? "miles" : "points"}`;

  return (
    <PublicShell>
      <Link href="/cards" className="text-[13px] text-[#78716c] hover:text-[#1c1917]">
        ← All cards
      </Link>

      <div className="mt-5 flex flex-col sm:flex-row gap-6 sm:items-center">
        <CardArt card={card} className="w-44 h-[110px] rounded-lg shadow-[0_2px_8px_rgba(0,0,0,0.15)]" />
        <div>
          <p className="text-[13px] text-[#78716c]">{card.issuer} · {card.network}{card.business ? " · Business" : ""}</p>
          <h1 className="font-serif text-[38px] sm:text-[48px] leading-[1.02] mt-1">{card.name}</h1>
          <p className="mt-2 text-[15px] text-[#57534e]">
            {card.fee ? `$${card.fee} annual fee` : "No annual fee"} · Earns {currency?.name ?? card.currency}
          </p>
        </div>
      </div>

      {/* ── Value ── */}
      <section className="mt-10 bg-white border border-[#1c1917]/10 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold">What it&apos;s worth as your only card</h2>
          <PointValueToggle />
        </div>
        <p className="mt-1 text-[13px] text-[#78716c]">
          At typical spending of {dollars(SAMPLE_MONTHLY)} a month, with every statement credit used.{" "}
          <PV floor="Points at cash-out value." mcc="Points at MCC values." />{" "}
          <Link href="/point-values" className="underline underline-offset-2">How we value points</Link>
        </p>
        <div className="mt-4 grid grid-cols-2 gap-4 font-mono">
          <div>
            <div className="text-[12px] text-[#78716c] font-sans">Year 1</div>
            <div className="text-[28px]"><PV floor={dollars(score.floor.firstYear)} mcc={dollars(score.mcc.firstYear)} /></div>
          </div>
          <div>
            <div className="text-[12px] text-[#78716c] font-sans">Each year after</div>
            <div className="text-[28px] text-[#b3261e]"><PV floor={dollars(score.floor.net)} mcc={dollars(score.mcc.net)} /></div>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-[#57534e]">
          {(["floor", "mcc"] as const).map((m) => (
            <span key={m} className={m === "floor" ? "pv-floor" : "pv-mcc"}>
              {dollars(score[m].rewards)} earned
              {score[m].credits > 0 && <> + {dollars(score[m].credits)} credits</>}
              {card.fee > 0 && <> − {dollars(score[m].fees)} fee</>}
              {score[m].subs > 0 && <>, plus a {dollars(score[m].subs)} sign-up bonus in year 1</>}
            </span>
          ))}
        </p>
        <Link
          href={`/sandbox?w=${card.id}`}
          className="mt-4 inline-block text-[14px] font-medium text-[#b3261e] hover:underline underline-offset-4"
        >
          Try it with your own spending →
        </Link>
      </section>

      {/* ── Earn rates ── */}
      <section className="mt-10">
        <h2 className="text-[17px] font-semibold">Earn rates</h2>
        <p className="mt-1 text-[13px] text-[#78716c]">
          What a dollar earns in each category.{" "}
          <PV floor={`Value at ${cents(floorCpp)} a point.`} mcc={`Value at ${cents(mccCpp)} a point.`} />
        </p>
        <div className="mt-3 bg-white border border-[#1c1917]/10 rounded-xl divide-y divide-[#1c1917]/10">
          {CATEGORIES.map((cat) => {
            const rate = categoryRate(card, cat.id);
            return (
              <div key={cat.id} className="flex items-center justify-between px-4 py-2.5 text-[14px]">
                <span>
                  {cat.label}
                  {card.merchant_bonus?.[cat.id] && (
                    <span className="text-[12px] text-[#78716c]">
                      {" "}· {card.merchant_bonus[cat.id].rate}x at {card.merchant_bonus[cat.id].where}
                    </span>
                  )}
                  {card.merchant_only?.[cat.id] && (
                    <span className="text-[12px] text-[#78716c]"> · {card.merchant_only[cat.id]} only</span>
                  )}
                  {card.portal && portalRateFor(card, cat.id) > (card.earn_json[cat.id] ?? 1) && (
                    <span className="text-[12px] text-[#78716c]"> · via {card.portal.name}</span>
                  )}
                </span>
                <span className="flex items-baseline gap-3 tabular-nums">
                  <span className="font-semibold">{rate ? rateLabel(card, rate) : <span className="font-normal text-[#78716c]">—</span>}</span>
                  <span className="text-[12px] text-[#78716c] w-12 text-right">
                    {rate > 0 && <PV floor={cents(rate * floorCpp)} mcc={cents(rate * mccCpp)} />}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
        <ul className="mt-2 text-[13px] text-[#57534e] space-y-1">
          {categoryRate(card, "rent") === 0 && <li>— means the card earns nothing there (most landlords charge a fee to pay by card).</li>}
          {card.rotating && <li>5% in rotating categories each quarter, up to ${card.rot_cap ?? 1500} a quarter once activated.</li>}
          {card.custom_select && card.custom_rate != null && (
            <li>
              {rateLabel(card, card.custom_rate)} in a category you pick
              {card.custom_opts?.length ? ` (${card.custom_opts.map((o) => CATEGORIES.find((c) => c.id === o)?.label ?? o).join(", ")})` : ""}.
            </li>
          )}
          {Object.entries(card.caps_json).map(([cat, cap]) => (
            <li key={cat}>
              Bonus rate on {CATEGORIES.find((c) => c.id === cat)?.label.toLowerCase() ?? cat} is capped at ${cap.toLocaleString()} a{" "}
              {card.cap_period ?? "year"}.
            </li>
          ))}
          {card.portal && (
            <li>
              Through {card.portal.name}:{card.portal.travel ? ` ${rateLabel(card, card.portal.travel)} on flights` : ""}
              {card.portal.hotels ? `${card.portal.travel ? "," : ""} ${rateLabel(card, card.portal.hotels)} on hotels` : ""}.
            </li>
          )}
        </ul>
      </section>

      {/* ── Credits ── */}
      {credits.length > 0 && (
        <section className="mt-10">
          <h2 className="text-[17px] font-semibold">Statement credits and yearly bonuses</h2>
          <p className="mt-1 text-[13px] text-[#78716c]">
            Counted at full value above. Most only work with one company or booking site, so count only the ones you&apos;d use anyway.
          </p>
          <div className="mt-3 bg-white border border-[#1c1917]/10 rounded-xl divide-y divide-[#1c1917]/10">
            {credits.map((p) => (
              <div key={p.label} className="flex items-start justify-between gap-4 px-4 py-2.5">
                <div>
                  <div className="text-[14px]">{p.label}</div>
                  {p.where && (
                    <div className="text-[12px] text-[#78716c]">{p.annual_points ? p.where : `Only for ${p.where}`}</div>
                  )}
                </div>
                <div className="text-[13px] text-[#57534e] text-right shrink-0">{p.value}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Details ── */}
      <section className="mt-10 grid sm:grid-cols-2 gap-6">
        <div>
          <h2 className="text-[17px] font-semibold">Sign-up bonus</h2>
          <p className="mt-2 text-[14px] text-[#57534e]">
            {card.sub_json
              ? `${bonusLabel(card.sub_json.points)} after $${card.sub_json.spend_requirement.toLocaleString()} spent in ${card.sub_json.timeframe_months} months.`
              : "No sign-up bonus right now."}
            {card.sub_hi_json && card.sub_hi_json.points > (card.sub_json?.points ?? 0) &&
              ` The best offer we've seen was ${bonusLabel(card.sub_hi_json.points)}.`}
          </p>
        </div>
        <div>
          <h2 className="text-[17px] font-semibold">Details</h2>
          <dl className="mt-2 text-[14px] text-[#57534e] space-y-1">
            <div className="flex justify-between gap-4"><dt>Foreign transaction fee</dt><dd>{card.ftf ? `${card.ftf}%` : "None"}</dd></div>
            <div className="flex justify-between gap-4"><dt>Credit needed</dt><dd>{ficoLabel(card.fico_min)}</dd></div>
            {otherPerks.map((p) => (
              <div key={p.label} className="flex justify-between gap-4"><dt>{p.label}</dt><dd className="text-right">{p.value}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── Compare ── */}
      {related.length > 0 && (
        <section className="mt-10">
          <h2 className="text-[17px] font-semibold">Compare {card.name} with</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {related.map(({ other, slug }) => (
              <Link
                key={slug}
                href={`/compare/${slug}`}
                className="px-3 py-1.5 rounded-full bg-white border border-[#1c1917]/15 text-[13px] hover:border-[#1c1917]/40"
              >
                vs {fullName(other)}
              </Link>
            ))}
          </div>
        </section>
      )}

      <p className="mt-12 text-[12px] text-[#78716c]">
        Card terms change often. Check the issuer&apos;s site before you apply. MyCreditCardinal has no affiliate links and isn&apos;t paid by any issuer.
      </p>
    </PublicShell>
  );
}
