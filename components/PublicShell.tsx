import Link from "next/link";
import { CardinalMark } from "@/lib/brand";

/** Header and footer for the public, indexable pages (card and comparison pages). */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f6f3ee] text-[#1c1917] selection:bg-[#b3261e]/15">
      <header className="border-b border-[#1c1917]/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <CardinalMark size={28} />
            <span className="text-[16px] font-semibold tracking-tight">MyCreditCardinal</span>
          </Link>
          <nav className="flex items-center gap-4 sm:gap-6 text-[14px]">
            <Link href="/cards" className="text-[#57534e] hover:text-[#1c1917]">Cards</Link>
            <Link href="/sandbox" className="text-[#57534e] hover:text-[#1c1917]">Sandbox</Link>
          </nav>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-8 py-10 sm:py-14">{children}</main>
      <footer className="border-t border-[#1c1917]/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13px] text-[#78716c]">
          <span>© {new Date().getFullYear()} MyCreditCardinal. Not affiliated with any card issuer. No affiliate links.</span>
          <div className="flex gap-6">
            <Link href="/point-values" className="hover:text-[#1c1917]">Point values</Link>
            <Link href="/privacy" className="hover:text-[#1c1917]">Privacy</Link>
            <Link href="/terms" className="hover:text-[#1c1917]">Terms</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Same number at cash-out and MCC values; CSS shows the one the visitor picked. */
export function PV({ floor, mcc }: { floor: React.ReactNode; mcc: React.ReactNode }) {
  return (
    <>
      <span className="pv-floor">{floor}</span>
      <span className="pv-mcc">{mcc}</span>
    </>
  );
}
