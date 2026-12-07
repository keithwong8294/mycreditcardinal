import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Card } from "@/types";
import { CATEGORIES } from "@/lib/categories";
import { CURRENCY_MAP } from "@/lib/currencies";
import { categoryRate, rateLabel } from "@/lib/cardDisplay";
import {
  COMPARISONS,
  MODES,
  SAMPLE_MONTHLY,
  cardSlug,
  compareSlug,
  dollars,
  fullName,
  parseCompareSlug,
  sampleScore,
  type PointMode,
} from "@/lib/cardPages";
import { CardArt } from "@/components/CardArt";
import { PointValueToggle } from "@/components/PointValueToggle";
import { PublicShell, PV } from "@/components/PublicShell";

// Listed matchups are built ahead; any other pair of cards renders on first visit.
export function generateStaticParams() {
  return COMPARISONS.map((c) => ({ slug: c.slug }));
}

/** The listed order of this pair, so a-vs-b and b-vs-a share one canonical page. */
function canonicalSlug(a: Card, b: Card) {
  const listed = COMPARISONS.find((c) => (c.a.id === a.id && c.b.id === b.id) || (c.a.id === b.id && c.b.id === a.id));
  return listed?.slug ?? compareSlug(a, b);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const pair = parseCompareSlug((await params).slug);
  if (!pair) return {};
  const [a, b] = pair;
  const sa = sampleScore([a.id]).floor;
  const sb = sampleScore([b.id]).floor;
  const [win, lose, gap] = sa.net >= sb.net ? [a, b, sa.net - sb.net] : [b, a, sb.net - sa.net];
  return {
    title: `${fullName(a)} vs ${fullName(b)}: which earns more? — MyCreditCardinal`,
    description: `At ${dollars(SAMPLE_MONTHLY)}/month of typical spending, ${fullName(win)} comes out ${dollars(gap)} a year ahead of ${fullName(
      lose
    )} after fees. Earn rates, credits and sign-up bonuses side by side.`,
    alternates: { canonical: `/compare/${canonicalSlug(a, b)}` },
  };
}

const cents = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}¢`;
const cpp = (card: Card, m: PointMode) => {
  const c = CURRENCY_MAP[card.currency];
  return ((m === "floor" ? c?.floor : c?.composite) ?? 100) / 100;
};
const creditTotal = (card: Card) => card.perks_json.reduce((s, p) => s + (p.annual_credit ?? 0), 0);

function Verdict({ a, b, m, sa, sb }: { a: Card; b: Card; m: PointMode; sa: number; sb: number }) {
  if (Math.abs(sa - sb) < 1) return <span className={m === "floor" ? "pv-floor" : "pv-mcc"}>They come out even.</span>;
  const [win, gap] = sa > sb ? [a, sa - sb] : [b, sb - sa];
  return (
    <span className={m === "floor" ? "pv-floor" : "pv-mcc"}>
      <strong>{fullName(win)}</strong> comes out <strong>{dollars(gap)} a year ahead</strong> after fees.
    </span>
  );
}

export default async function ComparePage({ params }: { params: Promise<{ slug: string }> }) {
  const pair = parseCompareSlug((await params).slug);
  if (!pair) notFound();
  const [a, b] = pair;
  const sa = sampleScore([a.id]);
  const sb = sampleScore([b.id]);
  const both = sampleScore([a.id, b.id]);

  const rows: { label: string; a: React.ReactNode; b: React.ReactNode }[] = [
    { label: "Annual fee", a: a.fee ? `$${a.fee}` : "None", b: b.fee ? `$${b.fee}` : "None" },
    {
      label: "Sign-up bonus",
      a: <PV floor={sa.floor.subs ? dollars(sa.floor.subs) : "None"} mcc={sa.mcc.subs ? dollars(sa.mcc.subs) : "None"} />,
      b: <PV floor={sb.floor.subs ? dollars(sb.floor.subs) : "None"} mcc={sb.mcc.subs ? dollars(sb.mcc.subs) : "None"} />,
    },
    { label: "Statement credits", a: creditTotal(a) ? `$${creditTotal(a)}/yr` : "None", b: creditTotal(b) ? `$${creditTotal(b)}/yr` : "None" },
    { label: "Foreign transaction fee", a: a.ftf ? `${a.ftf}%` : "None", b: b.ftf ? `${b.ftf}%` : "None" },
    { label: "Points", a: CURRENCY_MAP[a.currency]?.name ?? a.currency, b: CURRENCY_MAP[b.currency]?.name ?? b.currency },
  ];

  const rateCell = (card: Card, other: Card, catId: string) => {
    const r = categoryRate(card, catId);
    const ro = categoryRate(other, catId);
    return (
      <>
        {MODES.map((m) => {
          const v = r * cpp(card, m);
          const vo = ro * cpp(other, m);
          return (
            <span key={m} className={`${m === "floor" ? "pv-floor" : "pv-mcc"} ${v > vo + 0.001 ? "font-semibold text-[#b3261e]" : ""}`}>
              {r ? (
                <>
                  {rateLabel(card, r)} <span className="text-[12px] text-[#78716c] font-normal">({cents(v)})</span>
                </>
              ) : (
                <span className="text-[#78716c]">—</span>
              )}
            </span>
          );
        })}
      </>
    );
  };

  return (
    <PublicShell>
      <h1 className="font-serif text-[34px] sm:text-[46px] leading-[1.05]">
        {fullName(a)} <span className="text-[#78716c]">vs</span> {fullName(b)}
      </h1>
      <p className="mt-3 text-[15px] text-[#57534e] max-w-2xl">
        Each card on its own at typical spending of {dollars(SAMPLE_MONTHLY)} a month, with every statement credit used.{" "}
        <Link href="/point-values" className="underline underline-offset-2">How we value points</Link>
      </p>
      <PointValueToggle className="mt-4 flex w-fit" />

      {/* ── Head to head ── */}
      <section className="mt-6 grid grid-cols-2 gap-3 sm:gap-5">
        {([
          [a, sa],
          [b, sb],
        ] as const).map(([card, s]) => (
          <div key={card.id} className="bg-white border border-[#1c1917]/10 rounded-xl p-4 sm:p-5">
            <CardArt card={card} className="w-20 h-[50px] rounded-[5px] shadow-[0_1px_3px_rgba(0,0,0,0.15)]" />
            <Link href={`/cards/${cardSlug(card)}`} className="mt-3 block text-[15px] font-semibold hover:underline underline-offset-4">
              {fullName(card)}
            </Link>
            <div className="mt-3 grid sm:grid-cols-2 gap-2 font-mono">
              <div>
                <div className="text-[12px] text-[#78716c] font-sans">Year 1</div>
                <div className="text-[20px] sm:text-[24px]"><PV floor={dollars(s.floor.firstYear)} mcc={dollars(s.mcc.firstYear)} /></div>
              </div>
              <div>
                <div className="text-[12px] text-[#78716c] font-sans">Each year after</div>
                <div className="text-[20px] sm:text-[24px] text-[#b3261e]"><PV floor={dollars(s.floor.net)} mcc={dollars(s.mcc.net)} /></div>
              </div>
            </div>
          </div>
        ))}
      </section>
      <p className="mt-4 text-[15px]">
        {MODES.map((m) => (
          <Verdict key={m} a={a} b={b} m={m} sa={sa[m].net} sb={sb[m].net} />
        ))}{" "}
        <span className="text-[#57534e]">
          Carrying both:{" "}
          <PV
            floor={`${dollars(both.floor.net)} a year (${dollars(both.floor.firstYear)} in year 1).`}
            mcc={`${dollars(both.mcc.net)} a year (${dollars(both.mcc.firstYear)} in year 1).`}
          />
        </span>
      </p>
      <Link
        href={`/sandbox?w=${a.id}.${b.id}`}
        className="mt-3 inline-block text-[14px] font-medium text-[#b3261e] hover:underline underline-offset-4"
      >
        Try both with your own spending →
      </Link>

      {/* ── Side by side ── */}
      <section className="mt-10">
        <h2 className="text-[17px] font-semibold">Side by side</h2>
        <div className="mt-3 bg-white border border-[#1c1917]/10 rounded-xl overflow-hidden">
          <table className="w-full text-[14px]">
            <thead>
              <tr className="text-left text-[12px] text-[#78716c] border-b border-[#1c1917]/10">
                <th className="px-3 sm:px-4 py-2 font-medium w-[34%]"></th>
                <th className="px-3 sm:px-4 py-2 font-medium">{a.name}</th>
                <th className="px-3 sm:px-4 py-2 font-medium">{b.name}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1c1917]/10">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="px-3 sm:px-4 py-2.5 text-[#57534e]">{r.label}</td>
                  <td className="px-3 sm:px-4 py-2.5">{r.a}</td>
                  <td className="px-3 sm:px-4 py-2.5">{r.b}</td>
                </tr>
              ))}
              {CATEGORIES.map((cat) => (
                <tr key={cat.id}>
                  <td className="px-3 sm:px-4 py-2.5 text-[#57534e]">{cat.label}</td>
                  <td className="px-3 sm:px-4 py-2.5 tabular-nums">{rateCell(a, b, cat.id)}</td>
                  <td className="px-3 sm:px-4 py-2.5 tabular-nums">{rateCell(b, a, cat.id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[12px] text-[#78716c]">
          In brackets: what a dollar earns in cents at <PV floor="cash-out" mcc="MCC" />{" "}value. Red marks the better card in each row.
          Rotating and pick-your-category bonuses are on each card&apos;s page.
        </p>
      </section>

      <p className="mt-12 text-[12px] text-[#78716c]">
        Card terms change often. Check the issuer&apos;s site before you apply. MyCreditCardinal has no affiliate links and isn&apos;t paid by any issuer.
      </p>
    </PublicShell>
  );
}
