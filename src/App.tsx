import { useState, useEffect, useRef, useCallback, type CSSProperties, type ReactNode } from "react";
import { useGrokTheme } from "./theme";
import { ActionSlot, MobileProviders } from "./mobile";

/* ======================= 牌與點數 ======================= */
type Card = { r: number; s: number }; // r: 1=A, 2..10, 11=J, 12=Q, 13=K
type Act = "H" | "S" | "D" | "P" | "R";
type InsAct = "IY" | "IN";

const SUITS = ["♠", "♥", "♦", "♣"];
function rankLabel(r: number): string {
  return r === 1 ? "A" : r === 11 ? "J" : r === 12 ? "Q" : r === 13 ? "K" : String(r);
}
function val(r: number): number {
  return r === 1 ? 11 : r >= 10 ? 10 : r;
}
function handTotal(cards: Card[]): { total: number; soft: boolean } {
  let t = 0;
  let aces = 0;
  for (const c of cards) {
    t += val(c.r);
    if (c.r === 1) aces++;
  }
  while (t > 21 && aces > 0) {
    t -= 10;
    aces--;
  }
  return { total: t, soft: aces > 0 };
}
function isBJ(cards: Card[], fromSplit: boolean): boolean {
  return !fromSplit && cards.length === 2 && handTotal(cards).total === 21;
}
function isPairCards(cards: Card[]): boolean {
  return cards.length === 2 && val(cards[0].r) === val(cards[1].r);
}
function freshShoe(): Card[] {
  const d: Card[] = [];
  for (let k = 0; k < 6; k++) for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = d[i];
    d[i] = d[j];
    d[j] = t;
  }
  return d;
}
function dIdx(r: number): number {
  const v = val(r);
  return v === 11 ? 9 : v - 2;
}
const DEALER_LABELS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "A"];

/* ======================= 澳門基本策略表（Wizard of Macau） ======================= */
// 欄位：莊家 2 3 4 5 6 7 8 9 10 A
const HARD: { [k: number]: string } = {
  5: "HHHHHHHHHH",
  6: "HHHHHHHHHH",
  7: "HHHHHHHHHH",
  8: "HHHHHHHHHH",
  9: "HDDDDHHHHH",
  10: "DDDDDDDDHH",
  11: "DDDDDDDDDH",
  12: "HHSSSHHHHH",
  13: "SSSSSHHHHH",
  14: "SSSSSHHHRH",
  15: "SSSSSHHHRH",
  16: "SSSSSHHRRH",
  17: "SSSSSSSSSS",
};
const SOFT: { [k: number]: string } = {
  13: "HHHDDHHHHH",
  14: "HHHDDHHHHH",
  15: "HHDDDHHHHH",
  16: "HHDDDHHHHH",
  17: "HDDDDHHHHH",
  18: "SXXXXSSHHH", // X = D/S 可加倍就加倍，否則停牌
  19: "SSSSSSSSSS",
  20: "SSSSSSSSSS",
  21: "SSSSSSSSSS",
};
const PAIRS: { [k: number]: string } = {
  2: "PPPPPPHHHH",
  3: "PPPPPPHHHH",
  4: "HHHPPHHHHH",
  5: "DDDDDDDDHH",
  6: "PPPPPHHHHH",
  7: "PPPPPPHHRH",
  8: "PPPPPPPPRP",
  9: "PPPPPSPPSS",
  10: "SSSSSSSSSS",
  11: "PPPPPPPPPP",
};
function pairKey(cards: Card[]): number {
  return cards[0].r === 1 ? 11 : val(cards[0].r);
}
type TableKind = "hard" | "soft" | "pair";
function chartCode(cards: Card[], dealer: number, canSplit: boolean): { code: string; table: TableKind; row: number } {
  const di = dIdx(dealer);
  if (canSplit && isPairCards(cards)) {
    const k = pairKey(cards);
    return { code: PAIRS[k][di], table: "pair", row: k };
  }
  const h = handTotal(cards);
  if (h.soft && h.total >= 13 && h.total <= 21) return { code: SOFT[h.total][di], table: "soft", row: h.total };
  const t = h.total <= 8 ? 8 : Math.min(17, h.total);
  return { code: HARD[t][di], table: "hard", row: t };
}

type Legal = { dbl: boolean; split: boolean; surr: boolean };
type Advice = { action: Act; code: string; table: TableKind; row: number; why: string };

function actName(a: Act | InsAct): string {
  return a === "H" ? "要牌" : a === "S" ? "停牌" : a === "D" ? "加倍" : a === "P" ? "分牌" : a === "R" ? "投降" : a === "IY" ? "買保險" : "不買保險";
}
function handDesc(cards: Card[]): string {
  const h = handTotal(cards);
  if (isPairCards(cards)) {
    const k = pairKey(cards);
    return k === 11 ? "一對 A" : k === 10 ? "一對 10" : "一對 " + k;
  }
  return (h.soft ? "軟 " : "硬 ") + h.total;
}
function dName(dealer: number): string {
  return val(dealer) === 11 ? "A" : String(val(dealer));
}

function explain(cards: Card[], dealer: number, code: string, action: Act, legal: Legal, fromSplit: boolean): string {
  const dv = val(dealer);
  const h = handTotal(cards);
  const pair = isPairCards(cards);
  const pk = pair ? pairKey(cards) : 0;
  const dn = dName(dealer);
  const weak = dv >= 2 && dv <= 6;
  if (action === "R") {
    if (pair && pk === 8) return "8,8 對莊家 10：分牌後兩手都從 8 開始，碰到莊家 10 常常輸。澳門規定可以提早投降，投降拿回一半，比分牌或硬拚少輸。";
    if (pair && pk === 7) return "7,7 對莊家 10：分成兩手 7，或當硬 14 去打，碰到莊家 10 都常常輸，投降拿回一半比較好。";
    if (h.total === 16) return "硬 16 對莊家 " + dn + "：16 要牌很容易爆，停牌又多半輸給莊家的 17–20，是最難受的牌。投降直接拿回一半賭注，長期比要牌或停牌少輸。澳門玩家投降用得很多，這是正常的。";
    return "硬 15 對莊家 10：15 要牌容易爆，停牌又很難贏過莊家的 10，投降拿回一半，長期比要牌或停牌少輸。";
  }
  if (action === "P") {
    if (pk === 11) return "A,A 永遠要分：不分的話軟 12 很弱；分成兩手後每手都從 11 點起跳，很容易變成 20、21。";
    if (pk === 8) return "8,8 永遠要分（只有對莊家 10 改成投降）：硬 16 是最差的牌，分成兩手後每手從 8 開始，比 16 好得多。";
    if (pk === 9) return "9,9 對莊家 " + dn + "：分成兩個 9，有機會變成 19，比停在 18 更好；莊家 " + dn + " 也不算最強。";
    if (pk === 4) return "4,4 只在莊家 5、6 才分：澳門分牌後可以加倍，莊家 5、6 最容易爆牌，值得多分一手去壓。其他時候 4,4 當硬 8 要牌。";
    if (weak) return "對子 " + pk + "," + pk + " 對莊家 " + dn + "：莊家 2–6 是容易爆牌的「爆牌牌」，分牌多下一手去佔便宜。";
    return "對子 " + pk + "," + pk + " 對莊家 7：莊家 7 常常停在 17，分成兩手仍比一個小點數好。";
  }
  if (action === "D") {
    if (code === "X") return "軟 18 對莊家 " + dn + "：軟牌加倍不會爆，莊家 " + dn + " 偏弱，加倍多贏；如果不能加倍就停牌。";
    if (h.soft) return handDesc(cards) + " 對莊家 " + dn + "：軟牌有 A 可當 1，加倍不會爆；莊家 " + dn + " 容易爆牌，加倍把賭注放大去賺。不能加倍時就繼續要牌。";
    if (pair && pk === 5) return "5,5 永遠不分：兩個 5 合成硬 10 是好牌，當硬 10 加倍；分成兩手 5 反而很差。";
    if (h.total === 11 && dv === 10) return "11 點對莊家 10：下一張很容易補成 21 或 20，標準澳門規則下加倍是安全的（莊家補成黑傑克時加倍多押的錢會退回），所以加倍。如果這桌規定加倍的錢也會輸，就改成要牌；坐下前可以先問荷官。";
    if (h.total === 11) return "11 點對莊家 " + dn + "：下一張很容易補成 21 或 20，加倍把賭注放大。";
    if (h.total === 10) return "10 點對莊家 " + dn + "：很容易補成 20，而莊家 " + dn + " 不是 10 或 A，加倍划算。";
    return "硬 9 對莊家 " + dn + "：莊家 3–6 容易爆牌，9 補牌常變成 17–19，加倍多贏。";
  }
  if (action === "S") {
    if (pair && pk === 10) return "10,10 永遠不分：20 點已經非常好，拆成兩個 10 只會變差，停牌。";
    if (pair && pk === 9) return dv === 7 ? "9,9 對莊家 7：18 點已經贏過莊家常見的 17，不用冒險分牌，停牌。" : "9,9 對莊家 " + dn + "：18 點夠好，莊家 " + dn + " 又很強，分牌多押錢風險大，停牌。";
    if (code === "X") return "軟 18：這時不能加倍，就停牌。";
    if (h.soft && h.total === 18) return "軟 18 對莊家 " + dn + "：18 點不差，停牌即可。";
    if (h.soft) return "軟 " + h.total + " 已經很大，停牌。";
    if (h.total >= 17) return "硬 " + h.total + " 已經夠大，再要牌爆牌風險高，一律停牌。";
    if (h.total === 12) return "硬 12 對莊家 " + dn + "：莊家 " + dn + " 容易爆牌；你 12 點要牌，補到 10 點牌就爆，所以停牌，讓莊家自己去冒險。";
    if (weak) return "硬 " + h.total + " 對莊家 " + dn + "：莊家 2–6 是「爆牌牌」，你不要冒險補牌，停牌讓莊家自己爆。";
    return "停牌。";
  }
  // 要牌
  if (code === "R") {
    if (fromSplit) return "這格原本是投降，但分牌後不能投降，所以改成要牌。";
    if (cards.length > 2) return "這格原本是投降，但只有最初兩張牌能投降，所以改成要牌。";
    return "不能投降時改成要牌。";
  }
  if (code === "D" || code === "X") return "這手牌本來可以加倍，但現在不能加倍（已經超過兩張牌，或籌碼不夠），所以" + (code === "X" ? "停牌。" : "改成要牌。");
  if (pair && (pk === 2 || pk === 3)) return "對子 " + pk + "," + pk + " 對莊家 " + dn + "：莊家 " + dn + " 偏強，分牌等於多押錢去打兩手小牌，不划算，當硬 " + pk * 2 + " 要牌。";
  if (pair && pk === 4) return "4,4 對莊家 " + dn + "：只有莊家 5、6 才分，其他時候當硬 8 要牌。";
  if (pair && pk === 6) return "6,6 對莊家 " + dn + "：莊家 7 以上偏強，分牌不划算，當硬 12 要牌。";
  if (pair && pk === 7) return "7,7 對莊家 " + dn + "：不分牌，當硬 14 要牌去改善點數。";
  if (pair && pk === 8 && !legal.split) return "8,8 已經不能再分，當硬 16 處理：對莊家 " + dn + " 要牌。";
  if (h.soft) {
    if (h.total <= 17) return "軟 " + h.total + " 對莊家 " + dn + "：A 可以當 1，要牌不會爆，放心補牌改善點數。";
    return "軟 18 對莊家 " + dn + "：莊家 " + dn + " 很強，18 點常常不夠；軟牌要牌不會爆，所以要牌。";
  }
  if (h.total <= 8) return "硬 " + h.total + " 很小，要牌不會爆，一定要牌。";
  if (h.total === 9) return "硬 9 對莊家 " + dn + "：只有莊家 3–6 才加倍，這裡加倍不夠划算，要牌。";
  if (h.total === 10) return "硬 10 對莊家 " + dn + "：莊家 " + dn + " 太強，加倍等於在劣勢時多押錢，要牌就好。";
  if (h.total === 11) return "11 點對莊家 A：可以要牌，但不要加倍。";
  if (h.total === 12) return "硬 12 對莊家 " + dn + "：莊家 " + dn + " 不像 4–6 那麼容易爆，12 點太小，停牌多半會輸，所以要牌。";
  if (h.total >= 13 && h.total <= 16) return "硬 " + h.total + " 對莊家 " + dn + "：莊家 7 以上偏強，可以當成莊家手上有 17 點，你不到 17 就得拚，所以要牌。";
  return "要牌。";
}

function advise(cards: Card[], dealer: number, legal: Legal, fromSplit: boolean, obo: boolean): Advice {
  const c = chartCode(cards, dealer, legal.split);
  const code = c.code;
  let a: Act;
  if (code === "H") a = "H";
  else if (code === "S") a = "S";
  else if (code === "D") a = legal.dbl ? "D" : "H";
  else if (code === "X") a = legal.dbl ? "D" : "S";
  else if (code === "R") a = legal.surr ? "R" : "H";
  else a = "P";
  let why = explain(cards, dealer, code, a, legal, fromSplit);
  // 選項：莊家黑傑克時加倍的額外注也輸 → 11 對 10 不加倍
  if (!obo && a === "D" && code === "D" && !handTotal(cards).soft && handTotal(cards).total === 11 && val(dealer) === 10 && !(isPairCards(cards) && legal.split)) {
    a = "H";
    why = "11 點對莊家 10：你設定了「莊家黑傑克時加倍的額外注也會輸」，所以這裡不加倍，改成要牌。";
  }
  return { action: a, code, table: c.table, row: c.row, why };
}

/* ======================= 牌局型別與紀錄 ======================= */
type PH = {
  cards: Card[];
  bet: number;
  done: boolean;
  doubled: boolean;
  fromSplit: boolean;
  splitAce: boolean;
  surrendered: boolean;
  result?: string;
  net?: number;
};
type Phase = "bet" | "insurance" | "decide" | "feedback" | "dealer" | "settle";
type GestureKind = "hit" | "stand" | "double" | "split" | "surrender" | "insurance" | "noinsurance";
type FB = {
  ok: boolean;
  chosen: string;
  correct: string;
  why: string;
  gesture: GestureKind;
  table: TableKind | null;
  row: number;
  dcol: number;
  hand: string;
  dealer: string;
  assisted?: boolean;
};
type Mistake = { t: number; mode: string; hand: string; dealer: string; chosen: string; correct: string };
type Stats = {
  chips: number;
  decisions: number;
  correct: number;
  streak: number;
  best: number;
  hands: number;
  mistakes: Mistake[];
  obo: boolean;
};
const START_CHIPS = 10000;
const KEY = "macau-bj-practice-v1";
function emptyStats(): Stats {
  return { chips: START_CHIPS, decisions: 0, correct: 0, streak: 0, best: 0, hands: 0, mistakes: [], obo: true };
}
function loadStats(): Stats {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return emptyStats();
    const o = JSON.parse(raw) as Partial<Stats>;
    return { ...emptyStats(), ...o, mistakes: Array.isArray(o.mistakes) ? o.mistakes : [] };
  } catch {
    return emptyStats();
  }
}
function saveStats(s: Stats) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 無法使用 localStorage 時只保留在畫面上 */
  }
}
function fmt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}
function gestureFor(a: Act | InsAct): GestureKind {
  return a === "H" ? "hit" : a === "S" ? "stand" : a === "D" ? "double" : a === "P" ? "split" : a === "R" ? "surrender" : a === "IY" ? "insurance" : "noinsurance";
}
const GESTURE_TEXT: { [k in GestureKind]: { title: string; text: string } } = {
  hit: { title: "要牌 Hit", text: "用食指在牌旁邊的桌面上輕敲兩下。" },
  stand: { title: "停牌 Stand", text: "手掌朝下，在牌的上方左右揮動（像揮手說不要）。" },
  double: { title: "加倍 Double", text: "把同等金額的籌碼放在原本賭注的旁邊（不要疊在上面），再豎起一根手指。" },
  split: { title: "分牌 Split", text: "把同等金額的籌碼放在原本賭注旁邊，再比出 V 字手勢。" },
  surrender: { title: "投降 Surrender", text: "說「投降」或 surrender，同時用手指在賭注後方畫一條橫線。只能在最初兩張牌用，莊家 A 時不行。" },
  insurance: { title: "保險 Insurance", text: "把保險籌碼放在 INSURANCE 線上。策略上永遠不買。" },
  noinsurance: { title: "不買保險", text: "莊家問要不要保險時，揮手或搖頭表示不要。保險長期是虧的，永遠不買。" },
};

/* ======================= 撲克牌與籌碼 ======================= */
function CardView({ c, hidden, small }: { c?: Card; hidden?: boolean; small?: boolean }) {
  const w = small ? 34 : 50;
  const h = small ? 48 : 70;
  const base: CSSProperties = {
    width: w,
    height: h,
    borderRadius: 6,
    display: "inline-flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 2px 5px rgba(0,0,0,.35)",
    fontWeight: 700,
    flex: "0 0 auto",
    animation: "bjDeal .28s ease-out",
  };
  if (hidden || !c)
    return (
      <div className="bj-card" style={{ ...base, background: "repeating-linear-gradient(45deg,#7a1f2b 0 5px,#5e1620 5px 10px)", border: "2px solid #f3e9d2" }}>
        <span style={{ color: "#f3e9d2", fontSize: small ? 14 : 18 }}>?</span>
      </div>
    );
  const red = c.s === 1 || c.s === 2;
  return (
    <div className="bj-card" style={{ ...base, background: "#fffdf7", border: "1px solid #d8cfbf", color: red ? "#c62828" : "#1b1b1b" }}>
      <span style={{ fontSize: small ? 14 : 20, lineHeight: 1 }}>{rankLabel(c.r)}</span>
      <span style={{ fontSize: small ? 14 : 20, lineHeight: 1.1 }}>{SUITS[c.s]}</span>
    </div>
  );
}

function ChipStack({ amount, color }: { amount: number; color?: string }) {
  if (amount <= 0) return null;
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <span
        style={{
          width: 22,
          height: 22,
          borderRadius: "50%",
          background: color ?? "#d4a62a",
          border: "3px dashed #fff6dc",
          boxShadow: "0 2px 0 #8a6a12",
          display: "inline-block",
        }}
      />
      <span style={{ color: "#fff6dc", fontWeight: 700, fontSize: 13 }}>{fmt(amount)}</span>
    </div>
  );
}

/* ======================= 手勢動畫（SVG + CSS） ======================= */
const SKIN = "#f1c7a3";
const SKIN_LINE = "#a9744f";

function GestureAnim({ kind, width }: { kind: GestureKind; width?: number | string }) {
  const line = "#e9dcb8";
  const cards = (
    <g>
      <rect x={94} y={64} width={26} height={36} rx={3} fill="#fffdf7" stroke="#c9bfae" transform="rotate(-8 107 82)" />
      <rect x={118} y={64} width={26} height={36} rx={3} fill="#fffdf7" stroke="#c9bfae" transform="rotate(8 131 82)" />
      <text x={100} y={88} fontSize={12} fontWeight={700} fill="#1b1b1b">10</text>
      <text x={126} y={90} fontSize={12} fontWeight={700} fill="#c62828">6</text>
    </g>
  );
  const betCircle = <circle cx={116} cy={126} r={17} fill="none" stroke={line} strokeWidth={2} />;
  const betChip = <ellipse cx={116} cy={126} rx={12} ry={12} fill="#d4a62a" stroke="#fff6dc" strokeWidth={2} strokeDasharray="3 2" />;
  const palmDown = (
    <g>
      <rect x={94} y={22} width={44} height={30} rx={12} fill={SKIN} stroke={SKIN_LINE} />
      <rect x={98} y={12} width={8} height={20} rx={4} fill={SKIN} stroke={SKIN_LINE} />
      <rect x={108} y={9} width={8} height={22} rx={4} fill={SKIN} stroke={SKIN_LINE} />
      <rect x={118} y={10} width={8} height={21} rx={4} fill={SKIN} stroke={SKIN_LINE} />
      <rect x={128} y={14} width={8} height={18} rx={4} fill={SKIN} stroke={SKIN_LINE} />
    </g>
  );
  let anim: ReactNode = null;
  if (kind === "hit") {
    anim = (
      <g>
        {cards}
        <g transform="translate(56 0)">
          <g className="g-tap">
            <rect x={-7} y={36} width={14} height={44} rx={7} fill={SKIN} stroke={SKIN_LINE} />
            <path d="M-20 78 q0 -12 12 -12 h16 q12 0 12 12 v22 h-40 z" fill={SKIN} stroke={SKIN_LINE} />
          </g>
        </g>
        <g className="g-tapdot">
          <ellipse cx={56} cy={84} rx={12} ry={4} fill="none" stroke="#ffe08a" strokeWidth={2} />
        </g>
        <text x={28} y={32} fontSize={14} fontWeight={700} fill="#fff6dc" className="g-tapdot">叩・叩</text>
      </g>
    );
  } else if (kind === "stand") {
    anim = (
      <g>
        {cards}
        <g className="g-wave">{palmDown}</g>
        <path d="M72 30 h-16 m6 -5 l-6 5 l6 5" stroke="#ffe08a" strokeWidth={2} fill="none" />
        <path d="M160 30 h16 m-6 -5 l6 5 l-6 5" stroke="#ffe08a" strokeWidth={2} fill="none" />
      </g>
    );
  } else if (kind === "double" || kind === "split") {
    anim = (
      <g>
        {betCircle}
        {betChip}
        <g className="g-slide">
          <ellipse cx={152} cy={126} rx={12} ry={12} fill={kind === "double" ? "#2f6fd6" : "#c0392b"} stroke="#fff6dc" strokeWidth={2} strokeDasharray="3 2" />
        </g>
        <text x={152} y={156} fontSize={10} fill={line} textAnchor="middle">放旁邊</text>
        <text x={116} y={156} fontSize={10} fill={line} textAnchor="middle">原注</text>
        {kind === "double" ? (
          <g className="g-rise">
            <rect x={44} y={30} width={13} height={44} rx={6} fill={SKIN} stroke={SKIN_LINE} />
            <path d="M32 72 q0 -10 12 -10 h16 q14 2 14 14 v24 h-42 z" fill={SKIN} stroke={SKIN_LINE} />
            <text x={50} y={22} fontSize={13} fontWeight={700} fill="#fff6dc" textAnchor="middle">1</text>
          </g>
        ) : (
          <g className="g-rise">
            <rect x={38} y={26} width={12} height={46} rx={6} fill={SKIN} stroke={SKIN_LINE} transform="rotate(-14 44 72)" />
            <rect x={54} y={26} width={12} height={46} rx={6} fill={SKIN} stroke={SKIN_LINE} transform="rotate(14 60 72)" />
            <path d="M32 72 q0 -10 10 -10 h22 q12 2 12 14 v24 h-44 z" fill={SKIN} stroke={SKIN_LINE} />
            <text x={52} y={20} fontSize={13} fontWeight={700} fill="#fff6dc" textAnchor="middle">V</text>
          </g>
        )}
      </g>
    );
  } else if (kind === "surrender") {
    anim = (
      <g>
        <text x={116} y={70} fontSize={11} fill={line} textAnchor="middle">（牌在前面）</text>
        {betCircle}
        {betChip}
        <path d="M84 154 H148" stroke="#ffe08a" strokeWidth={3} strokeLinecap="round" className="g-draw" />
        <g className="g-drawfinger">
          <rect x={-6} y={-44} width={12} height={44} rx={6} fill={SKIN} stroke={SKIN_LINE} />
          <path d="M-18 -4 q0 -8 10 -8 h16 q10 0 10 8 v8 h-36 z" fill={SKIN} stroke={SKIN_LINE} />
        </g>
        <text x={116} y={40} fontSize={15} fontWeight={700} fill="#fff6dc" textAnchor="middle" className="g-fade">「投降！」</text>
        <text x={186} y={158} fontSize={10} fill={line} textAnchor="middle">賭注後方</text>
      </g>
    );
  } else if (kind === "insurance") {
    anim = (
      <g>
        {betCircle}
        {betChip}
        <path d="M26 84 H204" stroke={line} strokeWidth={2} strokeDasharray="6 4" />
        <text x={30} y={78} fontSize={10} fill={line}>INSURANCE</text>
        <g className="g-ins">
          <ellipse cx={116} cy={84} rx={11} ry={11} fill="#8e44ad" stroke="#fff6dc" strokeWidth={2} strokeDasharray="3 2" />
        </g>
        <g transform="translate(176 118)">
          <circle cx={0} cy={0} r={15} fill="#b3261e" />
          <path d="M-7 -7 L7 7 M7 -7 L-7 7" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
        </g>
        <text x={176} y={152} fontSize={11} fontWeight={700} fill="#fff6dc" textAnchor="middle">永遠不買</text>
      </g>
    );
  } else {
    anim = (
      <g>
        {betCircle}
        {betChip}
        <path d="M26 90 H204" stroke={line} strokeWidth={2} strokeDasharray="6 4" />
        <text x={30} y={84} fontSize={10} fill={line}>INSURANCE</text>
        <g transform="translate(0 8)">
          <g className="g-wave">{palmDown}</g>
        </g>
        <text x={116} y={158} fontSize={12} fontWeight={700} fill="#fff6dc" textAnchor="middle">揮手：不要保險</text>
      </g>
    );
  }
  return (
    <svg viewBox="0 0 230 170" width={width ?? "100%"} style={{ display: "block", maxWidth: "100%", borderRadius: 10, background: "#1f6b45", overflow: "hidden" }} role="img" aria-label={GESTURE_TEXT[kind].title}>
      <rect x={4} y={4} width={222} height={162} rx={10} fill="none" stroke="#caa85a" strokeWidth={2} opacity={0.6} />
      {anim}
    </svg>
  );
}

const CSS = [
  "@keyframes bjDeal{from{transform:translateY(-14px) scale(.9);opacity:0}to{transform:none;opacity:1}}",
  "@keyframes bjPop{from{transform:scale(.94);opacity:0}to{transform:none;opacity:1}}",
  "@keyframes gTap{0%,100%{transform:translateY(0)}12%{transform:translateY(12px)}24%{transform:translateY(0)}36%{transform:translateY(12px)}48%{transform:translateY(0)}}",
  ".g-tap{animation:gTap 1.8s ease-in-out infinite}",
  "@keyframes gTapDot{0%,8%{opacity:0}12%{opacity:1}22%{opacity:0}32%{opacity:0}36%{opacity:1}46%{opacity:0}100%{opacity:0}}",
  ".g-tapdot{animation:gTapDot 1.8s linear infinite}",
  "@keyframes gWave{0%,100%{transform:translateX(-14px) rotate(-6deg)}50%{transform:translateX(14px) rotate(6deg)}}",
  ".g-wave{animation:gWave 1.6s ease-in-out infinite;transform-origin:116px 40px}",
  "@keyframes gSlide{0%{transform:translate(50px,-60px);opacity:0}15%{opacity:1}45%,100%{transform:translate(0,0);opacity:1}}",
  ".g-slide{animation:gSlide 2.6s ease-out infinite}",
  "@keyframes gRise{0%,45%{transform:translateY(26px);opacity:0}65%,100%{transform:translateY(0);opacity:1}}",
  ".g-rise{animation:gRise 2.6s ease-out infinite}",
  "@keyframes gDraw{0%,10%{stroke-dasharray:64;stroke-dashoffset:64}55%,100%{stroke-dasharray:64;stroke-dashoffset:0}}",
  ".g-draw{animation:gDraw 2.6s ease-in-out infinite}",
  "@keyframes gDrawFinger{0%,10%{transform:translate(84px,154px)}55%,100%{transform:translate(148px,154px)}}",
  ".g-drawfinger{animation:gDrawFinger 2.6s ease-in-out infinite}",
  "@keyframes gFade{0%,50%{opacity:0}65%,100%{opacity:1}}",
  ".g-fade{animation:gFade 2.6s linear infinite}",
  "@keyframes gIns{0%{transform:translate(0,60px);opacity:0}20%{opacity:1}50%,100%{transform:translate(0,0);opacity:1}}",
  ".g-ins{animation:gIns 2.6s ease-out infinite}",
  "@keyframes bjPulse{0%,100%{box-shadow:inset 0 0 0 3px #ff3fa4}50%{box-shadow:inset 0 0 0 3px #ffffff}}",
  ".bj-hl{animation:bjPulse 1s ease-in-out infinite}",
  ".bj-memo{box-shadow:inset 0 0 0 3px #ff3fa4, 0 0 0 2px #ff3fa4;position:relative;z-index:1}",
  ".bj-memo2{box-shadow:inset 0 0 0 3px #1e4fd1;position:relative}",
  "@keyframes bjRec{0%,100%{box-shadow:0 0 0 4px #ffe066,0 0 14px #ffe066}50%{box-shadow:0 0 0 4px #fff,0 0 6px #fff}}",
  "@media (prefers-reduced-motion: reduce){.g-tap,.g-wave,.g-slide,.g-rise,.g-draw,.g-drawfinger,.g-fade,.g-ins,.g-tapdot{animation-duration:8s}}",
].join("\n");

/* ======================= 主程式 ======================= */
type TK = "hard" | "soft" | "pair";
type MCell = [TK, number, number]; // table, row, dealer col 0..9 (2..A)
type MemoItem = { id: string; text: string; cells: MCell[] };
type MemoStep = { n: number; title: string; items: MemoItem[]; drill: string; note?: string };
const cols = (a: number, b: number) => { const r: number[] = []; for (let i = a; i <= b; i++) r.push(i); return r; };
const C = (t: TK, rows: number[], cs: number[]): MCell[] => { const o: MCell[] = []; for (const r of rows) for (const c of cs) o.push([t, r, c]); return o; };
const ALL = cols(0, 9);
const MEMO: MemoStep[] = [
  {
    n: 1, title: "先記兩端：大牌停、小牌要", drill: "ends",
    items: [
      { id: "m1a", text: "「17 以上安心停」：硬 17–21 對任何莊家都停牌。", cells: C("hard", [17], ALL) },
      { id: "m1b", text: "「8 以下放心要」：硬 5–8 對任何莊家都要牌，不會爆。", cells: C("hard", [8], ALL) },
    ],
  },
  {
    n: 2, title: "硬 12–16：看莊家強弱", drill: "stiff",
    items: [
      { id: "m2a", text: "「莊家 2–6 是爆牌牌，你停；莊家 7 以上當他有 17，你拚（要牌）」：硬 13–16 對 2–6 停牌。", cells: [...C("hard", [13, 14, 15, 16], cols(0, 4)), ...C("hard", [13], cols(5, 9)), ...C("hard", [14, 15], [5, 6, 7, 9]), ...C("hard", [16], [5, 6, 9])] },
      { id: "m2b", text: "例外「12 要問 2、3」：硬 12 只有對 4、5、6 停牌，對 2、3 要牌。", cells: C("hard", [12], ALL) },
    ],
    note: "投降的格子（白底 Rh）留到第 6 步再記；不能投降時它們都是要牌。",
  },
  {
    n: 3, title: "硬牌加倍：9、10、11", drill: "dbl",
    items: [
      { id: "m3a", text: "「9 加倍只找 3–6」：硬 9 對 3–6 加倍，其他要牌。", cells: C("hard", [9], ALL) },
      { id: "m3b", text: "「10 加倍，莊家 10、A 除外」。", cells: C("hard", [10], ALL) },
      { id: "m3c", text: "「11 加倍，只怕 A」（標準澳門加倍安全；若該桌加倍的錢也會輸，11 對 10 改要牌）。", cells: C("hard", [11], ALL) },
    ],
  },
  {
    n: 4, title: "對子", drill: "pair",
    items: [
      { id: "m4a", text: "「A、8 必分」：A,A 全部都分；8,8 除了對 10 投降，其他都分。", cells: [...C("pair", [11], ALL), ...C("pair", [8], ALL)] },
      { id: "m4b", text: "「10、5 不分」：10,10 永遠停牌；5,5 當硬 10，對 2–9 加倍，對 10、A 要牌。", cells: [...C("pair", [10], ALL), ...C("pair", [5], ALL)] },
      { id: "m4c", text: "「2、3、7 分到 7」：2,2、3,3、7,7 對 2–7 分，對 8 以上不分（7,7 對 10 投降）。", cells: [...C("pair", [2, 3, 7], ALL)] },
      { id: "m4d", text: "「6 分到 6」：6,6 對 2–6 分，對 7 以上要牌。", cells: C("pair", [6], ALL) },
      { id: "m4e", text: "「4 只分 5、6」：4,4 只對 5、6 分，其他要牌。", cells: C("pair", [4], ALL) },
      { id: "m4f", text: "「9 分，跳過 7，怕 10、A 就停」：9,9 對 7、10、A 停牌，其他分。", cells: C("pair", [9], ALL) },
    ],
  },
  {
    n: 5, title: "軟牌（有 A 算 11）", drill: "soft",
    items: [
      { id: "m5a", text: "加倍是往 5–6 靠的階梯：A,2、A,3 對 5–6 加倍；A,4、A,5 對 4–6 加倍；A,6 對 3–6 加倍。其他時候要牌。", cells: C("soft", [13, 14, 15, 16, 17], ALL) },
      { id: "m5b", text: "軟 18（A,7）最特別：「對 2 停、3–6 加倍（不能加倍就停）、7–8 停、9 以上要」。", cells: C("soft", [18], ALL) },
      { id: "m5c", text: "「軟 19 以上都停」。", cells: C("soft", [19], ALL) },
    ],
  },
  {
    n: 6, title: "投降格子（只在最初兩張、莊家不是 A）", drill: "surr",
    items: [
      { id: "m6a", text: "「16 投降 9、10；15、14 投降 10」。", cells: [...C("hard", [16], [7, 8]), ...C("hard", [15, 14], [8])] },
      { id: "m6b", text: "「7,7、8,8 對 10 也投降」。", cells: [...C("pair", [7, 8], [8])] },
    ],
    note: "對莊家 A 不能投降，這些牌都改成要牌（8,8 對 A 則分牌）。",
  },
];
const TRAPS: MemoItem[] = [
  { id: "t1", text: "硬 12 對 2、3 是要牌，不是停牌。", cells: C("hard", [12], [0, 1]) },
  { id: "t2", text: "11 對 A 不加倍，要牌（澳門莊家沒有暗牌）。", cells: C("hard", [11], [9]) },
  { id: "t3", text: "8,8 對 10 不分成投降；對 A 照樣分。", cells: C("pair", [8], [8, 9]) },
  { id: "t4", text: "9,9 對 7、10、A 停牌，不要分。", cells: C("pair", [9], [5, 8, 9]) },
  { id: "t5", text: "5,5 不分牌，當硬 10 加倍。", cells: C("pair", [5], ALL) },
  { id: "t6", text: "軟 18 對 9、10、A 要牌；對 3–6 是 D/S（可加倍就加倍，否則停牌）。", cells: C("soft", [18], [1, 2, 3, 4, 7, 8, 9]) },
  { id: "t7", text: "14 對 10 也投降，別漏掉。", cells: C("hard", [14], [8]) },
  { id: "t8", text: "4,4 只在莊家 5、6 分，對 4 不分。", cells: C("pair", [4], [2, 3, 4]) },
];

const DRILL_NAMES: { [k: string]: string } = { ends: "第 1 步：大牌停、小牌要", stiff: "第 2 步：硬 12–16", dbl: "第 3 步：硬牌加倍 9、10、11", pair: "第 4 步：對子", soft: "第 5 步：軟牌", surr: "第 6 步：投降格子" };

/* ======================= 教學模式：多步牌局引擎（純函式） ======================= */
type THand = { cards: Card[]; fromSplit: boolean; splitAce: boolean; done: boolean; status: string };
type TDecision = { hand: string; dealer: string; chosen: string; correct: string; ok: boolean; which: string; seen?: boolean };
type TG = {
  dealerUp: Card;
  second: Card;
  dealerCards: Card[];
  hands: THand[];
  active: number;
  insPending: boolean;
  stage: "decide" | "done";
  decisions: TDecision[];
  allOk: boolean;
  note: string;
  lastFb: { ok: boolean; chosen: string; correct: string } | null;
  summary: string;
};

function tLegal(g: TG): Legal {
  const h = g.hands[g.active];
  const two = h.cards.length === 2;
  return {
    dbl: two && !h.splitAce,
    split: two && isPairCards(h.cards) && g.hands.length < 4 && !(h.fromSplit && h.cards[0].r === 1),
    surr: two && !h.fromSplit && g.hands.length === 1 && val(g.dealerUp.r) !== 11,
  };
}

function tNew(p1: Card, p2: Card, dealerUp: Card, second: Card, forceIns = false): TG {
  const g: TG = {
    dealerUp,
    second,
    dealerCards: [dealerUp],
    hands: [{ cards: [p1, p2], fromSplit: false, splitAce: false, done: false, status: "" }],
    active: 0,
    insPending: forceIns || val(dealerUp.r) === 11,
    stage: "decide",
    decisions: [],
    allOk: true,
    note: "",
    lastFb: null,
    summary: "",
  };
  if (!g.insPending && isBJ([p1, p2], false)) {
    g.hands[0].done = true;
    g.hands[0].status = "黑傑克";
    tFinish(g);
  }
  return g;
}

function tNextActive(g: TG, from: number) {
  for (let i = from; i < g.hands.length; i++) {
    const h = g.hands[i];
    if (h.done) continue;
    // 分牌後又拿到對子，可以再決定；自動結束的情況
    g.active = i;
    return;
  }
  tFinish(g);
}

function tFinish(g: TG) {
  g.stage = "done";
  const dc: Card[] = [g.dealerUp, g.second];
  const anyLive = g.hands.some((h) => h.status !== "投降" && h.status !== "爆牌" && !isBJ(h.cards, h.fromSplit));
  const dBJ = handTotal(dc).total === 21;
  if (!dBJ && anyLive) while (handTotal(dc).total < 17) dc.push(tDrawExtra(g));
  const allSurr = g.hands.every((h) => h.status === "投降");
  g.dealerCards = allSurr ? [g.dealerUp] : dc;
  const dT = handTotal(dc).total;
  const parts: string[] = [];
  g.hands.forEach((h, i) => {
    const label = g.hands.length > 1 ? "第 " + (i + 1) + " 手 " : "";
    const pT = handTotal(h.cards).total;
    const pBJ = isBJ(h.cards, h.fromSplit);
    let res = "";
    if (h.status === "投降") res = "投降，拿回一半";
    else if (pT > 21) res = "爆牌，輸";
    else if (pBJ) res = dBJ ? "雙方黑傑克，平手" : "黑傑克，賠 3:2";
    else if (dBJ) res = "莊家黑傑克，輸";
    else if (dT > 21) res = "莊家爆牌，贏";
    else if (pT > dT) res = "贏（" + pT + " 比 " + dT + "）";
    else if (pT < dT) res = "輸（" + pT + " 比 " + dT + "）";
    else res = "平手";
    h.status = res;
    parts.push(label + res);
  });
  g.summary = (allSurr ? "" : "莊家 " + dT + (dBJ ? "（黑傑克）" : "") + "。") + parts.join("；") + "。";
}
// 莊家補牌：教學模式用隨機牌即可（不影響策略判斷）
let tDeck: Card[] = [];
function tDrawExtra(_g: TG): Card {
  if (tDeck.length === 0) tDeck = freshShoe();
  return tDeck.pop() as Card;
}

function tApply(g0: TG, a: Act | InsAct, drawCard: () => Card, obo: boolean): TG {
  const g: TG = { ...g0, hands: g0.hands.map((h) => ({ ...h, cards: [...h.cards] })), decisions: [...g0.decisions], note: "" };
  if (g.stage !== "decide") return g;
  if (g.insPending) {
    const ok = a === "IN";
    g.decisions.push({ hand: "莊家 A：要不要保險", dealer: "A", chosen: a === "IY" ? "買保險" : "不買保險", correct: "不買保險", ok, which: "" });
    g.allOk = g.allOk && ok;
    g.lastFb = { ok, chosen: a === "IY" ? "買保險" : "不買保險", correct: "不買保險" };
    g.insPending = false;
    if (isBJ(g.hands[0].cards, false)) {
      g.hands[0].done = true;
      g.hands[0].status = "黑傑克";
      tFinish(g);
    }
    return g;
  }
  const h = g.hands[g.active];
  const legal = tLegal(g);
  const adv = advise(h.cards, g.dealerUp.r, legal, h.fromSplit, obo);
  const act = a as Act;
  const ok = act === adv.action;
  const before = handTotal(h.cards);
  const which = g.hands.length > 1 ? "第 " + (g.active + 1) + " 手" : "";
  g.decisions.push({
    hand: h.cards.map((c) => rankLabel(c.r)).join(" ") + "（" + handDesc(h.cards) + "）",
    dealer: dName(g.dealerUp.r),
    chosen: actName(act),
    correct: actName(adv.action),
    ok,
    which,
  });
  g.allOk = g.allOk && ok;
  g.lastFb = { ok, chosen: actName(act), correct: actName(adv.action) };
  const idx = g.active;
  if (act === "H") {
    const c = drawCard();
    h.cards.push(c);
    const after = handTotal(h.cards);
    let note = "補到 " + rankLabel(c.r) + "。";
    if (before.soft && !after.soft) note += "A 改算 1，從軟 " + before.total + " 變成硬 " + after.total + "。";
    else if (!before.soft && after.soft) note += "變成軟 " + after.total + "。";
    if (after.total > 21) {
      h.done = true;
      h.status = "爆牌";
      note += "爆牌了（" + after.total + "）。";
    } else if (after.total === 21) {
      h.done = true;
      h.status = "停牌";
      note += "剛好 21，停牌。";
    }
    g.note = note;
    if (h.done) tNextActive(g, idx);
  } else if (act === "S") {
    h.done = true;
    h.status = "停牌";
    tNextActive(g, idx);
  } else if (act === "D") {
    const c = drawCard();
    h.cards.push(c);
    h.done = true;
    const t = handTotal(h.cards).total;
    h.status = t > 21 ? "爆牌" : "停牌";
    g.note = "加倍後只補一張：" + rankLabel(c.r) + "，共 " + t + (t > 21 ? "，爆牌。" : "。");
    tNextActive(g, idx);
  } else if (act === "R") {
    h.done = true;
    h.status = "投降";
    tNextActive(g, idx);
  } else if (act === "P") {
    const c0 = h.cards[0];
    const c1 = h.cards[1];
    const ace = c0.r === 1;
    const mk = (c: Card): THand => {
      const nh: THand = { cards: [c, drawCard()], fromSplit: true, splitAce: ace, done: false, status: "" };
      const t = handTotal(nh.cards).total;
      if (ace) {
        nh.done = true;
        nh.status = "停牌";
      } else if (t >= 21) {
        nh.done = true;
        nh.status = t > 21 ? "爆牌" : "停牌";
      }
      return nh;
    };
    g.hands.splice(idx, 1, mk(c0), mk(c1));
    g.note = ace ? "分 A 後每手只補一張，不能再要牌。" : "已分成兩手，先打第 " + (idx + 1) + " 手。";
    tNextActive(g, idx);
  }
  return g;
}

type Tab = "teach" | "play" | "drill" | "chart" | "guide";


function ChartCols() {
  return (
    <colgroup>
      <col className="chart-label-col" />
      {DEALER_LABELS.map((d) => (
        <col key={d} />
      ))}
    </colgroup>
  );
}

export default function App() {
  const theme = useGrokTheme();
  const [dockEl, setDockEl] = useState<HTMLDivElement | null>(null);
  const [cellInfo, setCellInfo] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("teach");
  const [stats, setStats] = useState<Stats>(emptyStats());
  const loaded = useRef(false);
  useEffect(() => {
    setStats(loadStats());
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (loaded.current) saveStats(stats);
  }, [stats]);

  const shoe = useRef<Card[]>([]);
  const draw = useCallback((): Card => {
    if (shoe.current.length < 40) shoe.current = freshShoe();
    return shoe.current.pop() as Card;
  }, []);
  const peek = useRef<Card | null>(null);
  const insTaken = useRef(false);
  const dealerDone = useRef(false);
  const pendingNext = useRef<{ hs: PH[]; from: number } | null>(null);

  const [bet, setBet] = useState(100);
  const [phase, setPhase] = useState<Phase>("bet");
  const [hands, setHands] = useState<PH[]>([]);
  const [active, setActive] = useState(0);
  const [dealer, setDealer] = useState<Card[]>([]);
  const [fb, setFb] = useState<FB | null>(null);
  const [msg, setMsg] = useState("");
  const [hint, setHint] = useState<{ table: TableKind | null; row: number; dcol: number } | null>(null);
  const [showGesture, setShowGesture] = useState(true);
  const [assist, setAssist] = useState(false);
  const [miniOpen, setMiniOpen] = useState(true);
  const assistLoaded = useRef(false);
  useEffect(() => {
    try {
      setAssist(window.localStorage.getItem("macau-bj-assist") === "1");
    } catch {
      /* ignore */
    }
    assistLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!assistLoaded.current) return;
    try {
      window.localStorage.setItem("macau-bj-assist", assist ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [assist]);
  const [memoSel, setMemoSel] = useState<string | null>(null);
  const [memoHover, setMemoHover] = useState<string | null>(null);
  const chartTop = useRef<HTMLDivElement | null>(null);

  const record = useCallback((ok: boolean, m: Mistake | null, skip = false) => {
    if (skip) return;
    setStats((s) => {
      const streak = ok ? s.streak + 1 : 0;
      return {
        ...s,
        decisions: s.decisions + 1,
        correct: s.correct + (ok ? 1 : 0),
        streak,
        best: Math.max(s.best, streak),
        mistakes: m ? [m, ...s.mistakes].slice(0, 15) : s.mistakes,
      };
    });
  }, []);
  const addChips = (d: number) => setStats((s) => ({ ...s, chips: Math.max(0, s.chips + d) }));

  const up: Card | undefined = dealer[0];

  function legalFor(hs: PH[], idx: number, dealerUp: Card, chips: number): Legal {
    const h = hs[idx];
    const two = h.cards.length === 2;
    return {
      dbl: two && !h.splitAce && chips >= h.bet,
      split: two && isPairCards(h.cards) && hs.length < 4 && !(h.fromSplit && h.cards[0].r === 1) && chips >= h.bet,
      surr: two && !h.fromSplit && hs.length === 1 && val(dealerUp.r) !== 11,
    };
  }

  function deal() {
    if (stats.chips < bet) {
      setMsg("籌碼不夠這一注，請選小一點的注碼，或按「重設籌碼」。");
      return;
    }
    const p1 = draw();
    const d1 = draw();
    const p2 = draw();
    peek.current = draw();
    const hs: PH[] = [{ cards: [p1, p2], bet, done: false, doubled: false, fromSplit: false, splitAce: false, surrendered: false }];
    setHands(hs);
    setDealer([d1]);
    setActive(0);
    setFb(null);
    setHint(null);
    setMsg("");
    dealerDone.current = false;
    insTaken.current = false;
    pendingNext.current = null;
    addChips(-bet);
    if (val(d1.r) === 11) setPhase("insurance");
    else if (isBJ(hs[0].cards, false)) {
      hs[0].done = true;
      setPhase("dealer");
    } else setPhase("decide");
  }

  function advance(hs: PH[], from: number) {
    for (let i = from; i < hs.length; i++) {
      if (!hs[i].done) {
        setActive(i);
        setPhase("decide");
        return;
      }
    }
    setPhase("dealer");
  }

  function chooseInsurance(take: boolean) {
    if (!up) return;
    const ok = !take;
    if (take) {
      insTaken.current = true;
      addChips(-bet / 2);
    }
    record(ok, ok ? null : { t: Date.now(), mode: "實戰", hand: "莊家 A：要不要保險", dealer: "A", chosen: take ? "買保險" : "不買保險", correct: "不買保險" }, assist);
    setFb({
      ok,
      chosen: take ? "買保險" : "不買保險",
      correct: "不買保險",
      why: "保險是賭莊家的第二張是 10 點牌，中了賠 2:1。但牌堆裡 10 點牌不到三分之一，長期期望值是負的，所以基本策略永遠不買保險。",
      gesture: take ? "insurance" : "noinsurance",
      table: null,
      row: 0,
      dcol: 9,
      hand: "莊家 A：要不要保險",
      dealer: "A",
      assisted: assist,
    });
    setPhase("feedback");
  }

  function choose(a: Act) {
    if (!up) return;
    const hs = hands.map((h) => ({ ...h, cards: [...h.cards] }));
    const h = hs[active];
    const legal = legalFor(hs, active, up, stats.chips);
    const adv = advise(h.cards, up.r, legal, h.fromSplit, stats.obo);
    const ok = a === adv.action;
    const handStr = h.cards.map((c) => rankLabel(c.r)).join(" ") + "（" + handDesc(h.cards) + "）" + (h.fromSplit ? "・分牌後" : "");
    record(ok, ok ? null : { t: Date.now(), mode: "實戰", hand: handStr, dealer: dName(up.r), chosen: actName(a), correct: actName(adv.action) }, assist);
    let note = "";
    const bust = (x: PH) => {
      if (handTotal(x.cards).total >= 21) x.done = true;
    };
    if (a === "H") {
      h.cards.push(draw());
      bust(h);
      const t = handTotal(h.cards).total;
      if (t > 21) note = "結果爆牌（" + t + "）。";
      else if (t === 21) note = "剛好 21，自動停牌。";
    } else if (a === "S") {
      h.done = true;
    } else if (a === "D") {
      addChips(-h.bet);
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(draw());
      h.done = true;
      const t = handTotal(h.cards).total;
      note = "加倍後只補一張：" + rankLabel(h.cards[2].r) + "，共 " + t + (t > 21 ? "，爆牌。" : "。");
    } else if (a === "R") {
      h.surrendered = true;
      h.done = true;
    } else if (a === "P") {
      addChips(-h.bet);
      const c0 = h.cards[0];
      const c1 = h.cards[1];
      const ace = c0.r === 1;
      const mk = (c: Card): PH => {
        const nh: PH = { cards: [c, draw()], bet: h.bet, done: false, doubled: false, fromSplit: true, splitAce: ace, surrendered: false };
        if (ace) nh.done = true;
        else bust(nh);
        return nh;
      };
      hs.splice(active, 1, mk(c0), mk(c1));
      if (ace) note = "分 A 後每手只補一張牌，不能再要牌。";
    }
    setHands(hs);
    setFb({
      ok,
      chosen: actName(a),
      correct: actName(adv.action),
      why: adv.why + (note ? " " + note : ""),
      gesture: gestureFor(a),
      table: adv.table,
      row: adv.row,
      dcol: dIdx(up.r),
      hand: handStr,
      dealer: dName(up.r),
      assisted: assist,
    });
    pendingNext.current = { hs, from: active };
    setHint(null);
    setPhase("feedback");
  }

  function continueAfterFeedback() {
    setHint(null);
    if (fb && fb.table === null && fb.hand.indexOf("保險") >= 0) {
      setFb(null);
      if (isBJ(hands[0].cards, false)) {
        setHands(hands.map((h) => ({ ...h, done: true })));
        setPhase("dealer");
      } else setPhase("decide");
      return;
    }
    setFb(null);
    const p = pendingNext.current;
    if (!p) {
      setPhase("dealer");
      return;
    }
    advance(p.hs, p.from);
  }

  // 莊家補牌：先發第二張，沒有黑傑克且玩家還有活著的手牌才繼續補到 17
  useEffect(() => {
    if (phase !== "dealer" || dealerDone.current || !dealer[0]) return;
    dealerDone.current = true;
    const second = peek.current ?? draw();
    const first = dealer[0];
    const live = hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21 && !isBJ(h.cards, h.fromSplit));
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setDealer([first, second]), 500));
    const dc: Card[] = [first, second];
    let delay = 1150;
    const dealerBJ = handTotal(dc).total === 21;
    if (!dealerBJ && live) {
      while (handTotal(dc).total < 17) dc.push(draw());
      for (let i = 2; i < dc.length; i++) {
        const snap = dc.slice(0, i + 1);
        timers.push(window.setTimeout(() => setDealer(snap), delay));
        delay += 650;
      }
    }
    const finalD = [...dc];
    timers.push(window.setTimeout(() => settle(finalD), delay + 150));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      dealerDone.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  function settle(dc: Card[]) {
    const dT = handTotal(dc).total;
    const dBJ = dc.length === 2 && dT === 21;
    let payout = 0;
    const hs = hands.map((h) => ({ ...h }));
    const parts: string[] = [];
    const allSurrender = hs.every((h) => h.surrendered);
    hs.forEach((h, i) => {
      const pT = handTotal(h.cards).total;
      const pBJ = isBJ(h.cards, h.fromSplit);
      const label = hs.length > 1 ? "第 " + (i + 1) + " 手 " : "";
      let back = 0;
      let res = "";
      if (h.surrendered) {
        back = h.bet / 2;
        res = "投降，拿回一半";
      } else if (pT > 21) {
        res = "爆牌，輸";
      } else if (pBJ) {
        if (dBJ) {
          back = h.bet;
          res = "雙方黑傑克，平手";
        } else {
          back = h.bet * 2.5;
          res = "黑傑克！賠 3:2";
        }
      } else if (dBJ) {
        if (h.fromSplit) {
          res = "莊家黑傑克，這手輸";
        } else if (h.doubled) {
          back = stats.obo ? h.bet / 2 : 0;
          res = stats.obo ? "莊家黑傑克，只輸原本的注（加倍的額外注退回）" : "莊家黑傑克，加倍的注全輸";
        } else res = "莊家黑傑克，輸";
      } else if (dT > 21) {
        back = h.bet * 2;
        res = "莊家爆牌，贏";
      } else if (pT > dT) {
        back = h.bet * 2;
        res = "贏（" + pT + " 比 " + dT + "）";
      } else if (pT < dT) {
        res = "輸（" + pT + " 比 " + dT + "）";
      } else {
        back = h.bet;
        res = "平手，退回賭注";
      }
      h.result = res;
      h.net = back - h.bet;
      payout += back;
      parts.push(label + res);
    });
    if (insTaken.current) {
      if (dBJ) {
        payout += (bet / 2) * 3;
        parts.push("保險中了（賠 2:1）");
      } else parts.push("保險沒中，保險金輸掉");
      insTaken.current = false;
    }
    if (allSurrender) setDealer([dc[0]]);
    setHands(hs);
    const net = hs.reduce((a, h) => a + (h.net ?? 0), 0);
    setStats((s) => ({ ...s, chips: s.chips + payout, hands: s.hands + 1 }));
    setMsg(parts.join("；") + "。本局" + (net > 0 ? "淨贏 " + fmt(net) : net < 0 ? "淨輸 " + fmt(-net) : "不輸不贏") + (net > 0 ? "。記得自己把本金和彩金收回來！" : "。"));
    setPhase("settle");
  }

  function showHint() {
    if (!up) return;
    if (phase === "insurance") {
      setHint({ table: null, row: 0, dcol: 9 });
      setMsg("提示：保險永遠不要買。");
      return;
    }
    if (phase !== "decide") return;
    const legal = legalFor(hands, active, up, stats.chips);
    const adv = advise(hands[active].cards, up.r, legal, hands[active].fromSplit, stats.obo);
    setHint({ table: adv.table, row: adv.row, dcol: dIdx(up.r) });
    setTab("chart");
  }

  /* ---------- 快速測驗 ---------- */
  const [dq, setDq] = useState<{ cards: Card[]; dealer: number; ins: boolean } | null>(null);
  const [dfb, setDfb] = useState<FB | null>(null);
  const [drillCount, setDrillCount] = useState(0);
  const [drillOk, setDrillOk] = useState(0);

  const [drillHint, setDrillHint] = useState(false);
  const [drillGroup, setDrillGroup] = useState<string | null>(null);
  const [teachStep, setTeachStep] = useState<string>("ends");
  const [tg, setTg] = useState<TG | null>(null);
  const [teachScored, setTeachScored] = useState(false);
  const teachShoe = useRef<Card[]>([]);
  const [thinkSecs, setThinkSecs] = useState(5);
  const [thinkLeft, setThinkLeft] = useState(5);
  const [revealed, setRevealed] = useState(false);
  const [review, setReview] = useState<{ before: TG; after: TG } | null>(null);
  const [handSeen, setHandSeen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [softOpen, setSoftOpen] = useState(false);
  const thinkLoaded = useRef(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("macau-bj-think");
      if (raw !== null) {
        const v = Number(raw);
        if ([0, 3, 5, 8].indexOf(v) >= 0) setThinkSecs(v);
      }
    } catch {
      /* ignore */
    }
    thinkLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!thinkLoaded.current) return;
    try {
      window.localStorage.setItem("macau-bj-think", String(thinkSecs));
    } catch {
      /* ignore */
    }
  }, [thinkSecs]);
  // 每個新的決定重新開始倒數
  const decisionKey = tg ? tg.decisions.length + "-" + tg.active + "-" + (tg.insPending ? "i" : "") + "-" + tg.stage + "-" + tg.hands.map((h) => h.cards.length).join("") : "";
  useEffect(() => {
    if (!tg || tg.stage !== "decide" || review) return;
    if (thinkSecs === 0) {
      setRevealed(true);
      setThinkLeft(0);
      return;
    }
    setRevealed(false);
    setThinkLeft(thinkSecs);
    let left = thinkSecs;
    const id = window.setInterval(() => {
      left -= 1;
      setThinkLeft(Math.max(0, left));
      if (left <= 0) {
        window.clearInterval(id);
        setRevealed(true);
      }
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisionKey, thinkSecs, review !== null, tab]);
  useEffect(() => {
    const show =
      (tab === "teach" && (!!review || revealed)) ||
      (tab === "drill" && drillHint && !dfb) ||
      (tab === "play" && assist && (phase === "decide" || phase === "insurance"));
    if (!show) return;
    const raf = window.requestAnimationFrame(() => {
      const main = document.querySelector(".app-main");
      const panelEl = document.querySelector(".answer-panel");
      if (!main || !panelEl) return;
      const mb = main.getBoundingClientRect();
      const pb = panelEl.getBoundingClientRect();
      if (pb.height <= mb.height - 4 && pb.bottom > mb.bottom + 2) {
        const felt = document.querySelector(".felt");
        const delta = pb.bottom - mb.bottom + 6;
        const feltTop = felt ? felt.getBoundingClientRect().top - delta : mb.top;
        if (feltTop >= mb.top - 1) main.scrollTop += delta;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [tab, revealed, review, drillHint, dfb, assist, phase, miniOpen, decisionKey]);
  const [teachProg, setTeachProg] = useState<{ [k: string]: { n: number; ok: number; streak: number } }>({});
  const teachLoaded = useRef(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("macau-bj-teach");
      if (raw) setTeachProg(JSON.parse(raw));
    } catch {
      /* ignore */
    }
    teachLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!teachLoaded.current) return;
    try {
      window.localStorage.setItem("macau-bj-teach", JSON.stringify(teachProg));
    } catch {
      /* ignore */
    }
  }, [teachProg]);
  const drillGroupRef = useRef<string | null>(null);

  function makeGroupQuestion(g: string): { cards: Card[]; dealer: number; ins: boolean } {
    const rnd = (n: number) => Math.floor(Math.random() * n);
    const ten = () => [10, 11, 12, 13][rnd(4)];
    const mk = (r: number): Card => ({ r, s: rnd(4) });
    const dealerPool = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];
    const rd = () => dealerPool[rnd(dealerPool.length)];
    const hardNonPair = (t: number): Card[] => {
      for (let k = 0; k < 80; k++) {
        const a = 2 + rnd(9);
        const b = t - a;
        if (b >= 2 && b <= 10 && a !== b) return rnd(2) ? [mk(a === 10 ? ten() : a), mk(b === 10 ? ten() : b)] : [mk(b === 10 ? ten() : b), mk(a === 10 ? ten() : a)];
      }
      return [mk(ten()), mk(t - 10)];
    };
    const pairOf = (k: number): Card[] => {
      if (k === 11) return [mk(1), mk(1)];
      if (k === 10) {
        const a = ten();
        let b = ten();
        return [mk(a), mk(b)];
      }
      return [mk(k), mk(k)];
    };
    if (g === "surr") {
      const spots: [Card[], number][] = [
        [hardNonPair(16), 9], [hardNonPair(16), ten()], [hardNonPair(15), ten()], [hardNonPair(14), ten()], [pairOf(7), ten()], [pairOf(8), ten()],
        [hardNonPair(16), 8], [hardNonPair(15), 9], [hardNonPair(14), 9], [hardNonPair(16), 1], [pairOf(8), 1], [pairOf(7), 9],
      ];
      const pick = spots[rnd(spots.length)];
      return { cards: pick[0], dealer: pick[1], ins: false };
    }
    if (g === "pair") {
      const ks = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      return { cards: pairOf(ks[rnd(ks.length)]), dealer: rd(), ins: false };
    }
    if (g === "soft") {
      return { cards: rnd(2) ? [mk(1), mk(2 + rnd(7))] : [mk(2 + rnd(7)), mk(1)], dealer: rd(), ins: false };
    }
    if (g === "dbl") {
      return { cards: hardNonPair(9 + rnd(3)), dealer: rd(), ins: false };
    }
    if (g === "stiff") {
      return { cards: hardNonPair(12 + rnd(5)), dealer: rd(), ins: false };
    }
    // ends
    const pick = rnd(3);
    if (pick === 0) return { cards: hardNonPair(5 + rnd(4)), dealer: rd(), ins: false };
    if (pick === 1) {
      const t = 17 + rnd(3);
      return { cards: hardNonPair(t), dealer: rd(), ins: false };
    }
    return { cards: [mk(1), mk(8 + rnd(2))], dealer: rd(), ins: false };
  }

  const newDrill = useCallback(() => {
    setDrillHint(false);
    const grp = drillGroupRef.current;
    if (grp) {
      setDq(makeGroupQuestion(grp));
      setDfb(null);
      return;
    }
    const rnd = (n: number) => Math.floor(Math.random() * n);
    const ten = () => [10, 11, 12, 13][rnd(4)];
    const mk = (r: number): Card => ({ r, s: rnd(4) });
    const dealerPool = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1];
    const dealer = dealerPool[rnd(dealerPool.length)];
    const cat = Math.random();
    let cards: Card[] = [];
    if (val(dealer) === 11 && Math.random() < 0.1) {
      setDq({ cards: [mk(ten()), mk(8)], dealer, ins: true });
      setDfb(null);
      return;
    }
    if (cat < 0.25) {
      cards = [mk(1), mk(2 + rnd(8))];
    } else if (cat < 0.5) {
      const opts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13];
      const r0 = opts[rnd(opts.length)];
      cards = [mk(r0), mk(r0 >= 10 ? ten() : r0)];
    } else if (cat < 0.78) {
      const t = 12 + rnd(5);
      let a = 2;
      let b = 2;
      for (let g = 0; g < 60; g++) {
        a = 2 + rnd(9);
        b = t - a;
        if (b >= 2 && b <= 10 && a !== b) break;
      }
      if (b < 2 || b > 10 || a === b) {
        a = 10;
        b = t - 10;
      }
      cards = [mk(a === 10 ? ten() : a), mk(b === 10 ? ten() : b)];
      if (val(dealer) <= 6 && Math.random() < 0.55) {
        const hard = [7, 8, 9, 10, 12, 1];
        setDq({ cards, dealer: hard[rnd(hard.length)], ins: false });
        setDfb(null);
        return;
      }
    } else {
      cards = [mk(1 + rnd(13)), mk(1 + rnd(13))];
    }
    if (rnd(2) === 0) cards = [cards[1], cards[0]];
    setDq({ cards, dealer, ins: false });
    setDfb(null);
  }, []);
  function startGroupDrill(g: string) {
    drillGroupRef.current = g;
    setDrillGroup(g);
    setDrillCount(0);
    setDrillOk(0);
    setDq(makeGroupQuestion(g));
    setDfb(null);
    setTab("drill");
  }
  function clearGroupDrill() {
    drillGroupRef.current = null;
    setDrillGroup(null);
    setDrillCount(0);
    setDrillOk(0);
    setDq(null);
  }
  useEffect(() => {
    if (tab === "drill" && !dq) newDrill();
  }, [tab, dq, newDrill]);

  useEffect(() => {
    const main = document.querySelector(".app-main");
    if (main) main.scrollTop = 0;
  }, [tab]);

  function drillAnswer(a: Act | InsAct) {
    if (!dq || dfb) return;
    let ok = false;
    let correct = "";
    let why = "";
    let table: TableKind | null = null;
    let row = 0;
    let gest: GestureKind = "hit";
    if (dq.ins) {
      ok = a === "IN";
      correct = "不買保險";
      why = "保險長期期望值是負的，基本策略永遠不買保險。";
      gest = gestureFor(a);
    } else {
      const legal: Legal = { dbl: true, split: isPairCards(dq.cards), surr: val(dq.dealer) !== 11 };
      const adv = advise(dq.cards, dq.dealer, legal, false, stats.obo);
      ok = a === adv.action;
      correct = actName(adv.action);
      why = adv.why;
      table = adv.table;
      row = adv.row;
      gest = gestureFor(a as Act);
    }
    const handStr = dq.ins ? "莊家 A：要不要保險" : dq.cards.map((c) => rankLabel(c.r)).join(" ") + "（" + handDesc(dq.cards) + "）";
    record(ok, ok ? null : { t: Date.now(), mode: "快測", hand: handStr, dealer: dName(dq.dealer), chosen: actName(a), correct }, drillHint);
    if (!drillHint) {
      setDrillCount((c) => c + 1);
      if (ok) setDrillOk((c) => c + 1);
    }
    setDfb({ ok, chosen: actName(a), correct, why, gesture: gest, table, row, dcol: dIdx(dq.dealer), hand: handStr, dealer: dName(dq.dealer), assisted: drillHint });
  }

  /* ---------- 樣式 ---------- */
  const ink = theme.text.primary;
  const sub = theme.text.secondary;
  const panel: CSSProperties = { background: theme.bg.subtle, border: "1px solid " + theme.border.default, borderRadius: 14, padding: "clamp(8px, 1.5vw, 14px)" };
  const ghost: CSSProperties = { padding: "9px 12px", borderRadius: 10, border: "1px solid " + theme.border.default, background: "transparent", color: ink, fontWeight: 700, cursor: "pointer", fontSize: 14 };
  const primary: CSSProperties = { padding: "10px 18px", borderRadius: 10, border: "none", background: theme.fill.primary, color: theme.text.onPrimary, fontWeight: 800, fontSize: 15, cursor: "pointer" };
  const tabBtn = (t: Tab, label: string) => (
    <button
      key={t}
      onClick={() => {
        setTab(t);
        if (t !== "chart") setHint(null);
        setCellInfo(null);
      }}
      style={{
        flex: "1 1 auto",
        padding: "6px 8px",
        borderRadius: 10,
        border: "1px solid " + (tab === t ? theme.fill.primary : theme.border.default),
        background: tab === t ? theme.fill.primary : "transparent",
        color: tab === t ? theme.text.onPrimary : ink,
        fontWeight: 700,
        fontSize: 14,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );
  const acc = stats.decisions ? Math.round((stats.correct / stats.decisions) * 1000) / 10 : 0;
  const legal = phase === "decide" && up ? legalFor(hands, active, up, stats.chips) : null;

  const actionBtn = (label: string, g: GestureKind, onClick: () => void, bg: string, rec = false) => (
    <button
      onClick={onClick}
      style={{
        flex: "1 1 92px",
        minWidth: 86,
        padding: "8px 6px",
        borderRadius: 12,
        border: "none",
        background: bg,
        color: "#fff",
        fontWeight: 800,
        fontSize: 16,
        cursor: "pointer",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        boxShadow: rec ? "0 0 0 4px #ffe066, 0 0 14px #ffe066" : "0 2px 0 rgba(0,0,0,.25)",
        position: "relative",
      }}
    >
      {showGesture && (
        <span className="gesture-slot" style={{ width: 70, pointerEvents: "none" }}>
          <GestureAnim kind={g} width={70} />
        </span>
      )}
      <span>{label}</span>
      {rec && <span style={{ position: "absolute", top: 2, right: 2, background: "#ffe066", color: "#222", fontSize: 11, padding: "1px 6px", borderRadius: 8 }}>建議</span>}
    </button>
  );

  const feedbackBox = (f: FB, onNext: () => void, nextLabel: string) => (
    <div className="scroll-target" style={{ ...panel, marginTop: 10, animation: "bjPop .25s ease-out", borderWidth: 2, borderColor: f.ok ? theme.text.success : theme.text.danger, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
      <div style={{ flex: "1 1 230px" }}>
        <div style={{ fontSize: 20, fontWeight: 800, color: f.ok ? theme.text.success : theme.text.danger }}>{f.ok ? "✅ 正確！" : "❌ 應該要「" + f.correct + "」"}{f.assisted && <span style={{ fontSize: 12, marginLeft: 8, color: sub, fontWeight: 600 }}>輔助模式・不計入正確率</span>}</div>
        <div style={{ color: sub, fontSize: 13, marginTop: 2 }}>
          你選了「{f.chosen}」・{f.hand}
          {f.dealer ? " vs 莊家 " + f.dealer : ""}
        </div>
        <div style={{ color: ink, marginTop: 8, lineHeight: 1.65 }}>{f.why}</div>
        <ActionSlot>
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          <button onClick={onNext} style={primary}>
            {nextLabel}
          </button>
          {f.table && (
            <button
              onClick={() => {
                setHint({ table: f.table, row: f.row, dcol: f.dcol });
                setTab("chart");
              }}
              style={ghost}
            >
              在策略表上看這格
            </button>
          )}
        </div>
        </ActionSlot>
        <div style={{ color: sub, fontSize: 12, marginTop: 8 }}>
          你剛才的手勢：{GESTURE_TEXT[f.gesture].title}　{GESTURE_TEXT[f.gesture].text}
        </div>
      </div>
      <div style={{ flex: "0 0 150px", width: 150 }}>
        <GestureAnim kind={f.gesture} width={150} />
      </div>
    </div>
  );

  /* ---------- 策略表 ---------- */
  const cellColor = (code: string): { bg: string; fg: string; label: string } => {
    if (code === "H") return { bg: "#d9363e", fg: "#fff", label: "要" };
    if (code === "S") return { bg: "#f2d024", fg: "#222", label: "停" };
    if (code === "D") return { bg: "#3b6fe0", fg: "#fff", label: "倍" };
    if (code === "X") return { bg: "#6f9bf0", fg: "#fff", label: "倍/停" };
    if (code === "P") return { bg: "#2faa4f", fg: "#fff", label: "分" };
    return { bg: "#f4f4f4", fg: "#222", label: "降" };
  };

  const codeMeaning = (code: string): string => {
    if (code === "H") return "要牌（H）";
    if (code === "S") return "停牌（S）";
    if (code === "D") return "加倍；不能加倍時改成要牌（D）";
    if (code === "X") return "加倍；不能加倍時改成停牌（D/S）";
    if (code === "P") return "分牌（P）";
    return "投降；不能投降時改成要牌（Rh）";
  };
  const miniCard = (d: string) => (
    <span
      className="mini-pip"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 0,
        height: 22,
        borderRadius: 3,
        background: "#fffdf7",
        color: "#1b1b1b",
        border: "1px solid #c9bfae",
        fontWeight: 800,
        fontSize: 11,
        padding: "0 1px",
      }}
    >
      {d}
    </span>
  );
  // 表頭：上方一條「莊家明牌 →」，左方直排「你的牌 ↓」
  const chartHead = (corner: string, small: boolean) => (
    <>
      <tr>
        <th rowSpan={2} style={{ background: "#5a3a22", color: "#fff6dc", padding: small ? "1px" : "3px", verticalAlign: "middle", width: "22%" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
            <span className="corner-label" style={{ writingMode: "vertical-rl", letterSpacing: small ? 0 : 1, fontWeight: 800, fontSize: small ? 11 : 13 }}>你的牌 ↓</span>
          </div>
        </th>
        <th colSpan={10} style={{ background: "#1b5e3a", color: "#fff6dc", padding: "5px 6px", textAlign: "center", fontWeight: 800, fontSize: small ? 12 : 14, letterSpacing: 1 }}>
          莊家明牌 →
        </th>
      </tr>
      <tr>
        {DEALER_LABELS.map((d) => (
          <th key={d} style={{ padding: "3px 2px", background: theme.bg.subtle }}>
            {miniCard(d)}
          </th>
        ))}
      </tr>
    </>
  );
  const rowHeadStyle: CSSProperties = { padding: "3px 2px", fontWeight: 700, whiteSpace: "normal", background: theme.bg.subtle, textAlign: "left", lineHeight: 1.15 };

  const memoCells = (id: string): MCell[] => {
    for (const st of MEMO) for (const it of st.items) if (it.id === id) return it.cells;
    for (const it of TRAPS) if (it.id === id) return it.cells;
    return [];
  };
  const memoProps = (id: string) => ({
    onMouseEnter: () => setMemoHover(id),
    onMouseLeave: () => setMemoHover(null),
    onClick: () => {
      setMemoSel(memoSel === id ? null : id);
      setHint(null);
      if (chartTop.current) chartTop.current.scrollIntoView({ behavior: "smooth", block: "start" });
    },
  });
  const memoStyle = (id: string): CSSProperties => ({
    cursor: "pointer",
    padding: "6px 8px",
    borderRadius: 8,
    margin: "2px 0",
    lineHeight: 1.6,
    background: (memoSel === id || memoHover === id) ? "rgba(255,63,164,.16)" : "transparent",
    outline: memoSel === id ? "2px solid #ff3fa4" : "none",
  });

  const chartTable = (title: string, kind: TableKind, rows: { label: string; key: number; code: string }[]) => (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontWeight: 800, margin: "6px 0" }}>{title}</div>
      <div className="chart-fit">
        <table className="strategy-table">
          <ChartCols />
          <thead>
            {chartHead(title, false)}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row" style={rowHeadStyle}>{r.label}</th>
                {r.code.split("").map((c, i) => {
                  const cc = cellColor(c);
                  const hl = hint && hint.table === kind && hint.row === r.key && hint.dcol === i;
                  const memoId = memoHover ?? memoSel;
                  const memoHit = !!memoId && memoCells(memoId).some((c) => c[0] === kind && (c[1] === r.key || (kind === "soft" && r.key === 19 && c[1] >= 19) || (kind === "hard" && r.key === 17 && c[1] === 17)) && c[2] === i);
                  return (
                    <td
                      key={i}
                      className={hl ? "bj-hl" : memoHit ? "bj-memo" : undefined}
                      title={r.label + " vs 莊家 " + DEALER_LABELS[i] + "：" + codeMeaning(c)}
                      onMouseEnter={() => setCellInfo("你的牌 " + r.label + "，莊家明牌 " + DEALER_LABELS[i] + " → " + codeMeaning(c))}
                      onClick={() => setCellInfo("你的牌 " + r.label + "，莊家明牌 " + DEALER_LABELS[i] + " → " + codeMeaning(c))}
                      style={{ background: cc.bg, color: cc.fg, textAlign: "center", fontWeight: 800, border: "1px solid " + theme.bg.base, padding: "5px 2px", fontSize: c === "X" ? 10 : 13, cursor: "pointer" }}
                    >
                      {cc.label}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const assistAdv: Advice | null = assist && phase === "decide" && legal && up ? advise(hands[active].cards, up.r, legal, hands[active].fromSplit, stats.obo) : null;
  const assistRec: Act | null = assistAdv ? assistAdv.action : null;
  const miniChart = (a: Advice) => {
    const h = hands[active];
    const kind = a.table;
    const title = kind === "pair" ? "對子" : kind === "soft" ? "軟牌" : "硬牌";
    let label = "";
    let code = "";
    if (kind === "pair") {
      label = a.row === 11 ? "A,A" : a.row + "," + a.row;
      code = PAIRS[a.row];
    } else if (kind === "soft") {
      label = "軟 " + a.row;
      code = SOFT[Math.min(19, a.row)];
    } else {
      label = a.row === 8 ? "5–8" : a.row === 17 ? "17–21" : String(a.row);
      code = HARD[a.row];
    }
    const dc = dIdx(up ? up.r : 2);

    return (
      <div className="live-chart">
        <div style={{ fontSize: 12, color: sub, marginBottom: 4 }}>
          迷你策略表・{title}：左邊直排是「你的牌」，上面橫排是「莊家明牌」；粉紅色框是目前這手。
        </div>
        <div className="chart-fit">
          <table className="strategy-table">
            <ChartCols />
            <thead>
              {chartHead(title, true)}
            </thead>
            <tbody>
              <tr>
                <th scope="row" style={rowHeadStyle}>{label}</th>
                {code.split("").map((c, i) => {
                  const cc = cellColor(c);
                  return (
                    <td key={i} className={i === dc ? "bj-hl" : undefined} title={label + " vs 莊家 " + DEALER_LABELS[i] + "：" + codeMeaning(c)} onClick={() => setCellInfo("你的牌 " + label + "，莊家明牌 " + DEALER_LABELS[i] + " → " + codeMeaning(c))} style={{ background: cc.bg, color: cc.fg, textAlign: "center", fontWeight: 800, border: "1px solid " + theme.bg.base, padding: "2px 0", fontSize: c === "X" ? 8 : 12, cursor: "pointer" }}>
                      {cc.label}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
          <div style={{ fontSize: 11, color: sub, marginTop: 4 }}>要＝要牌・停＝停牌・倍＝加倍・倍/停＝加倍，不能加倍就停牌・分＝分牌・降＝投降，不能投降就要牌</div>
          {cellInfo && <div className="cell-readout">{cellInfo}</div>}
      </div>
    );
  };
  const assistInfo = (
    <div className="answer-panel" style={{ ...panel, marginTop: 6, borderColor: "#d4a62a" }}>
      {phase === "insurance" ? (
        <div style={{ fontWeight: 800 }}>🧭 輔助：不買保險。保險長期期望值是負的，永遠不買。</div>
      ) : assistAdv ? (
        <div>
          <div style={{ fontWeight: 800 }}>
            🧭 輔助建議：{actName(assistAdv.action)}
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.6, marginTop: 2 }}>{assistAdv.why}</div>
          <div style={{ marginTop: 8 }}>
            <button onClick={() => setMiniOpen(!miniOpen)} style={{ ...ghost, padding: "4px 10px", fontSize: 13, marginBottom: 6 }}>
              {miniOpen ? "收起迷你策略表" : "展開迷你策略表"}
            </button>
            {miniOpen && miniChart(assistAdv)}
          </div>
        </div>
      ) : null}
    </div>
  );


  /* ---------- 教學／提示：找出對應的口訣與陷阱 ---------- */
  type Q = { cards: Card[]; dealer: number; ins: boolean };
  function qAdvice(q: Q): Advice {
    const legal: Legal = { dbl: true, split: isPairCards(q.cards), surr: val(q.dealer) !== 11 };
    return advise(q.cards, q.dealer, legal, false, stats.obo);
  }
  function memoFor(table: TableKind, row: number, dcol: number, code: string): { step: number; title: string; id: string; text: string } | null {
    let id = "";
    if (table === "hard") {
      if (code === "R") id = "m6a";
      else if (row <= 8 || row >= 17) id = row <= 8 ? "m1b" : "m1a";
      else if (row >= 9 && row <= 11) id = row === 9 ? "m3a" : row === 10 ? "m3b" : "m3c";
      else if (row === 12) id = "m2b";
      else id = "m2a";
    } else if (table === "soft") {
      id = row <= 17 ? "m5a" : row === 18 ? "m5b" : "m5c";
    } else {
      if (row === 8 && dcol === 8) id = "m6b";
      else if (row === 11 || row === 8) id = "m4a";
      else if (row === 10 || row === 5) id = "m4b";
      else if (row === 2 || row === 3 || row === 7) id = row === 7 && dcol === 8 ? "m6b" : "m4c";
      else if (row === 6) id = "m4d";
      else if (row === 4) id = "m4e";
      else id = "m4f";
    }
    for (const st of MEMO) for (const it of st.items) if (it.id === id) return { step: st.n, title: st.title, id, text: it.text };
    return null;
  }
  function trapsFor(table: TableKind, row: number, dcol: number): string[] {
    const out: string[] = [];
    for (const t of TRAPS) if (t.cells.some((c) => c[0] === table && c[1] === row && c[2] === dcol)) out.push(t.text);
    return out;
  }

  // 教學／提示用的小策略表：顯示相關類別的整段（硬牌／軟牌／對子），目前格子閃爍，口訣涵蓋的格子加框
  const sectionChart = (table: TableKind, row: number, dcol: number, memoId: string | null) => {
    let rows: { label: string; key: number; code: string }[] = [];
    const title = table === "pair" ? "對子" : table === "soft" ? "軟牌" : "硬牌";
    if (table === "hard") {
      rows = [{ label: "5–8", key: 8, code: HARD[8] }, ...[9, 10, 11, 12, 13, 14, 15, 16].map((t) => ({ label: String(t), key: t, code: HARD[t] })), { label: "17–21", key: 17, code: HARD[17] }];
    } else if (table === "soft") {
      rows = [13, 14, 15, 16, 17, 18].map((t) => ({ label: "軟 " + t, key: t, code: SOFT[t] })).concat([{ label: "軟 19–21", key: 19, code: SOFT[19] }]);
    } else {
      rows = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => ({ label: k === 11 ? "A,A" : k + "," + k, key: k, code: PAIRS[k] }));
    }
    const rowMatch = (key: number) => key === row || (table === "hard" && row <= 8 && key === 8) || (table === "hard" && row >= 17 && key === 17) || (table === "soft" && row >= 19 && key === 19);
    const memo = memoId ? memoCells(memoId) : [];
    return (
      <div className="live-chart">
        <div style={{ fontSize: 12, color: sub, marginBottom: 4 }}>
          簡單策略表・{title}：粉紅色閃爍＝目前這手；藍框＝這條口訣涵蓋的格子
        </div>
        <div className="chart-fit">
          <table className="strategy-table">
            <ChartCols />
            <thead>{chartHead(title, true)}</thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row" style={rowHeadStyle}>{r.label}</th>
                  {r.code.split("").map((c, i) => {
                    const cc = cellColor(c);
                    const cur = rowMatch(r.key) && i === dcol;
                    const inMemo = !cur && memo.some((m) => m[0] === table && (m[1] === r.key || (table === "soft" && r.key === 19 && m[1] >= 19)) && m[2] === i);
                    return (
                      <td
                        key={i}
                        className={cur ? "bj-hl" : inMemo ? "bj-memo2" : undefined}
                        title={r.label + " vs 莊家 " + DEALER_LABELS[i] + "：" + codeMeaning(c)}
                        onClick={() => setCellInfo("你的牌 " + r.label + "，莊家明牌 " + DEALER_LABELS[i] + " → " + codeMeaning(c))}
                        style={{ background: cc.bg, color: cc.fg, textAlign: "center", fontWeight: 800, border: "1px solid " + theme.bg.base, padding: "2px 0", fontSize: c === "X" ? 8 : 12, cursor: "pointer" }}
                      >
                        {cc.label}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: sub, marginTop: 4 }}>要＝要牌・停＝停牌・倍＝加倍・倍/停＝加倍，不能加倍就停牌・分＝分牌・降＝投降，不能投降就要牌</div>
        {cellInfo && <div className="cell-readout">{cellInfo}</div>}
      </div>
    );
  };

  const teachPanel = (q: Q, heading: string) => {
    if (q.ins) {
      return (
        <div className="scroll-target answer-panel" style={{ ...panel, marginTop: 6, borderColor: "#d4a62a" }}>
          <div style={{ fontWeight: 800 }}>📘 {heading}：不買保險</div>
          <div style={{ fontSize: 13, lineHeight: 1.6, marginTop: 2 }}>保險長期期望值是負的，基本策略永遠不買保險。</div>
          <div style={{ fontSize: 13, marginTop: 6 }}>🧠 口訣：「永遠不買保險。」</div>
        </div>
      );
    }
    const adv = qAdvice(q);
    const dcol = dIdx(q.dealer);
    const m = memoFor(adv.table, adv.row, dcol, adv.code);
    const traps = trapsFor(adv.table, adv.row, dcol);
    return (
      <div className="scroll-target answer-panel" style={{ ...panel, marginTop: 6, borderColor: "#d4a62a" }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>📘 {heading}：{actName(adv.action)}</div>
        <div style={{ fontSize: 13, lineHeight: 1.65, marginTop: 2 }}>{adv.why}</div>
        {m && (
          <div style={{ marginTop: 8, padding: "6px 8px", borderRadius: 8, background: "rgba(255,63,164,.10)" }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>🧠 第 {m.step} 步：{m.title}</div>
            <div style={{ fontSize: 13, lineHeight: 1.6 }}>{m.text}</div>
          </div>
        )}
        {traps.length > 0 && (
          <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.6 }}>
            {traps.map((t, i) => (
              <div key={i}>⚠️ 陷阱提醒：{t}</div>
            ))}
          </div>
        )}
        <div style={{ marginTop: 8 }}>{sectionChart(adv.table, adv.row, dcol, m ? m.id : null)}</div>
      </div>
    );
  };


  const TEACH_STEPS = ["ends", "stiff", "dbl", "pair", "soft", "surr", "all"];
  function makeTeachQuestion(step: string): Q {
    if (step !== "all") return makeGroupQuestion(step);
    const pool = ["ends", "stiff", "dbl", "pair", "soft", "surr"];
    if (Math.random() < 0.06) return { cards: [{ r: 10, s: 0 }, { r: 8, s: 1 }], dealer: 1, ins: true };
    return makeGroupQuestion(pool[Math.floor(Math.random() * pool.length)]);
  }
  const teachDraw = (): Card => {
    if (teachShoe.current.length < 20) teachShoe.current = freshShoe();
    return teachShoe.current.pop() as Card;
  };
  function newTeachGame(step: string): TG {
    const q = makeTeachQuestion(step);
    return tNew(q.cards[0], q.cards[1], { r: q.dealer, s: 0 }, teachDraw(), q.ins);
  }
  function pickTeachStep(step: string) {
    setTeachStep(step);
    setTg(newTeachGame(step));
    setTeachScored(false);
    setReview(null);
    setHandSeen(false);
    setSetupOpen(false);
  }
  useEffect(() => {
    if (tab === "teach" && !tg) {
      setTg(newTeachGame(teachStep));
      setTeachScored(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, tg]);

  function scoreTeach(g: TG, seen: boolean) {
    if (teachScored) return;
    setTeachScored(true);
    const ok = g.allOk;
    setTeachProg((p) => {
      const cur = p[teachStep] ?? { n: 0, ok: 0, streak: 0 };
      const streak = ok ? cur.streak + 1 : 0;
      return { ...p, [teachStep]: { n: cur.n + 1, ok: cur.ok + (ok ? 1 : 0), streak } };
    });
    setHandSeen(seen);
  }
  function teachAnswer(a: Act | InsAct) {
    if (!tg || tg.stage !== "decide" || review) return;
    const seen = revealed;
    const ng = tApply(tg, a, teachDraw, stats.obo);
    if (ng.decisions.length > tg.decisions.length) {
      const last = ng.decisions[ng.decisions.length - 1];
      ng.decisions[ng.decisions.length - 1] = { ...last, seen };
    }
    const seenAny = ng.decisions.some((d) => d.seen);
    if (!seen) {
      // 倒數結束前就作答：停下來，先看這一步的講解
      setReview({ before: tg, after: ng });
      setRevealed(true);
      if (ng.stage === "done") scoreTeach(ng, seenAny);
      return;
    }
    setTg(ng);
    if (ng.stage === "done") scoreTeach(ng, seenAny);
  }
  function reviewContinue() {
    if (!review) return;
    setTg(review.after);
    setReview(null);
  }
  function teachNext() {
    setTg(newTeachGame(teachStep));
    setTeachScored(false);
    setReview(null);
    setHandSeen(false);
  }

  const dealerShown = dealer;

  const dTotal = dealerShown.length ? handTotal(dealerShown) : null;

  return (
    <MobileProviders dock={dockEl}>
    <div className="app-shell" style={{ color: ink, background: theme.bg.base, padding: "4px clamp(4px, 1.5vw, 16px) 8px" }}>
      <style>{CSS}</style>
      <header className="app-head">
      <h1 className="page-title">澳門 21 點基本策略練習</h1>
      </header>

      <nav className="tabbar" aria-label="練習分頁">
        {tabBtn("teach", "教學模式")}
        {tabBtn("play", "實戰練習")}
        {tabBtn("drill", "快速測驗")}
        {tabBtn("chart", "策略表")}
        {tabBtn("guide", "講解・規則")}
      </nav>

      <div className="stats" aria-label="練習紀錄">
        <span>籌碼 <b>{fmt(stats.chips)}</b></span>
        <span>正確率 <b>{stats.decisions ? acc + "%" : "—"}</b></span>
        <span>連對 <b>{stats.streak}</b><span className="stats-best">（最佳 {stats.best}）</span></span>
        <span>局數 <b>{stats.hands}</b></span>
      </div>

      <main className="app-main">
      {tab === "teach" && tg && (
        <div>
          {(() => {
            const p = teachProg[teachStep] ?? { n: 0, ok: 0, streak: 0 };
            const pct = Math.min(100, p.streak * 10);
            const stepName = teachStep === "all" ? "全部" : DRILL_NAMES[teachStep];
            return (
              <div className="setup-wrap">
                <div className="setup-bar">
                  <button type="button" className="setup-toggle" aria-expanded={setupOpen} onClick={() => setSetupOpen((o) => !o)}>
                    <span>設定 {setupOpen ? "▴" : "▾"}</span>
                    <b>{stepName}</b>
                    <span>連續 {p.streak}/10</span>
                    <span>{thinkSecs === 0 ? "不倒數" : thinkSecs + " 秒"}</span>
                  </button>
                  <button type="button" className="info-i" aria-label="什麼是軟牌／硬牌" onClick={() => setSoftOpen((o) => !o)}>ⓘ</button>
                </div>
                {softOpen && (
                  <div className="info-pop" role="dialog" aria-label="什麼是軟牌／硬牌">
                    <div style={{ fontWeight: 800, marginBottom: 4 }}>什麼是軟牌／硬牌？</div>
                    <p style={{ margin: "0 0 6px" }}>
                      <b>軟牌</b>：手上有一張 A，而且這張 A 可以算 11 點、不會爆牌。例如 A+6 是「軟 17」，這手牌可以當成 7 點，也可以當成 17 點。因為 A 可以隨時改算 1，所以軟牌再補一張也不會爆。
                    </p>
                    <p style={{ margin: 0 }}>
                      <b>硬牌</b>：手上沒有 A，或是 A 只能算 1 點。例如 A+6+9：如果 A 算 11 就是 26，爆了，所以 A 只能算 1，這是「硬 16」。
                    </p>
                  </div>
                )}
                {setupOpen && (
                  <div className="setup-panel" style={panel}>
                    <div style={{ fontWeight: 800, marginBottom: 6 }}>教學模式：先選要學哪一組</div>
                    <div className="step-row" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {TEACH_STEPS.map((g) => (
                        <button
                          key={g}
                          onClick={() => pickTeachStep(g)}
                          style={{ ...ghost, background: teachStep === g ? theme.fill.primary : "transparent", color: teachStep === g ? theme.text.onPrimary : ink }}
                        >
                          {g === "all" ? "全部" : DRILL_NAMES[g]}
                        </button>
                      ))}
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: sub, flexWrap: "wrap", gap: 4 }}>
                        <span>這一組：打了 {p.n} 手，全對 {p.ok} 手</span>
                        <span>連續全對 {p.streak} / 10</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 6, background: theme.fill.secondary, marginTop: 4, overflow: "hidden" }}>
                        <div style={{ width: pct + "%", height: "100%", background: "#2faa4f" }} />
                      </div>
                      <div style={{ fontSize: 12, color: sub, marginTop: 4 }}>一手牌裡每一個決定都答對，才算這手全對。連續 10 手全對，進度條就滿了。教學模式不計入正確率。</div>
                      {p.streak >= 10 && teachStep !== "all" && (
                        <button onClick={() => startGroupDrill(teachStep)} style={{ ...primary, marginTop: 8 }}>
                          這組練熟了 → 去快速測驗考這組
                        </button>
                      )}
                      {p.streak >= 10 && teachStep === "all" && (
                        <button
                          onClick={() => {
                            clearGroupDrill();
                            setTab("drill");
                          }}
                          style={{ ...primary, marginTop: 8 }}
                        >
                          練熟了 → 去快速測驗考綜合
                        </button>
                      )}
                    </div>
                    <div className="think-row" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>思考時間</span>
                      {[3, 5, 8, 0].map((v) => (
                        <button
                          key={v}
                          onClick={() => setThinkSecs(v)}
                          style={{ ...ghost, padding: "6px 10px", background: thinkSecs === v ? theme.fill.primary : "transparent", color: thinkSecs === v ? theme.text.onPrimary : ink }}
                        >
                          {v === 0 ? "不倒數＝立刻顯示" : v + " 秒"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
          {tg.stage === "decide" && !review && !revealed && (
            <div className="count-row">
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  color: ink,
                  flex: "none",
                  background: "conic-gradient(#d4a62a " + (thinkSecs ? (thinkLeft / thinkSecs) * 360 : 0) + "deg, " + theme.fill.secondary + " 0deg)",
                }}
              >
                <div style={{ width: 28, height: 28, borderRadius: "50%", background: theme.bg.base, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>{thinkLeft}</div>
              </div>
              <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 13 }}>先想想… {thinkLeft}</div>
                <div style={{ height: 6, borderRadius: 4, background: theme.fill.secondary, marginTop: 3, overflow: "hidden" }}>
                  <div style={{ width: (thinkSecs ? (thinkLeft / thinkSecs) * 100 : 0) + "%", height: "100%", background: "#d4a62a", transition: "width 1s linear" }} />
                </div>
              </div>
              <button onClick={() => setRevealed(true)} style={{ ...ghost, padding: "4px 8px", minHeight: 32 }}>
                直接看答案
              </button>
            </div>
          )}

          <div className="felt" style={{ background: "radial-gradient(ellipse at 50% 0%, #2a8a58 0%, #1b5e3a 55%, #12432a 100%)", border: "6px solid #5a3a22", borderRadius: 22, padding: "14px 10px", color: "#fff6dc" }}>
            <div style={{ textAlign: "center", fontSize: 12, letterSpacing: 2, opacity: 0.85 }}>莊家</div>
            <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 6 }}>
              {tg.dealerCards.map((c, i) => (
                <CardView key={"d" + i + "-" + c.r + "-" + c.s} c={c} />
              ))}
              {tg.stage !== "done" && <CardView hidden />}
            </div>
            <div className="felt-split" style={{ borderTop: "1px dashed rgba(255,246,220,.35)", margin: "6px 0" }} />
            <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              {tg.hands.map((h, i) => {
                const isActive = tg.stage === "decide" && !tg.insPending && i === tg.active;
                return (
                  <div key={i} className="hand-box" style={{ padding: 4, borderRadius: 12, border: isActive ? "2px solid #ffd45a" : "2px solid transparent", background: isActive ? "rgba(255,212,90,.14)" : "transparent", textAlign: "center" }}>
                    {tg.hands.length > 1 && (
                      <div style={{ fontSize: 12, marginBottom: 4 }}>
                        第 {i + 1} 手{isActive ? "（現在打這手）" : ""}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 5, justifyContent: "center" }}>
                      {h.cards.map((c, j) => (
                        <CardView key={j + "-" + c.r + "-" + c.s} c={c} small={tg.hands.length > 2} />
                      ))}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                      {handDesc(h.cards)}
                      {handTotal(h.cards).soft && h.cards.length >= 2 && (
                        <span
                          title="軟牌：有一張 A 可以算 11 點而不爆牌，再補一張也不會爆。點 ⓘ 看「什麼是軟牌／硬牌」。"
                          style={{ marginLeft: 6, background: "#ffe066", color: "#222", borderRadius: 8, padding: "1px 7px", fontSize: 12, cursor: "help" }}
                        >
                          軟
                        </span>
                      )}
                    </div>
                    {tg.stage === "done" && h.status && <div style={{ fontSize: 13, marginTop: 2 }}>{h.status}</div>}
                  </div>
                );
              })}
            </div>
            {tg.insPending && <div style={{ textAlign: "center", fontWeight: 700, marginTop: 6 }}>莊家問：要不要保險？</div>}
          </div>

          {(tg.note || tg.lastFb) && (
            <div style={{ ...panel, marginTop: 10 }}>
              {tg.lastFb && (
                <div style={{ fontWeight: 800, color: tg.lastFb.ok ? theme.text.success : theme.text.danger }}>
                  {tg.lastFb.ok ? "✅ 上一步答對：" + tg.lastFb.chosen : "❌ 上一步你選了「" + tg.lastFb.chosen + "」，應該是「" + tg.lastFb.correct + "」。接下來照你選的動作繼續。"}
                </div>
              )}
              {tg.note && <div style={{ marginTop: 4 }}>{tg.note}</div>}
            </div>
          )}

          {tg.stage === "decide" && !review && !revealed && (
            <div style={{ fontSize: 13, color: sub, marginTop: 4 }}>
              {tg.decisions.length > 0 && !tg.insPending ? "下一步：" : ""}
              先自己想一想，可以直接點答案；倒數結束才會顯示建議。
              {tg.hands.length > 1 ? "現在是第 " + (tg.active + 1) + " 手。" : ""}
            </div>
          )}
          {tg.stage === "decide" && !review && revealed && tg.hands.length > 1 && (
            <div style={{ fontSize: 13, color: sub, marginTop: 4 }}>現在是第 {tg.active + 1} 手。建議和講解在下面。選一個答案繼續。</div>
          )}
          {tg.stage === "decide" && !review && (
            <ActionSlot>
            <div className="dock-actions" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(() => {
                  if (tg.insPending) {
                    return (
                      <>
                        {actionBtn("不買保險", "noinsurance", () => teachAnswer("IN"), "#2e7d32", revealed && !review)}
                        {actionBtn("買保險", "insurance", () => teachAnswer("IY"), "#7b4bb3")}
                      </>
                    );
                  }
                  const lg = tLegal(tg);
                  const h = tg.hands[tg.active];
                  const rec = advise(h.cards, tg.dealerUp.r, lg, h.fromSplit, stats.obo).action;
                  return (
                    <>
                      {actionBtn("要牌", "hit", () => teachAnswer("H"), "#c62828", rec === "H" && revealed && !review)}
                      {actionBtn("停牌", "stand", () => teachAnswer("S"), "#b8900f", rec === "S" && revealed && !review)}
                      {lg.dbl && actionBtn("加倍", "double", () => teachAnswer("D"), "#2f5fc4", rec === "D" && revealed && !review)}
                      {lg.split && actionBtn("分牌", "split", () => teachAnswer("P"), "#238a3f", rec === "P" && revealed && !review)}
                      {lg.surr && actionBtn("投降", "surrender", () => teachAnswer("R"), "#555", rec === "R" && revealed && !review)}
                    </>
                  );
                })()}
            </div>
            </ActionSlot>
          )}

          {review && (
            <div className="scroll-target" style={{ ...panel, marginTop: 10, borderWidth: 2, borderColor: review.after.lastFb && review.after.lastFb.ok ? theme.text.success : theme.text.danger }}>
              {review.after.lastFb && (
                <div style={{ fontWeight: 800, fontSize: 17, color: review.after.lastFb.ok ? theme.text.success : theme.text.danger }}>
                  {review.after.lastFb.ok ? "✅ 答對了！你選了「" + review.after.lastFb.chosen + "」" : "❌ 你選了「" + review.after.lastFb.chosen + "」，應該是「" + review.after.lastFb.correct + "」"}
                </div>
              )}
              <div style={{ fontSize: 13, color: sub, marginTop: 2 }}>你在建議出現前就作答了。</div>
              {review.after.note && <div style={{ marginTop: 4 }}>{review.after.note}</div>}
            </div>
          )}
          {review &&
            (review.before.insPending
              ? teachPanel({ cards: review.before.hands[0].cards, dealer: review.before.dealerUp.r, ins: true }, "這一步的講解")
              : teachPanel(
                  { cards: review.before.hands[review.before.active].cards, dealer: review.before.dealerUp.r, ins: false },
                  "這一步的講解",
                ))}
          {review && review.after.stage !== "done" && (
            <ActionSlot>
            <div style={{ marginTop: 10 }}>
              <button onClick={reviewContinue} style={{ ...primary, minHeight: 48, width: "100%" }}>
                繼續
              </button>
            </div>
            </ActionSlot>
          )}

          {tg.stage === "decide" &&
            !review &&
            revealed &&
            (tg.insPending
              ? teachPanel({ cards: tg.hands[0].cards, dealer: tg.dealerUp.r, ins: true }, "答案")
              : teachPanel({ cards: tg.hands[tg.active].cards, dealer: tg.dealerUp.r, ins: false }, tg.hands.length > 1 ? "第 " + (tg.active + 1) + " 手的建議" : "建議"))}

          {(() => {
            const endG = review && review.after.stage === "done" ? review.after : tg;
            return (
          <>{((endG.stage === "done" && !review) || (review !== null && review.after.stage === "done")) && (
            <div className="scroll-target" style={{ ...panel, marginTop: 10 }}>
              <div style={{ fontWeight: 800, fontSize: 17 }}>這手牌結束</div>
              <div style={{ marginTop: 4 }}>{endG.summary}</div>
              <div style={{ marginTop: 8, fontWeight: 800, color: endG.allOk ? theme.text.success : theme.text.danger }}>
                {endG.allOk ? "✅ 這手每一個決定都答對了！" : "❌ 這手有答錯的決定，不算全對。"}
              </div>
              {endG.decisions.length > 0 && (
                <ul style={{ margin: "6px 0 0", paddingLeft: 20, fontSize: 13, lineHeight: 1.7 }}>
                  {endG.decisions.map((d, i) => (
                    <li key={i}>
                      {d.ok ? "✅" : "❌"} {d.which ? d.which + "・" : ""}
                      {d.hand} vs 莊家 {d.dealer}：你選「{d.chosen}」{d.ok ? "" : "，正確是「" + d.correct + "」"}
                      {d.seen ? <span style={{ marginLeft: 6, fontSize: 12, color: sub }}>（看過建議）</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              {handSeen && <div style={{ fontSize: 13, color: sub, marginTop: 4 }}>這手有在建議出現後才作答的決定，標為「看過建議」；仍計入連續全對。</div>}
              {endG.decisions.length === 0 && <div style={{ fontSize: 13, color: sub, marginTop: 4 }}>這手一開始就是黑傑克，不用做決定。</div>}
              <ActionSlot>
              <button onClick={teachNext} style={{ ...primary, marginTop: 10, minHeight: 48 }}>
                下一題
              </button>
              </ActionSlot>
            </div>
          )}</>
            );
          })()}

        </div>
      )}

      {tab === "play" && (
        <div className={assist && (phase === "decide" || phase === "insurance") ? "play-split" : "play-stack"}>
          <div className="assist-toggle" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <button
              onClick={() => setAssist(!assist)}
              style={{
                ...ghost,
                background: assist ? "#ffe066" : "transparent",
                color: assist ? "#222" : ink,
                borderColor: assist ? "#d4a62a" : theme.border.default,
              }}
            >
              🧭 輔助策略：{assist ? "開" : "關"}
            </button>
            <span style={{ fontSize: 12, color: sub }}>{assist ? "會直接顯示建議動作和迷你策略表；這些決定不計入正確率。" : "打開後會顯示建議動作和迷你策略表。"}</span>
          </div>
          <div className="felt" style={{ background: "radial-gradient(ellipse at 50% 0%, #2a8a58 0%, #1b5e3a 55%, #12432a 100%)", border: "6px solid #5a3a22", borderRadius: 22, padding: "14px 10px", minHeight: 300, color: "#fff6dc" }}>
            <div style={{ textAlign: "center", fontSize: 12, letterSpacing: 2, opacity: 0.85 }}>莊家 DEALER</div>
            <div className="dealer-row" style={{ display: "flex", justifyContent: "center", gap: 6, minHeight: 72, marginTop: 6, alignItems: "center" }}>
              {dealerShown.length === 0 ? (
                <span style={{ opacity: 0.7, fontSize: 13 }}>下注後發牌</span>
              ) : (
                dealerShown.map((c, i) => <CardView key={i} c={c} />)
              )}
              {dealerShown.length === 1 && phase !== "bet" && !(phase === "settle" && hands.length > 0 && hands.every((h) => h.surrendered)) && <CardView hidden />}
            </div>
            <div style={{ textAlign: "center", fontSize: 13, marginTop: 4, minHeight: 18 }}>
              {dealerShown.length === 1 && phase !== "bet" ? "明牌 " + rankLabel(dealerShown[0].r) + "（第二張等大家打完才發）" : dTotal && dealerShown.length > 1 ? "莊家 " + dTotal.total + (dTotal.soft && dTotal.total < 21 ? "（軟）" : "") + (dealerShown.length === 2 && dTotal.total === 21 ? "・黑傑克" : "") : ""}
            </div>

            <div className="felt-split" style={{ borderTop: "1px dashed rgba(255,246,220,.35)", margin: "6px 0" }} />

            <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              {hands.map((h, i) => {
                const isActive = phase === "decide" && i === active;
                return (
                  <div key={i} className="hand-box" style={{ padding: 4, borderRadius: 12, border: isActive ? "2px solid #ffd45a" : "2px solid transparent", background: isActive ? "rgba(255,212,90,.12)" : "transparent", textAlign: "center" }}>
                    {hands.length > 1 && <div style={{ fontSize: 12, marginBottom: 4 }}>第 {i + 1} 手</div>}
                    <div style={{ display: "flex", gap: 5, justifyContent: "center" }}>
                      {h.cards.map((c, j) => (
                        <CardView key={j} c={c} small={hands.length > 2} />
                      ))}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                      {handDesc(h.cards)}
                      {isBJ(h.cards, h.fromSplit) ? "・黑傑克" : ""}
                    </div>
                    <div style={{ marginTop: 4, display: "flex", justifyContent: "center", gap: 6 }}>
                      <ChipStack amount={h.bet} color={h.doubled ? "#2f6fd6" : undefined} />
                      {h.doubled && <span style={{ fontSize: 12 }}>加倍</span>}
                    </div>
                    {h.result && <div style={{ fontSize: 13, marginTop: 4, color: (h.net ?? 0) > 0 ? "#9dffb0" : (h.net ?? 0) < 0 ? "#ffb3b3" : "#fff6dc", fontWeight: 700 }}>{h.result}</div>}
                  </div>
                );
              })}
            </div>
            {phase === "bet" && hands.length === 0 && <div style={{ textAlign: "center", opacity: 0.8, fontSize: 14, padding: "20px 0" }}>選好注碼，按「發牌」開始</div>}
          </div>

          <div className="play-rest" style={{ marginTop: 10 }}>
            {(phase === "bet" || phase === "settle") && (
              <ActionSlot>
              <div className="dock-actions" style={{ ...panel, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ color: sub, fontSize: 13 }}>注碼</span>
                {[50, 100, 200, 500].map((b) => (
                  <button key={b} onClick={() => setBet(b)} style={{ ...ghost, minHeight: 44, background: bet === b ? theme.fill.secondary : "transparent", borderColor: bet === b ? theme.fill.primary : theme.border.default }}>
                    {b}
                  </button>
                ))}
                <button onClick={deal} style={{ ...primary, minHeight: 44 }}>
                  {phase === "settle" ? "下一局" : "發牌"}
                </button>
              </div>
              </ActionSlot>
            )}
            {(phase === "bet" || phase === "settle") && (
              <label className="check-line" style={{ fontSize: 13, color: sub, marginTop: 8 }}>
                <input type="checkbox" checked={showGesture} onChange={() => setShowGesture(!showGesture)} />
                <span>按鈕顯示手勢動畫</span>
              </label>
            )}
            {phase === "settle" && msg && (
              <div style={{ ...panel, marginTop: 8, fontWeight: 700, animation: "bjPop .25s ease-out" }}>{msg}</div>
            )}
            {phase === "bet" && msg && <div style={{ ...panel, marginTop: 8 }}>{msg}</div>}

            {phase === "insurance" && (
              <div style={{ fontWeight: 800, marginBottom: 8 }}>莊家明牌是 A，問你要不要買保險？</div>
            )}
            {phase === "insurance" && (
              <ActionSlot>
              <div className="dock-actions" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {actionBtn("不買保險", "noinsurance", () => chooseInsurance(false), "#2e7d32", assist)}
                {actionBtn("買保險", "insurance", () => chooseInsurance(true), "#7b4bb3")}
              </div>
              </ActionSlot>
            )}

            {phase === "decide" && legal && up && (
              <div style={{ fontWeight: 800, margin: "8px 0 4px" }}>
                {hands.length > 1 ? "第 " + (active + 1) + " 手：" : ""}
                {handDesc(hands[active].cards)} vs 莊家 {dName(up.r)}，你要怎麼做？
              </div>
            )}
            {phase === "decide" && legal && up && (
              <ActionSlot>
              <div>
                <button className="dock-hint" onClick={showHint} style={{ ...ghost, minHeight: 32, width: "100%", marginBottom: 4 }}>
                  💡 提示（看策略表）
                </button>
                <div className="dock-actions" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {actionBtn("要牌", "hit", () => choose("H"), "#c62828", assistRec === "H")}
                  {actionBtn("停牌", "stand", () => choose("S"), "#b8900f", assistRec === "S")}
                  {legal.dbl && actionBtn("加倍", "double", () => choose("D"), "#2f5fc4", assistRec === "D")}
                  {legal.split && actionBtn("分牌", "split", () => choose("P"), "#238a3f", assistRec === "P")}
                  {legal.surr && actionBtn("投降", "surrender", () => choose("R"), "#555", assistRec === "R")}
                </div>
              </div>
              </ActionSlot>
            )}


            {assist && up && (phase === "decide" || phase === "insurance") && assistInfo}
            {phase === "feedback" && fb && feedbackBox(fb, continueAfterFeedback, "繼續")}
            {phase === "dealer" && <div style={{ ...panel, textAlign: "center", color: sub }}>莊家翻開第二張並補牌中…</div>}
          </div>
        </div>
      )}

      {tab === "drill" && dq && (
        <div>
          <div className="drill-meta" style={{ color: sub }}>
            <span style={{ color: ink, fontWeight: 800 }}>本輪快測：{drillOk} / {drillCount}</span>
            {drillGroup ? (
              <span>
                只練{DRILL_NAMES[drillGroup]}
                <button onClick={clearGroupDrill} style={{ ...ghost, marginLeft: 6, padding: "2px 6px" }}>
                  改回綜合
                </button>
              </span>
            ) : (
              <span>偏重軟牌、對子、硬 12–16，以及投降的情況</span>
            )}
          </div>
          <div className="felt felt-drill" style={{ background: "radial-gradient(ellipse at 50% 0%, #2a8a58 0%, #1b5e3a 55%, #12432a 100%)", border: "6px solid #5a3a22", borderRadius: 22, padding: "8px 8px", color: "#fff6dc" }}>
            <div style={{ textAlign: "center", fontSize: 11, letterSpacing: 1, opacity: 0.85 }}>莊家明牌</div>
            <div style={{ display: "flex", justifyContent: "center", marginTop: 2 }}>
              <CardView c={{ r: dq.dealer, s: 0 }} />
            </div>
            <div className="felt-split" style={{ borderTop: "1px dashed rgba(255,246,220,.35)", margin: "4px 0" }} />
            <div style={{ textAlign: "center", fontSize: 11, letterSpacing: 1, opacity: 0.85 }}>你的牌</div>
            <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 2 }}>
              {dq.cards.map((c, i) => (
                <CardView key={dq.cards.map((x) => x.r).join("") + "-" + i + "-" + drillCount} c={c} />
              ))}
            </div>
            <div style={{ textAlign: "center", fontWeight: 700, marginTop: 6 }}>{dq.ins ? "莊家問：要不要保險？" : handDesc(dq.cards)}</div>
          </div>
          {!dfb && (
            <ActionSlot>
            <div>
              {!drillHint && (
                <button className="dock-hint" onClick={() => setDrillHint(true)} style={{ ...ghost, minHeight: 36, width: "100%", marginBottom: 4 }}>
                  💡 提示（看答案、策略表和口訣）
                </button>
              )}
              <div className="dock-actions" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {dq.ins ? (
                  <>
                    {actionBtn("不買保險", "noinsurance", () => drillAnswer("IN"), "#2e7d32")}
                    {actionBtn("買保險", "insurance", () => drillAnswer("IY"), "#7b4bb3")}
                  </>
                ) : (
                  <>
                    {actionBtn("要牌", "hit", () => drillAnswer("H"), "#c62828")}
                    {actionBtn("停牌", "stand", () => drillAnswer("S"), "#b8900f")}
                    {actionBtn("加倍", "double", () => drillAnswer("D"), "#2f5fc4")}
                    {isPairCards(dq.cards) && actionBtn("分牌", "split", () => drillAnswer("P"), "#238a3f")}
                    {val(dq.dealer) !== 11 && actionBtn("投降", "surrender", () => drillAnswer("R"), "#555")}
                  </>
                )}
              </div>
            </div>
            </ActionSlot>
          )}
          {!dfb && drillHint && (
            <>
              {teachPanel(dq, "提示")}
              <div style={{ fontSize: 11, color: sub, marginTop: 2, lineHeight: 1.2 }}>用了提示，這一題算「輔助」，不計入正確率。</div>
            </>
          )}
          {dfb &&
            feedbackBox(
              dfb,
              () => {
                setDfb(null);
                newDrill();
              },
              "下一題",
            )}
        </div>
      )}

      {tab === "chart" && (
        <div style={panel} ref={chartTop}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ fontWeight: 800, fontSize: 17 }}>澳門基本策略表</div>
            {hint && (
              <button onClick={() => setHint(null)} style={ghost}>
                取消標示
              </button>
            )}
          </div>
          {hint && hint.table && (
            <div style={{ margin: "6px 0", color: ink }}>
              粉紅色閃爍的格子就是目前這手牌對應的決策。
              {phase === "decide" && (
                <button onClick={() => setTab("play")} style={{ ...ghost, marginLeft: 8 }}>
                  回到牌局
                </button>
              )}
            </div>
          )}
          {hint && !hint.table && <div style={{ margin: "6px 0" }}>莊家 A 問保險：永遠不買保險（表上沒有保險格）。</div>}
          <div style={{ color: sub, fontSize: 13, margin: "4px 0 8px" }}>來源：Wizard of Macau「Macau Basic Strategy (except Galaxy casinos)」。左右滑動可看完整表格。</div>
          <div className="how-to-read" style={{ border: "1px solid " + theme.border.default, borderRadius: 10, padding: "8px 10px", marginBottom: 8, lineHeight: 1.7 }}>
            <div style={{ fontWeight: 800 }}>怎麼看這張表</div>
            <div>左邊直排「你的牌 ↓」是你手上的牌，由上往下找；上面橫排「莊家明牌 →」是莊家翻開的那張牌，由左往右找。兩個交叉的格子就是答案。</div>
            <div style={{ fontWeight: 700 }}>例：你 16、莊家明牌 10 → 找 16 那一列、10 那一欄 → 「降」＝投降。</div>
            <div style={{ fontSize: 13, color: sub }}>點一下或滑鼠移到任何一格，下面會顯示完整意思。</div>
            <div className="cell-readout" style={{ marginTop: 4, minHeight: 22, color: cellInfo ? ink : sub }}>{cellInfo ?? "（尚未選格子）"}</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 13, marginBottom: 8 }}>
            {[
              ["H", "要＝要牌"],
              ["S", "停＝停牌"],
              ["D", "倍＝加倍"],
              ["X", "倍/停"],
              ["P", "分＝分牌"],
              ["R", "降＝投降"],
            ].map(([c, t]) => {
              const cc = cellColor(c);
              return (
                <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ background: cc.bg, color: cc.fg, fontWeight: 800, padding: "1px 6px", borderRadius: 4 }}>{cc.label}</span>
                  {t.indexOf("＝") >= 0 ? t.split("＝")[1] : "加倍，不能加倍就停牌"}
                </span>
              );
            })}
          </div>
          {chartTable(
            "硬牌（沒有 A，或 A 只能算 1）",
            "hard",
            [
              { label: "5–8", key: 8, code: HARD[8] },
              ...[9, 10, 11, 12, 13, 14, 15, 16].map((t) => ({ label: String(t), key: t, code: HARD[t] })),
              { label: "17–21", key: 17, code: HARD[17] },
            ],
          )}
          {chartTable(
            "軟牌（有 A 算 11）",
            "soft",
            [
              { label: "A,2（軟 13）", key: 13, code: SOFT[13] },
              { label: "A,3（軟 14）", key: 14, code: SOFT[14] },
              { label: "A,4（軟 15）", key: 15, code: SOFT[15] },
              { label: "A,5（軟 16）", key: 16, code: SOFT[16] },
              { label: "A,6（軟 17）", key: 17, code: SOFT[17] },
              { label: "A,7（軟 18）", key: 18, code: SOFT[18] },
              { label: "A,8–A,10（軟 19–21）", key: 19, code: SOFT[19] },
            ],
          )}
          {chartTable(
            "對子",
            "pair",
            [
              { label: "2,2", key: 2, code: PAIRS[2] },
              { label: "3,3", key: 3, code: PAIRS[3] },
              { label: "4,4", key: 4, code: PAIRS[4] },
              { label: "5,5", key: 5, code: PAIRS[5] },
              { label: "6,6", key: 6, code: PAIRS[6] },
              { label: "7,7", key: 7, code: PAIRS[7] },
              { label: "8,8", key: 8, code: PAIRS[8] },
              { label: "9,9", key: 9, code: PAIRS[9] },
              { label: "10,10", key: 10, code: PAIRS[10] },
              { label: "A,A", key: 11, code: PAIRS[11] },
            ],
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 13 }}>
            {[
              ["H", "要＝要牌（H）"],
              ["S", "停＝停牌（S）"],
              ["D", "倍＝加倍，不能加倍就要牌（D）"],
              ["X", "倍/停＝加倍，不能加倍就停牌（D/S）"],
              ["P", "分＝分牌（P）"],
              ["R", "降＝投降，不能投降就要牌（Rh）"],
            ].map(([c, t]) => {
              const cc = cellColor(c);
              return (
                <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span style={{ background: cc.bg, color: cc.fg, fontWeight: 800, padding: "2px 6px", borderRadius: 4, border: "1px solid " + theme.border.default }}>{cc.label}</span>
                  {t}
                </span>
              );
            })}
          </div>
          {!stats.obo && <div style={{ marginTop: 8, fontSize: 13, color: sub }}>你目前設定「莊家黑傑克時加倍的額外注也輸」：硬 11 對莊家 10 改成要牌。</div>}
        </div>
      )}

      {tab === "chart" && (
        <div style={{ ...panel, marginTop: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>怎麼背比較好背</div>
          <div style={{ color: sub, fontSize: 13, margin: "4px 0 10px", lineHeight: 1.6 }}>
            照下面 6 個步驟依序背，一次只背一組。點一下（或滑鼠移到）任一條口訣，上面的策略表會用粉紅色框標出它涵蓋的格子；再點一次取消。每一條都已逐格對照澳門策略表核對過。按「背這組」會進入快速測驗，只出這一組的題目。
          </div>
          {(memoSel || memoHover) && <div style={{ fontSize: 13, marginBottom: 8 }}>粉紅色框＝目前選的口訣涵蓋的格子。</div>}
          {MEMO.map((st) => (
            <div key={st.n} style={{ borderTop: "1px solid " + theme.border.default, padding: "10px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>
                  第 {st.n} 步：{st.title}
                </div>
                <button onClick={() => startGroupDrill(st.drill)} style={primary}>
                  背這組
                </button>
              </div>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {st.items.map((it) => (
                  <li key={it.id} {...memoProps(it.id)} style={memoStyle(it.id)}>
                    {it.text}
                  </li>
                ))}
              </ul>
              {st.note && <div style={{ color: sub, fontSize: 13, marginTop: 4 }}>{st.note}</div>}
            </div>
          ))}
          <div style={{ borderTop: "1px solid " + theme.border.default, paddingTop: 10 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>最常踩的陷阱</div>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {TRAPS.map((it) => (
                <li key={it.id} {...memoProps(it.id)} style={memoStyle(it.id)}>
                  {it.text}
                </li>
              ))}
            </ul>
          </div>
          <div style={{ borderTop: "1px solid " + theme.border.default, paddingTop: 10, marginTop: 10 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>分組記憶的小技巧</div>
            <ul style={{ margin: "6px 0 0", paddingLeft: 20, lineHeight: 1.75 }}>
              <li>先看顏色區塊：表上同一種顏色通常連成一片，記「區塊的邊界在哪一欄」比一格一格背快。</li>
              <li>硬牌先記兩端（17+ 停、8 以下要），中間 12–16 用「莊家 2–6 / 7 以上」一刀切，再補例外。</li>
              <li>對子按欄位分組：2,2 和 3,3 的分牌範圍完全一樣；7,7 也是分到 7，只多了對 10 投降。</li>
              <li>軟牌加倍像階梯：A,2–A,3 只對 5–6，A,4–A,5 擴大到 4–6，A,6 再擴大到 3–6，愈接近 18 愈敢加倍。</li>
              <li>投降只有 6 格，而且全部對莊家 9 或 10，最後一次記完就好。</li>
              <li>保險不在表上：永遠不買。</li>
            </ul>
          </div>
        </div>
      )}

      {tab === "guide" && (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 6 }}>澳門 21 點規則</div>
            <p style={{ margin: "0 0 8px", lineHeight: 1.7 }}>6 副牌・莊家軟 17 停牌・可提早投降（莊家 A 除外）・莊家無暗牌・依 Wizard of Macau 澳門基本策略表</p>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75 }}>
              <li>5 或 6 副牌，使用連續洗牌機（所以不能算牌）。</li>
              <li>莊家軟 17 停牌（A+6 不再補牌）。</li>
              <li>前兩張任何點數都能加倍，分牌後也能加倍。</li>
              <li>最多分成 4 手；A 只能分一次，分 A 後每手只補一張。分牌後湊成的 21 不算黑傑克，只賠 1:1。</li>
              <li>可以「提早投降」，但莊家明牌是 A 時不行。投降拿回一半賭注。</li>
              <li>莊家沒有暗牌：發牌時莊家只有一張明牌，等所有玩家打完才補第二張。</li>
              <li>黑傑克賠 3:2。莊家明牌 A 時會問要不要保險，保險中了賠 2:1。</li>
              <li>照基本策略打，莊家優勢約 0.15%（5 副）到 0.16%（6 副）。</li>
            </ul>
          </div>

          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 6 }}>莊家黑傑克時，加倍、分牌的錢怎麼算？</div>
            <p style={{ margin: "0 0 6px", lineHeight: 1.7 }}>
              本遊戲預設採用 Wizard of Macau 對「標準澳門規則（銀河除外）」的說明：加倍是安全的，莊家補成黑傑克時只輸原本的注，加倍多押的錢會退回；分牌的額外注在標準規則下也不會被沒收（銀河的規則才會沒收分牌的注）。所以策略表上 11 對 10 是加倍。
            </p>
            <p style={{ margin: "0 0 6px", lineHeight: 1.7 }}>各家處理方式可能不同，坐下前先問荷官：「莊家補到黑傑克的話，我加倍或分牌的錢是全部輸，還是只輸本金？」如果答案是加倍的錢也會輸，打開下面的開關，遊戲會把 11 對 10 改成要牌。</p>
            <label className="check-line">
              <input type="checkbox" checked={!stats.obo} onChange={() => setStats((s) => ({ ...s, obo: !s.obo }))} />
              <span>這桌莊家黑傑克時，加倍的額外注也會輸（11 對 10 改成要牌）</span>
            </label>
          </div>

          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 6 }}>什麼是軟牌／硬牌？</div>
            <p style={{ margin: "0 0 6px", lineHeight: 1.75 }}><b>軟牌</b>：手上有一張 A，而且這張 A 可以算 11 點、不會爆牌。例如 A+6 是「軟 17」，這手牌可以當成 7 點，也可以當成 17 點。因為 A 可以隨時改算 1，所以軟牌再補一張也不會爆。</p>
            <p style={{ margin: 0, lineHeight: 1.75 }}><b>硬牌</b>：手上沒有 A，或是 A 只能算 1 點。例如 A+6+9：如果 A 算 11 就是 26，爆了，所以 A 只能算 1，這是「硬 16」。</p>
          </div>

          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 6 }}>怎麼看策略表</div>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75 }}>
              <li>左邊找你的牌（硬牌、軟牌、對子三張表），上面找莊家明牌，交叉的格子就是答案。</li>
              <li>有對子而且還能分牌時，先看「對子」表；不能分時，就當一般點數看硬牌或軟牌表。</li>
              <li>「倍」和「倍/停」在不能加倍時（例如已經補過牌）分別改成要牌和停牌；「降」在不能投降時改成要牌。</li>
              <li>遊戲中按「💡 提示」，策略表會用粉紅色框標出目前這手牌的格子。</li>
            </ul>
          </div>

          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 6 }}>記憶口訣</div>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75 }}>
              <li>莊家 2–6 是「爆牌牌」：硬 13–16 就停牌，讓莊家自己爆；12 對 4–6 也停牌。</li>
              <li>莊家 7 以上，當成他手上有 17：你不到 17 就要拚，硬 12–16 要牌。</li>
              <li>A,A 和 8,8 永遠分（8,8 對 10 改投降）；10,10 和 5,5 永遠不分。</li>
              <li>軟牌要牌不會爆，可以放心補；軟 18 對 3–6 能加倍就加倍。</li>
              <li>澳門投降很常見：硬 16 對 9、10，硬 15 對 10，7,7 和 8,8 對 10，都投降。</li>
              <li>澳門莊家沒有暗牌：11 對 A 不加倍，只要牌。</li>
              <li>永遠不買保險。</li>
              <li>贏了之後，要自己把本金和彩金一起收回來，不然下一局會被當成繼續下注。</li>
            </ul>
          </div>

          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 4 }}>手勢與暗號</div>
            <p style={{ margin: "0 0 10px", color: sub, lineHeight: 1.7 }}>澳門的牌從牌靴發出、面朝上，玩家不能碰牌，荷官和監視器都靠手勢判斷你的決定，所以手勢要做得清楚。</p>
            <div className="guide-gestures" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
              {(["hit", "stand", "double", "split", "surrender", "insurance", "noinsurance"] as GestureKind[]).map((g) => (
                <div key={g} style={{ border: "1px solid " + theme.border.default, borderRadius: 12, padding: 10 }}>
                  <GestureAnim kind={g} width="100%" />
                  <div style={{ fontWeight: 800, marginTop: 6 }}>{GESTURE_TEXT[g].title}</div>
                  <div style={{ fontSize: 13, color: sub, lineHeight: 1.6 }}>{GESTURE_TEXT[g].text}</div>
                </div>
              ))}
            </div>
            <div style={{ fontWeight: 800, marginTop: 12 }}>禮儀</div>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75 }}>
              <li>手勢做清楚、做完整，讓荷官和監視器都看得懂。</li>
              <li>下注後不要再碰賭注。</li>
              <li>不要碰牌。</li>
              <li>贏了之後自己把彩金和本金收回來。</li>
            </ul>
          </div>

          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 17, marginBottom: 6 }}>練習紀錄</div>
            <div style={{ marginBottom: 6 }}>
              共回答 {stats.decisions} 次，答對 {stats.correct} 次，正確率 {stats.decisions ? acc + "%" : "—"}，最佳連續答對 {stats.best} 次。
            </div>
            {stats.mistakes.length > 0 && (
              <div>
                <div style={{ fontWeight: 700, margin: "6px 0" }}>最近的錯誤</div>
                <div className="chart-fit">
                  <table className="mistakes" style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
                    <thead>
                      <tr>
                        {["模式", "你的牌", "莊家", "你選", "正確"].map((h) => (
                          <th key={h} style={{ textAlign: "left", padding: "4px 6px", color: sub, borderBottom: "1px solid " + theme.border.default }}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {stats.mistakes.map((m, i) => (
                        <tr key={i}>
                          <td data-label="模式" style={{ padding: "4px 6px" }}>{m.mode}</td>
                          <td data-label="你的牌" style={{ padding: "4px 6px" }}>{m.hand}</td>
                          <td data-label="莊家" style={{ padding: "4px 6px" }}>{m.dealer}</td>
                          <td data-label="你選" style={{ padding: "4px 6px", color: theme.text.danger }}>{m.chosen}</td>
                          <td data-label="正確" style={{ padding: "4px 6px", color: theme.text.success }}>{m.correct}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              <button onClick={() => setStats((s) => ({ ...s, chips: START_CHIPS }))} style={ghost}>
                重設籌碼（10,000）
              </button>
              <button
                onClick={() => {
                  if (window.confirm("要清除所有練習紀錄嗎？")) setStats((s) => ({ ...emptyStats(), chips: s.chips, obo: s.obo }));
                }}
                style={ghost}
              >
                清除練習紀錄
              </button>
            </div>
            <div style={{ color: sub, fontSize: 12, marginTop: 8 }}>籌碼和紀錄會存在這台裝置的瀏覽器裡。</div>
          </div>
        </div>
      )}
      </main>
      <div className="action-dock" ref={setDockEl} />
    </div>
    </MobileProviders>
  );
}
