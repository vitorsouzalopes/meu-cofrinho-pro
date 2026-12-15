import { describe, expect, it } from "vitest";
import { resolverContasDoMes } from "@/lib/finance-utils";

describe("resolverContasDoMes", () => {
  it("keeps a paid debt installment when its source template is retired", () => {
    const paidInstallment = {
      id: "paid-installment",
      parent_id: "retired-template",
      billing_type: "debt",
      paid: true,
    };

    expect(resolverContasDoMes([paidInstallment], [], "2027-01")).toEqual([paidInstallment]);
  });

  it("shows an installment in place of its active template once", () => {
    const template = { id: "active-template", billing_type: "monthly" };
    const installment = { id: "monthly-instance", parent_id: template.id };

    expect(resolverContasDoMes([installment], [template], "2027-01")).toEqual([installment]);
  });
});
