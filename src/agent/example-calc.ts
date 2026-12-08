/**
 * 질문에 적힌 가상의 숫자로 하는 계산 (리더, 11/22).
 *
 * 11/21 점검: "금리가 3%에서 4%로 오르면 얼마나 오른 거야?" 에 "장부에 확인된 수치가 없어 숫자로 답할 수 없어요" 가 나왔습니다. 조사할 자료가 없는 질문이라
 * 장부가 비고, 작성은 장부에 없는 숫자를 쓸 수 없기 때문입니다. 질문이 "A 에서 B 로" 꼴로 두 값을 주면 코드가 차이와 비율 변화를 계산해
 * 계산 항목(C 번호)으로 장부에 올리고, 작성에 [가상 예시 계산] 으로 알립니다. 실제 금리 · 환율로 바꿔 답하지 않게 합니다.
 */
import type { ResearchContext } from "./context";
import type { Evidence, WriterOutput } from "./schema";

export const EXAMPLE_TOOL = "calc_example";

export type Example = { from: number; to: number; unit: "%" | "원" | "달러" | "엔" };

const NUM = "(\\d[\\d,]*(?:\\.\\d+)?)";
const UNIT = "(%|퍼센트|프로|원|달러|엔)";
const PAIR = new RegExp(`${NUM}\\s*${UNIT}?\\s*(?:에서|→|->|~)\\s*${NUM}\\s*${UNIT}`);
const unitOf = (u: string): Example["unit"] => (u === "퍼센트" || u === "프로" ? "%" : (u as Example["unit"]));

/** 질문에 적힌 "A 에서 B 로" 의 두 값. 없거나 단위가 서로 다르거나 시작 값이 0 이면 null */
/** 가정이나 계산을 묻는 말. "오르면 · 된다면 · 얼마나 오른 거야" 처럼 숫자 쌍을 예시로 쓴 질문입니다 */
const HYPOTHETICAL = /예시|가정|가령|만약|예를\s*들어|헷갈|오르면|내리면|되면|(?:원|%|퍼센트|프로|달러)\s*이면|된다면|한다면|라면|바뀌면|변하면|가면|떨어지면|올리면|내린다면|오른다면|얼마나\s*(오른|내린|변한|바뀐|차이)|몇\s*(%|퍼센트|프로|배)|차이가\s*얼마/;
/** 실제로 일어난 변화를 서술하며 원인 · 배경을 묻는 말. 이런 질문의 숫자는 예시가 아닙니다 ("3%에서 4%로 올랐는데 왜 올랐어?") */
const ACTUAL = /왜|이유|원인|배경|때문|올랐는데|내렸는데|됐는데|바뀌었는데|올랐어|내렸어|올랐다|내렸다|인상했|인하했/;

/** 예시라고 밝힌 질문. "3%에서 4%가 됐다는 예시" 처럼 과거형으로 써도 실제 사건이 아닙니다 (11/22 QA) */
const EXPLICIT_EXAMPLE = /예시|가정|가령|만약|예를\s*들어/;

export function exampleIn(question: string): Example | null {
  if (!HYPOTHETICAL.test(question) || (ACTUAL.test(question) && !EXPLICIT_EXAMPLE.test(question))) return null;
  // 날짜("10월 21일에서 11월 20일로")와 기간은 값이 아닙니다
  const cleaned = question.replace(/\d+\s*(년|월|일|개월|주|시|분)(?![가-힣])/g, " ");
  const m = PAIR.exec(cleaned);
  if (!m) return twoRates(cleaned);
  // 음수("-1%에서 2%로")는 다루지 않습니다. 부호를 버리고 양수로 계산하면 틀린 답이 검증까지 통과합니다 (#135 Codex 리뷰)
  if (/[-−–]\s*$|마이너스\s*$/.test(cleaned.slice(0, m.index)) || /(?:에서|→|->|~)\s*(?:[-−–]|마이너스)/.test(m[0])) return null;
  const from = Number(m[1]!.replace(/,/g, ""));
  const to = Number(m[3]!.replace(/,/g, ""));
  const unit = unitOf(m[4]!);
  if (m[2] && unitOf(m[2]) !== unit) return null;
  if (!(from > 0) || !Number.isFinite(to) || from === to) return null;
  return { from, to, unit };
}

/**
 * "장부 환율 1300원, 결산 환율 1400원이면" 처럼 "에서" 없이 두 환율을 나란히 적은 꼴 (12/8 2차 베타).
 * 환율이라고 밝힌 값이 정확히 둘일 때만 앞의 것을 처음 값, 뒤의 것을 나중 값으로 읽습니다.
 */
function twoRates(cleaned: string): Example | null {
  const found = [...cleaned.matchAll(new RegExp(`(장부|취득|거래일|발생일|기초|처음|결산|기말|현재|나중)?\\s*환율\\s*(?:은|는|이|가)?\\s*${NUM}\\s*원`, "g"))].map((m) => ({ label: m[1] ?? "", rate: Number(m[2]!.replace(/,/g, "")) }));
  if (found.length !== 2) return null;
  // 이름표(장부 · 결산)가 있으면 적힌 순서가 아니라 이름표로 처음 · 나중을 정합니다. "결산 환율 1400원, 장부 환율 1300원" 을 순서대로 읽으면
  // 손익 방향이 뒤집힙니다 (#189 Codex 리뷰). 이름표가 한쪽만 있거나 둘이 같은 쪽이면 읽지 않습니다
  const side = (l: string) => (/결산|기말|현재|나중/.test(l) ? "to" : l ? "from" : "");
  const [a, b] = [side(found[0]!.label), side(found[1]!.label)];
  if (a !== b && (!a || !b)) return null;
  if (a && a === b) return null;
  const [from, to] = a === "to" ? [found[1]!.rate, found[0]!.rate] : [found[0]!.rate, found[1]!.rate];
  if (!(from > 0) || from === to) return null;
  return { from, to, unit: "원" };
}

/** 질문에 적힌 금액에 두 값을 적용한 계산 (12/8 2차 베타: "월 1000달러 광고비는 얼마나 늘어나나요", "1억원 대출의 한 달 이자가 얼마나") */
export type Applied =
  | { kind: "fx"; quantity: number; quantityUnit: "달러" | "유로"; from: number; to: number; change: number; liability: boolean | null }
  | { kind: "interest"; principal: number; monthly: boolean; from: number; to: number; change: number };

const num = (t: string | undefined) => (t ? Number(t.replace(/,/g, "")) : 0);
const SMALL: Record<string, number> = { 천만: 1e7, 백만: 1e6, 만: 1e4, 천: 1e3 };
/** "2억 5천만원" · "1억 5000만원" · "5,000만원" · "1만 5000원" 처럼 자릿수 단위를 이어 쓴 원화 금액 하나 */
const WON = new RegExp(`(?:${NUM}\\s*조\\s*)?(?:${NUM}\\s*억\\s*)?(?:${NUM}\\s*(천만|백만|만|천)\\s*)?${NUM}?\\s*원`, "g");
const FOREIGN = new RegExp(`${NUM}\\s*(조|억|천만|백만|만|천)?\\s*(달러|유로)(?![가-힣]*당)`, "g");
type Found = { value: number; unit: string; before: string; after: string; partial: boolean };
function amounts(text: string, kind: "won" | "foreign"): Found[] {
  const out: Found[] = [];
  for (const m of text.matchAll(kind === "won" ? WON : FOREIGN)) {
    const value = kind === "won"
      ? num(m[1]) * 1e12 + num(m[2]) * 1e8 + num(m[3]) * (m[4] ? SMALL[m[4]]! : 0) + num(m[5])
      : num(m[1]) * (m[2] ? ({ 조: 1e12, 억: 1e8, ...SMALL } as Record<string, number>)[m[2]]! : 1);
    if (!(value > 0)) continue;
    const before = text.slice(Math.max(0, m.index - 8), m.index);
    // 식이 다 읽지 못한 이어 쓴 금액("1천5백만원" 의 "5백만원", "1만 5000달러" 의 "5000달러")은 뒤쪽만 걸립니다. 앞에 숫자 · 자릿수 낱말이 붙어 있으면 못 읽은 금액입니다 (#189 Codex 리뷰)
    out.push({ value, unit: kind === "won" ? "원" : m[3]!, before, after: text.slice(m.index + m[0].length, m.index + m[0].length + 4), partial: /[\d조억만천백십.,]\s*$/.test(before) });
  }
  return out;
}
/** 질문에 그 단위의 금액이 하나뿐일 때만 읽습니다. 둘 이상이면 어느 금액에 적용할지 코드가 정하지 않습니다 */
function soleAmount(text: string, kind: "won" | "foreign"): Found | null {
  const found = amounts(text, kind);
  return found.length === 1 && !found[0]!.partial ? found[0]! : null;
}

/**
 * 못 읽으면 계산하지 않습니다 (12/8 검증: "2억 5천만원" 을 5천만 원으로, "6개월 이자" 를 한 달 이자로, "월 이자 50만원" 을 원금으로,
 * 엔 환율을 달러 금액에 곱하는 틀린 금액이 검증까지 통과). 틀린 금액보다 두 값의 차이만 답하는 쪽이 낫습니다.
 */
export function appliedIn(question: string, ex: Example): Applied | null {
  // 두 값 자체("1300원에서 1400원", "환율 1300원")는 적용할 금액이 아닙니다
  const rest = question.replace(PAIR, " ").replace(new RegExp(`환율\\s*(?:은|는|이|가)?\\s*${NUM}\\s*원`, "g"), " ");
  // 여러 달 · 여러 해에 걸친 합계는 다루지 않습니다 ("6개월 이자", "3개월 동안 총"). "1년" 만 1년 이자로 읽습니다
  if (/\d+\s*(?:개월|달(?!러)|주(?![가-힣])|일(?![가-힣])|분기)|[2-9]\s*년|\d{2,}\s*년|동안|총|합계|누적|반기|분기|복리/.test(rest.replace(/\b1\s*년/g, " "))) return null;
  if (ex.unit === "원" && /환율/.test(question)) {
    const q = soleAmount(rest, "foreign");
    if (!q || amounts(rest, "won").length > 0) return null;
    // 다른 통화의 환율을 곱하지 않습니다 ("엔 환율이 … 500달러")
    const others = q.unit === "달러" ? /엔|유로|위안|파운드/ : /달러|엔|위안|파운드/;
    if (others.test(question)) return null;
    // 갚을 외화(채무)는 환율이 오르면 원화 부담이 늘고, 받을 외화(채권 · 예금)는 원화로 받는 돈이 늡니다. 둘 다 아니면 방향을 말하지 않습니다
    const liability = /채무|부채|차입|미지급|갚/.test(question) ? true : /채권|미수|예금|외화\s*자산|받을/.test(question) ? false : null;
    const from = Math.round(ex.from * q.value);
    return { kind: "fx", quantity: q.value, quantityUnit: q.unit as "달러" | "유로", from, to: Math.round(ex.to * q.value), change: Math.round((ex.to - ex.from) * q.value), liability };
  }
  if (ex.unit === "%" && /이자/.test(question) && /대출|빌리|빌린|예금|원금/.test(question)) {
    // 월 이율("월 1%에서 2%")과 다달이 넣는 돈(적금 · "월 100만원") · 이자 금액("월 이자 50만원")은 원금 × 연이율 꼴이 아닙니다
    if (/월\s*(?:이율|이자율|금리|리(?![가-힣]))|월리|월\s*\d[\d.]*\s*(?:%|퍼센트|프로)|적금|씩/.test(question)) return null;
    const p = soleAmount(rest, "won");
    if (!p || /(?:월|매달|매월|달에|이자|이자는|이자가|납입)\s*$/.test(p.before) || amounts(rest, "foreign").length > 0) return null;
    const monthly = /한\s*달|매달|매월|월별|월간|월\s*이자|달마다|다달이|월\s*(?:기준|단위|납입)/.test(question);
    // 한 달 이자도 1년 이자도 아닌 기간 말("월 …", "달 …")이 남아 있으면 1년 이자로 넘겨짚지 않습니다 (#189 Codex 리뷰)
    if (!monthly && /월|달(?!러)/.test(rest)) return null;
    // 하루 · 한 주 · 분기 이자는 날수 세는 방식이 정해져 있지 않아 다루지 않습니다 (#189 Codex 리뷰)
    if (/하루|매일|일별|일일|일주일|한\s*주|매주|주별|주간|보름|반년|분기|반기|시간당/.test(rest)) return null;
    const per = monthly ? 12 : 1;
    return { kind: "interest", principal: p.value, monthly, from: Math.round((p.value * ex.from) / 100 / per), to: Math.round((p.value * ex.to) / 100 / per), change: Math.round((p.value * (ex.to - ex.from)) / 100 / per) };
  }
  return null;
}

const round = (x: number, d = 2) => Number(x.toFixed(d));

/** 가상 예시의 계산 결과를 계산 항목으로 장부에 올립니다. 올렸으면 그 항목, 예시가 없으면 undefined */
export function addExampleCalc(ctx: ResearchContext, question: string): Evidence | undefined {
  const ex = exampleIn(question);
  if (!ex) return undefined;
  const diff = round(ex.to - ex.from, 4);
  const relativePct = round((ex.to / ex.from - 1) * 100);
  // 질문이 "1% 오른 거야?" 처럼 스스로 말한 % 는 바로잡을 때 인용하므로 장부에 둡니다 (없으면 그 숫자가 검증에서 빠짐)
  const asked = /(\d+(?:\.\d+)?)\s*%\s*(?:오른|올랐|올라|내린|내렸|상승|하락|증가|감소|높|낮)/.exec(question.replace(PAIR, " "));
  const values: Evidence["values"] = ex.unit === "%"
    ? { kind: "가상 예시", fromPct: ex.from, toPct: ex.to, diffPp: diff, relativePct, ...(asked ? { askedPct: Number(asked[1]) } : {}) }
    // 금액의 차이는 검증기가 변화량(원 · 달러)으로 읽는 키 이름(change · changePct)으로 둡니다. diff 는 %p 로 읽혀 "+100원" 카드가 검증에서 빠집니다 (#135 Codex 리뷰)
    : { kind: "가상 예시", currency: ex.unit, amountFrom: ex.from, amountTo: ex.to, change: diff, changePct: relativePct };
  const entry: Evidence = {
    id: ctx.nextCalcId(),
    tool: EXAMPLE_TOOL,
    label: "가상 예시 계산 · 질문에 적힌 두 값",
    values,
    source: { name: "질문에 적힌 숫자로 계산", url: "", asOf: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()) },
    note: `질문에 적힌 ${ex.from}${ex.unit} 와 ${ex.to}${ex.unit} 로 계산한 값이에요. 실제 시장 값이 아니에요. 차이 = ${ex.to} − ${ex.from}, 비율 변화 = (${ex.to} ÷ ${ex.from} − 1) × 100.`,
    lineage: { op: "example", inputs: [] },
  };
  ctx.addEvidence([entry]);
  ctx.addStep({ tool: EXAMPLE_TOOL, status: "ok", ms: 0 });
  const ap = appliedIn(question, ex);
  if (!ap) return entry;
  // 질문의 금액에 적용한 값. 금액 키 이름(amountFrom · amountTo · change)은 검증기가 원 단위 금액으로 읽습니다
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const applied: Evidence = {
    id: ctx.nextCalcId(),
    tool: EXAMPLE_TOOL,
    label: ap.kind === "fx" ? "가상 예시 계산 · 질문에 적힌 외화 금액의 원화 환산" : `가상 예시 계산 · 질문에 적힌 원금의 ${ap.monthly ? "한 달" : "1년"} 이자`,
    values: ap.kind === "fx"
      ? { kind: "가상 예시 적용", applied: "fx", currency: "원", quantity: ap.quantity, quantityUnit: ap.quantityUnit, rateFrom: ex.from, rateTo: ex.to, amountFrom: ap.from, amountTo: ap.to, change: ap.change, changePct: relativePct, ...(ap.liability === null ? {} : { position: ap.liability ? "갚을 외화" : "받을 외화" }) }
      : { kind: "가상 예시 적용", applied: "interest", currency: "원", principal: ap.principal, period: ap.monthly ? "한 달" : "1년", fromPct: ex.from, toPct: ex.to, amountFrom: ap.from, amountTo: ap.to, change: ap.change },
    source: entry.source,
    note: ap.kind === "fx"
      ? `질문에 적힌 ${ap.quantity.toLocaleString("ko-KR")}${ap.quantityUnit} 에 환율 ${ex.from}원 과 ${ex.to}원 을 곱한 값이에요. ${ap.quantity.toLocaleString("ko-KR")} × ${ex.from} = ${won(ap.from)}, ${ap.quantity.toLocaleString("ko-KR")} × ${ex.to} = ${won(ap.to)}. 수수료 · 세금은 넣지 않았고 실제 시장 값이 아니에요.`
      : `질문에 적힌 원금 ${won(ap.principal)} 에 연 ${ex.from}% 와 ${ex.to}% 를 곱한 ${ap.monthly ? "뒤 12 로 나눈 한 달" : "1년"} 이자예요. 원금이 그대로이고 이자만 낸다고 가정한 단순 계산이라, 원리금을 함께 갚는 대출의 실제 납입액과는 달라요. 금액은 각각 1원 미만을 반올림해, 두 금액의 차와 늘어나는 금액이 1원 다를 수 있어요.`,
    lineage: { op: "example", inputs: [entry.id] },
  };
  ctx.addEvidence([applied]);
  return applied;
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}`;

/** 작성 입력에 붙이는 [가상 예시 계산] */
export function exampleNote(e: Evidence): string {
  const v = e.values;
  if (v.kind === "가상 예시 적용") return appliedNote(e);
  const pct = v.fromPct !== undefined;
  const from = pct ? `${v.fromPct}%` : `${Number(v.amountFrom).toLocaleString("ko-KR")}${v.currency}`;
  const to = pct ? `${v.toPct}%` : `${Number(v.amountTo).toLocaleString("ko-KR")}${v.currency}`;
  const diff = pct ? `${signed(Number(v.diffPp))}%p` : `${signed(Number(v.change))}${v.currency}`;
  const relative = Number(pct ? v.relativePct : v.changePct);
  return [
    `[가상 예시 계산] 질문에 적힌 ${from} 와 ${to} 는 실제 값이 아니라 예시입니다. 코드가 계산한 값입니다 (ref ${e.id}).`,
    `- 차이: ${diff}`,
    `- 비율로 본 변화: ${signed(relative)}% (${from} 를 100 으로 봤을 때)`,
    `요약의 첫 문장은 이 두 값으로 답합니다 (예: "${from}에서 ${to}가 되면 ${diff}${pct ? ", 비율로는 " + signed(relative) + "%" : ""} …"). 가상의 예시라는 점을 한 번 밝힙니다.`,
    pct ? `%p(퍼센트포인트)는 두 비율의 차이이고 % 는 원래 값에 대한 비율이라 서로 다르다는 것을 한 문장으로 설명합니다.` : `차이와 비율 변화가 무엇을 뜻하는지 한 문장으로 설명합니다.`,
    v.askedPct !== undefined ? `질문은 "${v.askedPct}% 오른 것" 인지 물었습니다. 첫 문장에서 바로잡습니다: ${v.askedPct}% 가 아니라 ${v.askedPct}%p 이고, 비율로는 ${signed(relative)}% 예요.` : "",
    `실제 금리 · 환율 · 가격을 조회한 값으로 바꿔 답하지 않습니다. 실제 값이 장부에 있더라도 예시 계산과 섞지 않고, 필요하면 "참고로 실제 값은" 으로 따로 씁니다. "자료가 없어 답할 수 없다" 고 쓰지 않습니다.`,
  ].filter(Boolean).join("\n");
}

const wonText = (n: unknown) => `${Number(n).toLocaleString("ko-KR")}원`;

/** 질문의 금액에 적용한 계산의 [가상 예시 계산] */
function appliedNote(e: Evidence): string {
  const v = e.values;
  const fx = v.applied === "fx";
  const what = fx ? `${Number(v.quantity).toLocaleString("ko-KR")}${v.quantityUnit}` : `원금 ${wonText(v.principal)} 의 ${v.period} 이자`;
  const cond = fx ? [`환율 ${Number(v.rateFrom).toLocaleString("ko-KR")}원`, `환율 ${Number(v.rateTo).toLocaleString("ko-KR")}원`] : [`연 ${v.fromPct}%`, `연 ${v.toPct}%`];
  const direction = fx && v.position === "갚을 외화"
    ? `갚아야 할 외화라서, 환율이 ${Number(v.change) > 0 ? "오르면 원화로 갚을 금액이 늘어 손실(외화환산손실) 방향" : "내리면 원화로 갚을 금액이 줄어 이익(외화환산이익) 방향"}이라고 한 문장으로 설명합니다.`
    : fx && v.position === "받을 외화"
      ? `받을 외화라서, 환율이 ${Number(v.change) > 0 ? "오르면 원화로 받는 금액이 늘어 이익(외화환산이익) 방향" : "내리면 원화로 받는 금액이 줄어 손실(외화환산손실) 방향"}이라고 한 문장으로 설명합니다.`
      : "";
  return [
    `[가상 예시 계산] 질문에 적힌 숫자는 실제 값이 아니라 예시입니다. 코드가 질문의 금액에 적용해 계산한 값입니다 (ref ${e.id}).`,
    `- ${cond[0]} 일 때 ${what}: ${wonText(v.amountFrom)}`,
    `- ${cond[1]} 일 때 ${what}: ${wonText(v.amountTo)}`,
    `- 차이: ${signed(Number(v.change))}원`,
    `요약의 첫 문장은 질문이 물은 금액으로 답합니다 (예: "${cond[0]}에서 ${cond[1]}${fx ? "이 되면" : "가 되면"} ${what}는 ${wonText(v.amountFrom)}에서 ${wonText(v.amountTo)}으로, ${signed(Number(v.change))}원 …"). 가상의 예시라는 점을 한 번 밝힙니다.`,
    fx ? `계산 방법을 한 문장으로 설명합니다: 외화 금액 × 환율 = 원화 금액. 수수료 · 세금은 넣지 않았다고 밝힙니다.` : `계산 방법과 가정을 한 문장씩 설명합니다: 원금 × 연이율${v.period === "한 달" ? " ÷ 12" : ""}. 원금이 그대로이고 이자만 낸다고 가정한 단순 계산이라 원리금을 함께 갚는 대출의 실제 납입액과는 다르다고 밝힙니다.`,
    direction,
    `실제 금리 · 환율 · 가격을 조회한 값으로 바꿔 답하지 않습니다. 실제 값이 장부에 있더라도 예시 계산과 섞지 않고, 필요하면 "참고로 실제 값은" 으로 따로 씁니다. "자료가 없어 답할 수 없다" · "계산할 수 없다" 고 쓰지 않습니다.`,
  ].filter(Boolean).join("\n");
}

/** 예시 계산의 숫자 카드를 맨 앞에 넣습니다 (작성이 같은 항목으로 쓴 카드는 뺌) */
export function withExampleNumbers(output: WriterOutput, e: Evidence): WriterOutput {
  const v = e.values;
  if (v.kind === "가상 예시 적용") {
    const fx = v.applied === "fx";
    const name = fx ? `${Number(v.quantity).toLocaleString("ko-KR")}${v.quantityUnit}` : `${v.period} 이자`;
    const cond = fx ? [`환율 ${Number(v.rateFrom).toLocaleString("ko-KR")}원일 때`, `환율 ${Number(v.rateTo).toLocaleString("ko-KR")}원일 때`] : [`연 ${v.fromPct}%일 때`, `연 ${v.toPct}%일 때`];
    const applied: WriterOutput["numbers"] = [
      { label: `${Number(v.change) < 0 ? "줄어드는" : "늘어나는"} 금액 (가상 예시)`, value: `${signed(Number(v.change))}원`, change: "", asOf: e.source.asOf, ref: e.id },
      { label: `${cond[0]} ${name} (가상 예시)`, value: wonText(v.amountFrom), change: "", asOf: e.source.asOf, ref: e.id },
      { label: `${cond[1]} ${name} (가상 예시)`, value: wonText(v.amountTo), change: "", asOf: e.source.asOf, ref: e.id },
    ];
    const base = e.lineage?.inputs?.[0];
    return { ...output, numbers: [...applied, ...output.numbers.filter((n) => n.ref !== e.id && n.ref !== base)] };
  }
  const pct = v.fromPct !== undefined;
  const asOf = e.source.asOf;
  const cards: WriterOutput["numbers"] = [
    { label: "차이 (가상 예시)", value: pct ? `${signed(Number(v.diffPp))}%p` : `${signed(Number(v.change))}${v.currency}`, change: "", asOf, ref: e.id },
    { label: "비율로 본 변화 (가상 예시)", value: `${signed(Number(pct ? v.relativePct : v.changePct))}%`, change: "", asOf, ref: e.id },
  ];
  return { ...output, numbers: [...cards, ...output.numbers.filter((n) => n.ref !== e.id)] };
}
