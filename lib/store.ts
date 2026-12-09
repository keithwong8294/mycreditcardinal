"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Card, HouseholdMember, WalletCard, CardConfig } from "@/types";
import { candidateConfig, type ValuationTier, type CardGoal, type CreditUsage, type Redemption, type Ecosystem } from "./engine";
import { CARDS } from "./cards";
import { CATEGORIES } from "./categories";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function uuid(): string {
  return crypto.randomUUID();
}

function defaultConfig(): CardConfig {
  return { rotQ: [null, null, null, null], custom: [] };
}

/** Auto-populate rotQ from the card's rotation_schedule for the current year. */
function rotQFromSchedule(card: Card): CardConfig["rotQ"] {
  const year = new Date().getFullYear().toString();
  const schedule = card.rotation_schedule?.[year];
  if (!schedule) return [null, null, null, null];
  return [
    schedule["Q1"]?.[0] ?? null,
    schedule["Q2"]?.[0] ?? null,
    schedule["Q3"]?.[0] ?? null,
    schedule["Q4"]?.[0] ?? null,
  ];
}

/** "Player N" for the next person added: the lowest number not taken. */
export function nextPlayerName(people: { name: string }[]): string {
  const taken = new Set(people.map((p) => p.name.trim().toLowerCase()));
  let n = people.length + 1;
  while (taken.has(`player ${n}`)) n++;
  return `Player ${n}`;
}

/** Swaps each wallet card's saved copy for the current card data. */
export function refreshPeople(people: HouseholdMember[], customCards: Card[]): HouseholdMember[] {
  return people.map((person) => ({
    ...person,
    // The old default name; new wallets start as "Player 1".
    name: person.name === "You" ? "Player 1" : person.name,
    cards: person.cards.map((wc) => {
      const fresh = CARDS.find((c) => c.id === wc.card.id) ?? customCards.find((c) => c.id === wc.card.id);
      return fresh ? { ...wc, card: fresh } : wc;
    }),
  }));
}

function defaultSpend(): Record<string, number> {
  return Object.fromEntries(CATEGORIES.map((c) => [c.id, c.defaultAmount]));
}

/**
 * Spend key for the shared household profile used when spending is merged.
 * It lives in the same spend / monthlySpend maps as people (sync only
 * uploads real members, so it stays local).
 */
export const HOUSEHOLD_ID = "household";

/** How spending is counted when there's more than one person. */
export type SpendMode = "individual" | "household";

// ─── State shape ──────────────────────────────────────────────────────────────

export interface SyncMeta {
  /** DB id of this user's household (needed to upsert members) */
  householdId: string | null;
  /** DB id of the default spend_profile row (needed to upsert spend) */
  spendProfileId: string | null;
}

export interface AppState {
  // People / household
  people: HouseholdMember[];
  activePersonId: string;

  // Spend & routing
  // Layer 1: default monthly average per person per category.
  spend: Record<string, Record<string, number>>;
  // Layer 2: per-month overrides. Only months that differ from the default are stored.
  // Shape: memberId → categoryId → "YYYY-MM" → amount
  monthlySpend: Record<string, Record<string, Record<string, number>>>;
  overrides: Record<string, string | null>; // categoryId → walletCard.id | null

  // Which wallet card SUBs have been marked earned (by walletCard.id)
  subEarned: string[]; // stored as array for JSON-serialization; use Set in components

  // Progress toward sign-up bonuses not yet earned, by walletCard.id
  subProgress: Record<string, SubProgress>;

  // Card configs keyed by walletCard.id (rotation selections, custom picks)
  // Note: configs also live inside WalletCard.config — this is the source of truth,
  // WalletCard.config is derived when building walletCards from people.
  // We keep a separate map so configs survive card removal/re-add.
  cardConfigs: Record<string, CardConfig>; // walletCard.id → CardConfig

  // User-created custom cards (local + synced to custom_cards table)
  customCards: Card[];

  // Supabase IDs needed for upsert operations
  syncMeta: SyncMeta;

  /**
   * "household": one combined spend profile, and every card in the household
   * can be used for it (shared accounts / authorized users).
   * "individual": each person has their own spend and wallet.
   */
  spendMode: SpendMode;

  /** Simulator timeline: start month (year * 12 + month, null = this month) and months added after it. */
  simView: { start: number | null; added: number };

  // View state
  valuationTier: ValuationTier;
  activeTab: "browse" | "wallet" | "simulate" | "optimize";

  // Optimizer questionnaire answers
  optimizerAnswers: OptimizerAnswers;

  /**
   * Sandbox mode: while active, the wallet fields above hold a scratch copy
   * and `real` holds the user's real wallet, restored on exit. Nothing is
   * synced while the sandbox is on.
   */
  /** real: the real wallet while the sandbox is on. last: the sandbox setup saved when it was switched off. */
  sandbox: { active: boolean; real: WalletSnapshot | null; last?: WalletSnapshot | null };
}

/** The parts of the state that make up "your wallet". */
/** What the user entered about a sign-up bonus in progress. */
export interface SubProgress {
  /** Account open date, "YYYY-MM-DD". */
  opened?: string;
  /** Spend so far in dollars; estimated from the simulator when unset. */
  spent?: number | null;
}

export type WalletSnapshot = Pick<
  AppState,
  "people" | "activePersonId" | "spend" | "monthlySpend" | "overrides" | "subEarned" | "subProgress" | "cardConfigs" | "spendMode"
>;

function snapshot(s: AppState): WalletSnapshot {
  return {
    people: s.people,
    activePersonId: s.activePersonId,
    spend: s.spend,
    monthlySpend: s.monthlySpend,
    overrides: s.overrides,
    subEarned: s.subEarned,
    subProgress: s.subProgress,
    cardConfigs: s.cardConfigs,
    spendMode: s.spendMode,
  };
}

/** Wallet cards and monthly spend to plan with (household-aware). */
export function planningContextOf(s: WalletSnapshot): { walletCards: WalletCard[]; spend: Record<string, number> } {
  if (s.spendMode === "household" && s.people.length > 1) {
    return {
      walletCards: s.people.flatMap((p) => p.cards),
      spend: s.spend[HOUSEHOLD_ID] ?? defaultSpend(),
    };
  }
  return {
    walletCards: s.people.find((p) => p.id === s.activePersonId)?.cards ?? [],
    spend: s.spend[s.activePersonId] ?? defaultSpend(),
  };
}

export interface OptimizerAnswers {
  goal: CardGoal;
  openToBusinessCards: boolean;
  creditUsage: CreditUsage;
  redemption: Redemption;
  ecosystem: Ecosystem;
  over524: boolean;
  /** Category the user wants to earn more on, or null for no preference. */
  focusCategory: string | null;
}

export interface AppActions {
  // People
  addPerson: (name: string) => void;
  removePerson: (personId: string) => void;
  renamePerson: (personId: string, name: string) => void;
  setActivePerson: (personId: string) => void;

  // Cards
  /** Adds or removes a card for the active person; `config` sets its picks when adding. */
  toggleCard: (cardId: string, config?: CardConfig) => void;
  toggleCardForPerson: (cardId: string, personId: string) => void;
  addCustomCard: (card: Omit<Card, "id" | "status">) => void;
  removeCustomCard: (cardId: string) => void;

  // Spend — Layer 1 (default average)
  setSpend: (memberId: string, categoryId: string, amount: number) => void;
  resetSpend: (memberId: string) => void;
  /** Replaces a member's typical spend in one update (e.g. a preset). */
  replaceSpend: (memberId: string, values: Record<string, number>) => void;
  // Spend — Layer 2 (monthly overrides, "YYYY-MM" key)
  setMonthlySpend: (memberId: string, categoryId: string, yearMonth: string, amount: number) => void;
  clearMonthlySpend: (memberId: string, categoryId: string, yearMonth: string) => void;
  resetMonthForPerson: (memberId: string, yearMonth: string) => void;

  // Derived helpers for spend
  getSpendForPerson: (memberId: string) => Record<string, number>;
  getActivePersonSpend: () => Record<string, number>;
  /** Returns effective flat spend for a specific month: monthly override if set, else default. */
  getSpendForMonth: (memberId: string, yearMonth: string) => Record<string, number>;

  // Overrides
  setOverride: (categoryId: string, walletCardId: string | null) => void;

  // SUBs
  toggleSub: (walletCardId: string) => void;
  setSubProgress: (walletCardId: string, patch: Partial<SubProgress>) => void;

  // Card configs (rotation + custom-select)
  setRotation: (walletCardId: string, quarter: 1 | 2 | 3 | 4, categoryId: string | null) => void;
  setCustomCategory: (walletCardId: string, categoryId: string, selected: boolean) => void;

  // Sync metadata (set by sync module after hydration)
  setSyncMeta: (meta: Partial<SyncMeta>) => void;

  // Reorder
  reorderPeople: (newOrder: string[]) => void;

  setSpendMode: (mode: SpendMode) => void;
  setSimView: (v: { start: number | null; added: number }) => void;

  // View state
  setValuation: (tier: ValuationTier) => void;
  setActiveTab: (tab: AppState["activeTab"]) => void;
  setOptimizerAnswers: (answers: Partial<OptimizerAnswers>) => void;

  // Sandbox
  /** Turns sandbox mode on, starting from a copy of the real wallet. */
  enterSandbox: () => void;
  /** Turns sandbox mode off. `keep` makes the sandbox wallet your real one. */
  exitSandbox: (keep?: boolean) => void;
  /** Put the sandbox back to a copy of the real wallet. */
  resetSandbox: () => void;
  /** Replaces the active person's cards (turning the sandbox on first). */
  loadSandboxWallet: (entries: { cardId: string; config?: CardConfig }[]) => void;

  // Derived helpers (not persisted, just convenient)
  getActivePerson: () => HouseholdMember | undefined;
  getActiveWalletCards: () => WalletCard[];
  getWalletCardsForPerson: (personId: string) => WalletCard[];
  /**
   * The wallet and monthly spend the optimizer should plan for: the whole
   * household's cards and combined spend in household mode, otherwise the
   * active person's.
   */
  getPlanningContext: () => { walletCards: WalletCard[]; spend: Record<string, number> };
}

export type Store = AppState & AppActions;

// ─── Initial state ────────────────────────────────────────────────────────────

const initialPersonId = uuid();

const initialState: AppState = {
  people: [
    {
      id: initialPersonId,
      name: "Player 1",
      sortOrder: 0,
      cards: [],
    },
  ],
  activePersonId: initialPersonId,
  spend: { [initialPersonId]: defaultSpend() },
  monthlySpend: { [initialPersonId]: {} },
  overrides: {},
  subEarned: [],
  subProgress: {},
  cardConfigs: {},
  customCards: [],
  syncMeta: { householdId: null, spendProfileId: null },
  spendMode: "individual",
  simView: { start: null, added: 0 },
  valuationTier: "composite",
  activeTab: "browse",
  optimizerAnswers: {
    goal: "everyday",
    openToBusinessCards: false,
    creditUsage: "none",
    redemption: "flexible",
    ecosystem: "open",
    over524: false,
    focusCategory: null,
  },
  sandbox: { active: false, real: null },
};

// ─── Store ────────────────────────────────────────────────────────────────────

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...initialState,

      // ── People ──────────────────────────────────────────────────────────────

      addPerson(name) {
        const id = uuid();
        set((s) => ({
          people: [
            ...s.people,
            { id, name: name.trim() || nextPlayerName(s.people), sortOrder: s.people.length, cards: [] },
          ],
          activePersonId: id,
          spend: { ...s.spend, [id]: defaultSpend() },
          monthlySpend: { ...s.monthlySpend, [id]: {} },
        }));
      },

      removePerson(personId) {
        set((s) => {
          const remaining = s.people.filter((p) => p.id !== personId);
          if (remaining.length === 0) return {}; // must have at least one
          const nextActive =
            s.activePersonId === personId ? remaining[0].id : s.activePersonId;
          return { people: remaining, activePersonId: nextActive };
        });
      },

      renamePerson(personId, name) {
        set((s) => ({
          people: s.people.map((p) =>
            p.id === personId ? { ...p, name: name.trim() } : p
          ),
        }));
      },

      setActivePerson(personId) {
        set({ activePersonId: personId });
      },

      // ── Cards ────────────────────────────────────────────────────────────────

      toggleCard(cardId, initialConfig) {
        const s0 = get();
        const card =
          CARDS.find((c) => c.id === cardId) ??
          s0.customCards.find((c) => c.id === cardId);
        if (!card) return;

        set((s) => {
          const person = s.people.find((p) => p.id === s.activePersonId);
          if (!person) return {};

          const exists = person.cards.find((wc) => wc.card.id === cardId);

          let updatedCards: WalletCard[];
          const updatedConfigs = { ...s.cardConfigs };

          if (exists) {
            // Remove card
            updatedCards = person.cards.filter((wc) => wc.card.id !== cardId);
          } else {
            // Add card — auto-populate rotQ for rotating cards from rotation_schedule
            const walletCardId = uuid();
            const config: CardConfig =
              initialConfig ??
              (card.rotating ? { rotQ: rotQFromSchedule(card), custom: [] } : defaultConfig());
            updatedConfigs[walletCardId] = config;
            updatedCards = [
              ...person.cards,
              { id: walletCardId, card, config },
            ];
          }

          return {
            people: s.people.map((p) =>
              p.id === s.activePersonId ? { ...p, cards: updatedCards } : p
            ),
            cardConfigs: updatedConfigs,
          };
        });
      },

      toggleCardForPerson(cardId, personId) {
        const s0 = get();
        const card =
          CARDS.find((c) => c.id === cardId) ??
          s0.customCards.find((c) => c.id === cardId);
        if (!card) return;

        set((s) => {
          const person = s.people.find((p) => p.id === personId);
          if (!person) return {};

          const exists = person.cards.find((wc) => wc.card.id === cardId);
          let updatedCards: WalletCard[];
          const updatedConfigs = { ...s.cardConfigs };

          if (exists) {
            updatedCards = person.cards.filter((wc) => wc.card.id !== cardId);
          } else {
            const walletCardId = uuid();
            const config: CardConfig = card.rotating
              ? { rotQ: rotQFromSchedule(card), custom: [] }
              : defaultConfig();
            updatedConfigs[walletCardId] = config;
            updatedCards = [...person.cards, { id: walletCardId, card, config }];
          }

          return {
            people: s.people.map((p) =>
              p.id === personId ? { ...p, cards: updatedCards } : p
            ),
            cardConfigs: updatedConfigs,
          };
        });
      },

      addCustomCard(partial) {
        const id = uuid();
        const card: Card = { ...partial, id, status: "active" };
        set((s) => ({ customCards: [...s.customCards, card] }));
      },

      removeCustomCard(cardId) {
        set((s) => ({
          customCards: s.customCards.filter((c) => c.id !== cardId),
          // Also remove from any wallet
          people: s.people.map((p) => ({
            ...p,
            cards: p.cards.filter((wc) => wc.card.id !== cardId),
          })),
        }));
      },

      // ── Spend ────────────────────────────────────────────────────────────────

      setSpend(memberId, categoryId, amount) {
        set((s) => ({
          spend: {
            ...s.spend,
            [memberId]: { ...(s.spend[memberId] ?? defaultSpend()), [categoryId]: amount },
          },
        }));
      },

      resetSpend(memberId) {
        set((s) => ({ spend: { ...s.spend, [memberId]: defaultSpend() } }));
      },

      replaceSpend(memberId, values) {
        set((s) => ({ spend: { ...s.spend, [memberId]: { ...defaultSpend(), ...values } } }));
      },

      setMonthlySpend(memberId, categoryId, yearMonth, amount) {
        set((s) => {
          const memberMonthly = s.monthlySpend[memberId] ?? {};
          const catMonthly = memberMonthly[categoryId] ?? {};
          return {
            monthlySpend: {
              ...s.monthlySpend,
              [memberId]: {
                ...memberMonthly,
                [categoryId]: { ...catMonthly, [yearMonth]: amount },
              },
            },
          };
        });
      },

      clearMonthlySpend(memberId, categoryId, yearMonth) {
        set((s) => {
          const memberMonthly = s.monthlySpend[memberId] ?? {};
          const catMonthly = { ...(memberMonthly[categoryId] ?? {}) };
          delete catMonthly[yearMonth];
          return {
            monthlySpend: {
              ...s.monthlySpend,
              [memberId]: { ...memberMonthly, [categoryId]: catMonthly },
            },
          };
        });
      },

      resetMonthForPerson(memberId, yearMonth) {
        set((s) => {
          const memberMonthly = { ...(s.monthlySpend[memberId] ?? {}) };
          for (const catId of Object.keys(memberMonthly)) {
            const catMonthly = { ...memberMonthly[catId] };
            delete catMonthly[yearMonth];
            memberMonthly[catId] = catMonthly;
          }
          return { monthlySpend: { ...s.monthlySpend, [memberId]: memberMonthly } };
        });
      },

      getSpendForPerson(memberId) {
        return get().spend[memberId] ?? defaultSpend();
      },

      getActivePersonSpend() {
        const s = get();
        return s.spend[s.activePersonId] ?? defaultSpend();
      },

      getSpendForMonth(memberId, yearMonth) {
        const s = get();
        const defaults = s.spend[memberId] ?? defaultSpend();
        const memberMonthly = s.monthlySpend[memberId] ?? {};
        const result: Record<string, number> = {};
        for (const cat of CATEGORIES) {
          const override = memberMonthly[cat.id]?.[yearMonth];
          result[cat.id] = override !== undefined ? override : (defaults[cat.id] ?? cat.defaultAmount);
        }
        return result;
      },

      // ── Overrides ────────────────────────────────────────────────────────────

      setOverride(categoryId, walletCardId) {
        set((s) => ({
          overrides: { ...s.overrides, [categoryId]: walletCardId },
        }));
      },

      // ── SUBs ─────────────────────────────────────────────────────────────────

      toggleSub(walletCardId) {
        set((s) => {
          const earned = s.subEarned.includes(walletCardId)
            ? s.subEarned.filter((id) => id !== walletCardId)
            : [...s.subEarned, walletCardId];
          return { subEarned: earned };
        });
      },

      setSubProgress(walletCardId, patch) {
        set((s) => ({
          subProgress: { ...s.subProgress, [walletCardId]: { ...s.subProgress[walletCardId], ...patch } },
        }));
      },

      // ── Card configs ─────────────────────────────────────────────────────────

      setRotation(walletCardId, quarter, categoryId) {
        set((s) => {
          // Update config map
          const prev = s.cardConfigs[walletCardId] ?? defaultConfig();
          const rotQ = [...prev.rotQ] as CardConfig["rotQ"];
          rotQ[quarter - 1] = categoryId;
          const updated = { ...prev, rotQ };

          // Sync into the WalletCard object inside people
          return {
            cardConfigs: { ...s.cardConfigs, [walletCardId]: updated },
            people: s.people.map((p) => ({
              ...p,
              cards: p.cards.map((wc) =>
                wc.id === walletCardId ? { ...wc, config: updated } : wc
              ),
            })),
          };
        });
      },

      setCustomCategory(walletCardId, categoryId, selected) {
        set((s) => {
          const prev = s.cardConfigs[walletCardId] ?? defaultConfig();
          const wc = get()
            .getActiveWalletCards()
            .find((w) => w.id === walletCardId);
          const maxCustom = wc?.card.custom_max ?? 1;

          let custom: string[];
          if (selected) {
            // Don't exceed max
            if (prev.custom.includes(categoryId)) {
              custom = prev.custom;
            } else if (prev.custom.length >= maxCustom) {
              // Replace the last selected if at max
              custom = [...prev.custom.slice(0, maxCustom - 1), categoryId];
            } else {
              custom = [...prev.custom, categoryId];
            }
          } else {
            custom = prev.custom.filter((c) => c !== categoryId);
          }

          const updated = { ...prev, custom };

          return {
            cardConfigs: { ...s.cardConfigs, [walletCardId]: updated },
            people: s.people.map((p) => ({
              ...p,
              cards: p.cards.map((wc) =>
                wc.id === walletCardId ? { ...wc, config: updated } : wc
              ),
            })),
          };
        });
      },

      // ── Sync metadata ────────────────────────────────────────────────────────

      setSyncMeta(meta) {
        set((s) => ({ syncMeta: { ...s.syncMeta, ...meta } }));
      },

      // ── Reorder ──────────────────────────────────────────────────────────────

      reorderPeople(newOrder) {
        set((s) => {
          const byId = new Map(s.people.map((p) => [p.id, p]));
          const reordered = newOrder
            .map((id) => byId.get(id))
            .filter((p): p is HouseholdMember => p !== undefined)
            .map((p, i) => ({ ...p, sortOrder: i }));
          return { people: reordered };
        });
      },

      // ── View state ───────────────────────────────────────────────────────────

      setSimView(v) {
        set({ simView: v });
      },

      setSpendMode(mode) {
        set((s) => {
          if (mode === "individual" || s.spend[HOUSEHOLD_ID]) return { spendMode: mode };
          // First switch to household: start from everyone's spend added up.
          const combined: Record<string, number> = {};
          for (const cat of CATEGORIES) {
            combined[cat.id] = s.people.reduce(
              (sum, p) => sum + (s.spend[p.id]?.[cat.id] ?? cat.defaultAmount),
              0
            );
          }
          return {
            spendMode: mode,
            spend: { ...s.spend, [HOUSEHOLD_ID]: combined },
            monthlySpend: { ...s.monthlySpend, [HOUSEHOLD_ID]: {} },
          };
        });
      },

      setValuation(tier) {
        set({ valuationTier: tier });
      },

      setActiveTab(tab) {
        set({ activeTab: tab });
      },

      setOptimizerAnswers(answers) {
        set((s) => ({ optimizerAnswers: { ...s.optimizerAnswers, ...answers } }));
      },

      // ── Sandbox ──────────────────────────────────────────────────────────────

      enterSandbox() {
        // Switching back on picks up the sandbox where it was left.
        set((s) => {
          if (s.sandbox.active) return {};
          const last = s.sandbox.last;
          return {
            ...(last ? { ...last, subProgress: last.subProgress ?? {} } : {}),
            sandbox: { active: true, real: snapshot(s), last: null },
          };
        });
      },

      exitSandbox(keep = false) {
        set((s) => {
          if (!s.sandbox.active) return {};
          // Snapshots saved before subProgress existed lack it.
          const restore = !keep && s.sandbox.real ? { ...s.sandbox.real, subProgress: s.sandbox.real.subProgress ?? {} } : {};
          // Keep the sandbox setup for next time, unless it just became the real wallet.
          return { ...restore, sandbox: { active: false, real: null, last: keep ? null : snapshot(s) } };
        });
      },

      resetSandbox() {
        set((s) => (s.sandbox.active && s.sandbox.real ? { ...s.sandbox.real, subProgress: s.sandbox.real.subProgress ?? {} } : {}));
      },

      loadSandboxWallet(entries) {
        get().enterSandbox();
        set((s) => {
          const spend = s.spend[s.activePersonId] ?? defaultSpend();
          const updatedConfigs = { ...s.cardConfigs };
          const cards: WalletCard[] = [];
          for (const { cardId, config } of entries) {
            const card = CARDS.find((c) => c.id === cardId) ?? s.customCards.find((c) => c.id === cardId);
            if (!card || cards.some((w) => w.card.id === cardId)) continue;
            const id = uuid();
            const cfg = config ?? candidateConfig(card, spend);
            updatedConfigs[id] = cfg;
            cards.push({ id, card, config: cfg });
          }
          return {
            people: s.people.map((p) => (p.id === s.activePersonId ? { ...p, cards } : p)),
            cardConfigs: updatedConfigs,
          };
        });
      },

      // ── Derived helpers ──────────────────────────────────────────────────────

      getActivePerson() {
        const s = get();
        return s.people.find((p) => p.id === s.activePersonId);
      },

      getActiveWalletCards() {
        return get().getActivePerson()?.cards ?? [];
      },

      getWalletCardsForPerson(personId) {
        return get().people.find((p) => p.id === personId)?.cards ?? [];
      },

      getPlanningContext() {
        return planningContextOf(get());
      },
    }),
    {
      name: "mcc-store",
      storage: createJSONStorage(() => localStorage),
      // Only persist state fields, not actions
      partialize: (s) => ({
        people: s.people,
        activePersonId: s.activePersonId,
        spend: s.spend,
        monthlySpend: s.monthlySpend,
        overrides: s.overrides,
        subEarned: s.subEarned,
        subProgress: s.subProgress,
        cardConfigs: s.cardConfigs,
        customCards: s.customCards,
        syncMeta: s.syncMeta,
        valuationTier: s.valuationTier,
        spendMode: s.spendMode,
        simView: s.simView,
        activeTab: s.activeTab,
        optimizerAnswers: s.optimizerAnswers,
        sandbox: s.sandbox,
      }),
      // Deep-merge questionnaire answers so newly added questions get defaults
      // and refresh wallet cards from the current card data, since saved
      // wallets hold a copy of each card that goes stale when rates change.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        const custom = p.customCards ?? current.customCards;
        return {
          ...current,
          ...p,
          ...(p.people ? { people: refreshPeople(p.people, custom) } : {}),
          ...(p.sandbox?.real?.people
            ? { sandbox: { ...p.sandbox, real: { ...p.sandbox.real, people: refreshPeople(p.sandbox.real.people, custom) } } }
            : {}),
          ...(p.sandbox?.last?.people
            ? { sandbox: { ...p.sandbox, last: { ...p.sandbox.last, people: refreshPeople(p.sandbox.last.people, custom) } } }
            : {}),
          optimizerAnswers: { ...current.optimizerAnswers, ...p.optimizerAnswers },
        };
      },
      version: 3,
      migrate(persistedState, version) {
        const state = persistedState as Partial<AppState>;
        if (version < 2 && state.spend) {
          // v1 had flat spend; migrate to nested per-person
          const flat = state.spend as unknown as Record<string, number>;
          const firstVal = Object.values(flat)[0];
          if (typeof firstVal === "number") {
            const activeId = state.activePersonId ?? initialPersonId;
            state.spend = { [activeId]: flat } as Record<string, Record<string, number>>;
          }
        }
        if (version < 3) {
          // v2 had no monthlySpend; initialize empty for all people
          const people = state.people ?? [];
          const monthlySpend: Record<string, Record<string, Record<string, number>>> = {};
          for (const p of people) monthlySpend[p.id] = {};
          state.monthlySpend = monthlySpend;
        }
        return state as AppState;
      },
    }
  )
);
