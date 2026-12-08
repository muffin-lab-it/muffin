/**
 * "ETF 는 예금처럼 원금이 보장되나요?" 에 답할 근거 (리더, 12/8).
 *
 * 12/7 2차 베타: "KODEX가 뭔가요? 예금처럼 원금이 보장되나요? …" 에 12/8 운영 답이 "원금이 보장되는지는 자료로 확인되지 않았어요" 였습니다. 장부에는 시세 한 건뿐이고
 * 깊이 규칙이 "근거 없이 안전성이나 원금 보장을 단정하지 않습니다" 라서, 작성이 아는 사실도 말하지 못합니다. ETF 는 금융투자상품이라 예금자보호 대상이 아니고
 * 원금이 보장되지 않습니다. 질문이 ETF 의 원금 보장 · 예금자보호를 물으면 코드가 이 사실을 예금보험공사 안내를 출처로 장부에 올립니다.
 * 원금보장형 상품(ELB · 원리금보장형 등)이나 ETF 가 아닌 상품을 묻는 질문에는 붙이지 않습니다. 넣어도 되는지는 판단하지 않습니다.
 */
import type { ResearchContext } from "./context";
import { areaTools } from "./plan";
import type { Evidence } from "./schema";

export const NATURE_TOOL = "product_nature";
/** 예금보험공사 "보호대상 금융상품" 안내. 비보호 금융상품에 금융투자상품(수익증권 · 뮤추얼펀드 · MMF 등)이 있습니다 (12/8 확인) */
const KDIC_URL = "https://www.kdic.or.kr/sp/dpstrprot/selectProtSystProtTrgtPrdctSumr.do";

const ASKS_GUARANTEE = /원금.{0,8}(?:보장|보호|안전|지켜|잃)|(?:보장|보호).{0,6}원금|예금자\s*보호|예금\s*처럼|예금이랑\s*(?:같|다르)|안전한\s*(?:상품|투자)|손실.{0,6}(?:날|볼|있)/;
const ETF_WORD = /etf|이티에프|상장지수|kodex|tiger|ace\s|rise\s|sol\s|kbstar|arirang|hanaro|kosef/i;
/** 원금보장형 상품이나 ETF 가 아닌 상품을 함께 물으면 한 문장으로 답할 수 없어 붙이지 않습니다 */
const OTHER_PRODUCT = /원금\s*보장형|원리금\s*보장|elb|els|dls|채권\s*직접|국채를\s*직접|보험|연금저축\s*보험|cma|rp\b|발행어음|파생결합/i;

/** ETF 의 원금 보장 · 예금자보호를 묻는 질문인지 */
export function asksEtfGuarantee(question: string, evidence: Evidence[]): boolean {
  if (!ASKS_GUARANTEE.test(question) || OTHER_PRODUCT.test(question)) return false;
  return ETF_WORD.test(question) || evidence.some((e) => e.tool === areaTools.etf);
}

/** 대상 질문이면 상품 성격을 장부에 올립니다. 올렸으면 그 항목, 아니면 undefined */
export function addProductNature(ctx: ResearchContext, question: string): Evidence | undefined {
  if (!asksEtfGuarantee(question, ctx.evidence)) return undefined;
  const entry: Evidence = {
    id: ctx.nextCallId(),
    tool: NATURE_TOOL,
    label: "상품 성격 · ETF 와 예금자보호",
    values: { product: "ETF(상장지수펀드)", kind: "금융투자상품(펀드)", depositProtection: "예금자보호 대상 아님", principal: "원금이 보장되지 않음" },
    source: { name: "예금보험공사 보호대상 금융상품 안내", url: KDIC_URL, asOf: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()) },
    note: "ETF 는 펀드를 주식처럼 거래소에서 사고파는 금융투자상품이에요. 예금보험공사 안내에서 금융투자상품(수익증권 · 뮤추얼펀드 · MMF 등)은 예금자보호 대상이 아니에요. 가격이 내리면 원금보다 적게 돌려받을 수 있어요.",
  };
  ctx.addEvidence([entry]);
  ctx.addStep({ tool: NATURE_TOOL, status: "ok", ms: 0 });
  return entry;
}

/** 작성 입력에 붙이는 [상품 성격] */
export function productNatureNote(e: Evidence): string {
  return [
    `[상품 성격] 질문은 ETF 가 예금처럼 원금이 보장되는지 물었습니다. 아래는 확인된 사실입니다 (ref ${e.id}, 출처: ${e.source.name}).`,
    `- ETF 는 금융투자상품(펀드)이라 예금자보호 대상이 아니고, 원금이 보장되지 않습니다. 가격이 내리면 원금보다 적게 돌려받을 수 있습니다.`,
    `요약에서 이 질문에 먼저 분명히 답합니다 (예: "ETF 는 예금과 달리 원금이 보장되지 않아요"). "원금 보장 여부는 자료로 확인되지 않았다" 고 쓰지 않고, 주의점 · 확인하지 못한 것에도 그렇게 적지 않습니다.`,
    `사실만 답합니다. 넣어도 되는지, 얼마나 넣을지는 판단하지 않습니다.`,
  ].join("\n");
}
