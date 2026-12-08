import { describe, expect, it } from "vitest";
import { ResearchContext } from "./context";
import { addExampleCalc, appliedIn, exampleIn, exampleNote, withExampleNumbers } from "./example-calc";
import { verify } from "./verify";

describe("질문에 적힌 가상의 숫자 계산 (11/22)", () => {
  it("'A 에서 B 로' 꼴의 두 값을 읽는다. 날짜 · 단위가 다른 값 · 같은 값은 아니다", () => {
    expect(exampleIn("금리가 3%에서 4%로 오르면 얼마나 오른 거야?")).toEqual({ from: 3, to: 4, unit: "%" });
    expect(exampleIn("환율이 1,300원에서 1,400원이 되면?")).toEqual({ from: 1300, to: 1400, unit: "원" });
    expect(exampleIn("2.5퍼센트에서 3퍼센트로 오르면")).toEqual({ from: 2.5, to: 3, unit: "%" });
    expect(exampleIn("10월 21일에서 11월 20일로 환율이 얼마나 변했어?")).toBeNull();
    expect(exampleIn("3%에서 1,400원으로 오르면")).toBeNull();
    expect(exampleIn("3%에서 3%로 되면")).toBeNull();
    // 음수는 다루지 않는다 (부호를 버리고 계산하지 않음)
    expect(exampleIn("금리가 -1%에서 2%로 오르면?")).toBeNull();
    expect(exampleIn("금리가 1%에서 -2%로 내리면?")).toBeNull();
    // 실제로 일어난 변화를 말하며 원인을 묻는 질문은 가상 예시가 아니다
    expect(exampleIn("기준금리가 3%에서 4%로 올랐는데 왜 올랐어?")).toBeNull();
    expect(exampleIn("환율이 1,300원에서 1,400원으로 올랐어")).toBeNull();
    expect(exampleIn("금리 내려가는 추세야?")).toBeNull();
    // 예시라고 밝히면 과거형이어도 가상 예시다 (11/22 QA)
    expect(exampleIn("금리가 3%에서 4%가 됐다는 예시에서 1% 오른 거야? %랑 %p가 너무 헷갈려.")).toEqual({ from: 3, to: 4, unit: "%" });
  });

  it("차이와 비율 변화를 계산해 계산 항목(C 번호)으로 장부에 올린다", () => {
    const ctx = new ResearchContext();
    const e = addExampleCalc(ctx, "금리가 3%에서 4%로 오르면 얼마나 오른 거야?")!;
    expect(e).toMatchObject({ id: "C1", tool: "calc_example", values: { fromPct: 3, toPct: 4, diffPp: 1, relativePct: 33.33 } });
    // 질문이 스스로 말한 % 는 바로잡을 때 인용하도록 장부에 둔다
    const asked = addExampleCalc(new ResearchContext(), "금리가 3%에서 4%가 됐다는 예시에서 1% 오른 거야?")!;
    expect(asked.values.askedPct).toBe(1);
    expect(exampleNote(asked)).toContain("1% 가 아니라 1%p");
    expect(ctx.steps.at(-1)).toMatchObject({ tool: "calc_example", status: "ok" });
    const won = addExampleCalc(new ResearchContext(), "환율이 1,300원에서 1,400원이 되면?")!;
    expect(won.values).toMatchObject({ currency: "원", amountFrom: 1300, amountTo: 1400, change: 100, changePct: 7.69 });
    expect(addExampleCalc(new ResearchContext(), "금리 내려가는 추세야?")).toBeUndefined();
  });

  it("작성에는 값과 가상 예시라는 점을 알리고, 숫자 카드를 넣는다", () => {
    const e = addExampleCalc(new ResearchContext(), "금리가 3%에서 4%로 오르면 얼마나 오른 거야?")!;
    const note = exampleNote(e);
    expect(note).toContain("[가상 예시 계산]");
    expect(note).toContain("- 차이: +1%p");
    expect(note).toContain("- 비율로 본 변화: +33.33%");
    expect(note).toContain("실제 금리 · 환율 · 가격을 조회한 값으로 바꿔 답하지 않습니다");
    const out = withExampleNumbers({ summary: "", numbers: [], why: [], impact: [], caveats: [], dataGaps: [], nextTopics: [] }, e);
    expect(out.numbers.map((n) => [n.label, n.value, n.ref])).toEqual([["차이 (가상 예시)", "+1%p", "C1"], ["비율로 본 변화 (가상 예시)", "+33.33%", "C1"]]);
  });

  it("코드가 넣는 카드는 % 예시와 금액 예시 모두 검증을 통과한다", () => {
    const empty = { summary: "예시 계산이에요.", numbers: [], why: [], impact: [], caveats: [], dataGaps: [], nextTopics: [] };
    for (const q of ["금리가 3%에서 4%로 오르면 얼마나 오른 거야?", "환율이 1,300원에서 1,400원이 되면?"]) {
      const ctx = new ResearchContext();
      const e = addExampleCalc(ctx, q)!;
      const result = verify(withExampleNumbers(empty, e), ctx.evidence);
      expect(result.failures).toEqual([]);
    }
  });
});

describe("질문에 적힌 금액에 적용한 계산 (12/8 2차 베타)", () => {
  const empty = { summary: "예시 계산이에요.", numbers: [], why: [], impact: [], caveats: [], dataGaps: [], nextTopics: [] };
  const AD = "환율이 1300원에서 1400원으로 오르면 월 1000달러 해외 광고비는 원화로 얼마나 늘어나나요? 수수료는 제외해 주세요.";
  const DEBT = "달러 매입채무 10000달러가 있고 장부 환율 1300원, 결산 환율 1400원이면 외화환산손익은 얼마인가요? 계산 방향과 가정을 설명해 주세요.";
  const LOAN = "변동금리 대출 1억원의 연이율이 4%에서 5%가 되면 한 달 이자가 얼마나 늘어나나요? 원금은 그대로라고 가정해 주세요.";

  it("외화 금액에 두 환율을 곱한다. '에서' 없이 나란히 적은 두 환율도 읽는다", () => {
    const ad = addExampleCalc(new ResearchContext(), AD)!;
    expect(ad.values).toMatchObject({ applied: "fx", quantity: 1000, amountFrom: 1_300_000, amountTo: 1_400_000, change: 100_000 });
    expect(ad.values.position).toBeUndefined();
    expect(exampleIn(DEBT)).toEqual({ from: 1300, to: 1400, unit: "원" });
    const debt = addExampleCalc(new ResearchContext(), DEBT)!;
    expect(debt.values).toMatchObject({ quantity: 10000, amountFrom: 13_000_000, amountTo: 14_000_000, change: 1_000_000, position: "갚을 외화" });
    expect(exampleNote(debt)).toContain("손실(외화환산손실) 방향");
    expect(exampleNote(ad)).not.toContain("외화환산");
  });

  it("원금에 두 연이율을 곱해 한 달(÷12) 또는 1년 이자를 낸다", () => {
    const loan = addExampleCalc(new ResearchContext(), LOAN)!;
    expect(loan.values).toMatchObject({ applied: "interest", principal: 100_000_000, period: "한 달", amountFrom: 333_333, amountTo: 416_667, change: 83_333 });
    expect(exampleNote(loan)).toContain("원금 × 연이율 ÷ 12");
    const year = addExampleCalc(new ResearchContext(), "대출 5,000만원의 금리가 3%에서 4%로 오르면 이자가 얼마나 늘어?")!;
    expect(year.values).toMatchObject({ principal: 50_000_000, period: "1년", amountFrom: 1_500_000, amountTo: 2_000_000, change: 500_000 });
  });

  it("적용할 금액이 없거나 둘 이상이면 적용하지 않고 두 값의 차이만 계산한다", () => {
    expect(appliedIn("환율이 1300원에서 1400원으로 오르면?", { from: 1300, to: 1400, unit: "원" })).toBeNull();
    expect(appliedIn("환율이 1300원에서 1400원으로 오르면 1000달러와 500달러는 각각 얼마야?", { from: 1300, to: 1400, unit: "원" })).toBeNull();
    expect(appliedIn("금리가 3%에서 4%로 오르면 얼마나 오른 거야?", { from: 3, to: 4, unit: "%" })).toBeNull();
    // 이자를 묻지 않은 금액은 원금으로 읽지 않는다
    expect(appliedIn("물가가 2%에서 3%로 오르면 1만원짜리 점심은 얼마가 돼?", { from: 2, to: 3, unit: "%" })).toBeNull();
    // 환율 값이 셋이면 어느 것이 처음 · 나중인지 정하지 않는다
    expect(exampleIn("장부 환율 1300원, 평균 환율 1350원, 결산 환율 1400원이면 손익은?")).toBeNull();
    expect(addExampleCalc(new ResearchContext(), "금리가 3%에서 4%로 오르면 얼마나 오른 거야?")!.id).toBe("C1");
  });

  it("못 읽는 꼴은 계산하지 않는다 (12/8 검증: 틀린 금액이 검증까지 통과하던 꼴)", () => {
    const pct = { from: 4, to: 5, unit: "%" as const };
    const won = { from: 1300, to: 1400, unit: "원" as const };
    // 이어 쓴 금액은 합쳐 읽는다
    expect(appliedIn("대출 2억 5천만원의 금리가 4%에서 5%가 되면 한 달 이자가 얼마나 늘어?", pct)).toMatchObject({ principal: 250_000_000 });
    expect(appliedIn("대출 1억 5000만원의 금리가 4%에서 5%가 되면 이자가 얼마나 늘어?", pct)).toMatchObject({ principal: 150_000_000, monthly: false });
    for (const q of [
      "예금 1000만원 넣었을 때 금리가 4%에서 5%가 되면 6개월 이자는 얼마나 늘어?",
      "월 이자 50만원 내는 대출의 금리가 4%에서 5%가 되면 이자가 얼마나 늘어?",
      "월 100만원 적금의 금리가 4%에서 5%가 되면 이자가 얼마나 늘어?",
      "대출 1억원의 이자가 월 4%에서 5%가 되면 얼마나 늘어?",
      "대출 1억원 금리가 4%에서 5%가 되면 3년 동안 이자가 총 얼마나 늘어?",
    ]) expect(appliedIn(q, pct), q).toBeNull();
    for (const q of [
      "엔 환율이 1300원에서 1400원이 되면 500달러는 얼마야?",
      "유로 환율이 1300원에서 1400원으로 오르면 1000달러는 얼마나 늘어?",
      "환율이 1300원에서 1400원으로 오르면 월 1000달러씩 3개월 동안 총 얼마나 늘어?",
    ]) expect(appliedIn(q, won), q).toBeNull();
  });

  it("다 읽지 못한 금액 · 뒤집힌 이름표 · 다른 기간 말은 넘겨짚지 않는다 (#189 Codex 리뷰)", () => {
    const pct = { from: 4, to: 5, unit: "%" as const };
    expect(appliedIn("대출 1천5백만원의 금리가 4%에서 5%가 되면 한 달 이자가 얼마나 늘어?", pct)).toBeNull();
    expect(appliedIn("환율이 1300원에서 1400원으로 오르면 1만 5000달러는 얼마나 늘어?", { from: 1300, to: 1400, unit: "원" })).toBeNull();
    // 결산 환율을 먼저 적어도 장부 → 결산 순서로 읽는다
    expect(exampleIn("달러 매입채무 10000달러가 있고 결산 환율 1400원, 장부 환율 1300원이면 외화환산손익은 얼마인가요?")).toEqual({ from: 1300, to: 1400, unit: "원" });
    expect(exampleIn("장부 환율 1300원, 환율 1400원이면 손익은?")).toBeNull();
    expect(exampleIn("결산 환율 1300원, 기말 환율 1400원이면 손익은?")).toBeNull();
    expect(appliedIn("대출 1억원의 연이율이 4%에서 5%가 되면 월별 이자는 얼마나 늘어?", pct)).toMatchObject({ monthly: true, change: 83_333 });
    expect(appliedIn("대출 1억원의 연이율이 4%에서 5%가 되면 석 달 이자는 얼마나 늘어?", pct)).toBeNull();
    for (const q of [
      "대출 1억원의 월 이자율이 4%에서 5%가 되면 한 달 이자가 얼마나 늘어?",
      "대출 1억원의 연이율이 4%에서 5%가 되면 하루 이자가 얼마나 늘어?",
      "대출 1억원의 연이율이 4%에서 5%가 되면 일주일 이자가 얼마나 늘어?",
    ]) expect(appliedIn(q, pct), q).toBeNull();
  });

  it("코드가 넣는 카드 세 장은 검증을 통과하고, 두 값만 계산한 카드는 겹쳐 넣지 않는다", () => {
    for (const q of [AD, DEBT, LOAN]) {
      const ctx = new ResearchContext();
      const e = addExampleCalc(ctx, q)!;
      expect(e.id).toBe("C2");
      const out = withExampleNumbers({ ...empty, numbers: [{ label: "차이", value: "+100원", change: "", asOf: "2026-12-08", ref: "C1" }] }, e);
      expect(out.numbers).toHaveLength(3);
      expect(out.numbers[0]!.label).toBe("늘어나는 금액 (가상 예시)");
      expect(verify(out, ctx.evidence).failures).toEqual([]);
    }
  });

  it("작성이 계산 값으로 쓴 문장도 검증을 통과한다", () => {
    const ctx = new ResearchContext();
    addExampleCalc(ctx, LOAN);
    const out = { ...empty, summary: "가상의 예시예요. 연 4%에서 5%가 되면 원금 1억 원의 한 달 이자는 333,333원에서 416,667원으로 83,333원 늘어요." };
    expect(verify(out, ctx.evidence).failures).toEqual([]);
    expect(verify({ ...empty, summary: "한 달 이자는 100,000원 늘어요." }, ctx.evidence).failures).not.toEqual([]);
  });
});
