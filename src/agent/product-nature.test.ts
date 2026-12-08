import { describe, expect, it } from "vitest";
import { ResearchContext } from "./context";
import { addProductNature, asksEtfGuarantee, productNatureNote } from "./product-nature";
import type { Evidence } from "./schema";

const etf: Evidence = { id: "E1", tool: "get_etf_kr_price", label: "KODEX 200", values: { name: "KODEX 200", close: 71230 }, source: { name: "금융위원회", url: "https://www.data.go.kr/data/15094806/openapi.do", asOf: "2026-12-07" } };

describe("ETF 의 원금 보장 · 예금자보호 질문 (12/8 2차 베타)", () => {
  it("ETF 의 원금 보장을 묻는 질문만 대상이다", () => {
    expect(asksEtfGuarantee("KODEX가 뭔가요? 예금처럼 원금이 보장되나요? 퇴직금을 전부 넣어도 되는지 판단할 때 볼 위험을 알려 주세요.", [])).toBe(true);
    expect(asksEtfGuarantee("ETF도 예금자보호가 되나요?", [])).toBe(true);
    // 이름을 대지 않아도 장부에 ETF 시세가 있으면 대상이다
    expect(asksEtfGuarantee("이거 원금 보장돼?", [etf])).toBe(true);
    // 원금 보장을 묻지 않은 질문, ETF 가 아닌 상품, 원금보장형 상품을 함께 묻는 질문은 아니다
    expect(asksEtfGuarantee("KODEX 200 요즘 어때?", [etf])).toBe(false);
    expect(asksEtfGuarantee("정기예금은 원금이 보장되나요?", [])).toBe(false);
    expect(asksEtfGuarantee("ETF 랑 원금보장형 ELB 중에 원금 보장되는 건 뭐야?", [])).toBe(false);
    expect(asksEtfGuarantee("변액보험이랑 ETF 는 원금 보장돼?", [])).toBe(false);
  });

  it("상품 성격을 E 번호로 장부에 올리고 출처를 남긴다", () => {
    const ctx = new ResearchContext();
    ctx.addEvidence([etf]);
    ctx.nextCallId();
    const e = addProductNature(ctx, "KODEX가 뭔가요? 예금처럼 원금이 보장되나요?")!;
    expect(e).toMatchObject({ id: "E2", tool: "product_nature", values: { depositProtection: "예금자보호 대상 아님", principal: "원금이 보장되지 않음" } });
    expect(e.source.url).toBe("https://www.kdic.or.kr/sp/dpstrprot/selectProtSystProtTrgtPrdctSumr.do");
    expect(ctx.sources.some((s) => s.url === e.source.url)).toBe(true);
    expect(ctx.steps.at(-1)).toMatchObject({ tool: "product_nature", status: "ok" });
    expect(addProductNature(new ResearchContext(), "KODEX 200 요즘 어때?")).toBeUndefined();
  });

  it("작성에는 분명히 답하되 넣을지는 판단하지 않게 알린다", () => {
    const e = addProductNature(new ResearchContext(), "ETF도 예금자보호가 되나요?")!;
    const note = productNatureNote(e);
    expect(note).toContain("[상품 성격]");
    expect(note).toContain("예금자보호 대상이 아니고, 원금이 보장되지 않습니다");
    expect(note).toContain("자료로 확인되지 않았다\" 고 쓰지 않고");
    expect(note).toContain("판단하지 않습니다");
  });
});
