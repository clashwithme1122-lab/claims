import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/claim-model.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const model = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const project = {
  id: "project-1", name: "Sample", code: "PW-1", contractNumber: "C-1", clientName: "Builder", packageName: "", address: "",
  originalContractValue: 126200, gstRate: 10, retentionRate: 5, retentionBasis: "contractValue", startDate: "", finishDate: "",
  assignedUserIds: ["admin"], lastClaimNumber: 1, contractLines: [{ id: "line-1", ref: "01", description: "Work", value: 126200, notes: "" }],
};
const submittedVariation = { id: "vo-1", projectId: project.id, projectName: project.name, projectCode: project.code, assignedUserIds: ["admin"], number: 1, description: "Variation", amount: 4480, status: "submitted", submittedDate: "2026-01-01", createdByUid: "admin" };
const firstClaim = {
  contractProgress: { "line-1": 100 }, variationProgress: {}, unapprovedVariationIds: ["vo-1"], previousUnapprovedVariationIds: [],
  previousCertifiedAmount: 82030, previousRetentionWithheld: 6310, previousRetentionReleased: 0, retentionRelease: 3267,
};

test("claimed contract value retention uses full claimed VO value and produces the requested claim total", () => {
  const result = model.calculateClaim(project, firstClaim, [submittedVariation]);
  assert.equal(result.contractCumulative, 126200);
  assert.equal(result.unapprovedVariationsThisClaim, 4480);
  assert.equal(result.retentionBase, 130680);
  assert.equal(result.retentionWithheld, 6534);
  assert.equal(result.retentionReleased, 3267);
  assert.equal(result.cumulativeNet, 127413);
  assert.equal(result.thisClaimExGst, 45383);
  assert.equal(result.thisClaimIncGst, 49921.3);
});

test("manual cumulative retention override preserves the requested assessed example", () => {
  const approvedVariation = { ...submittedVariation, amount: 1400, status: "approved" };
  const result = model.calculateClaim(project, {
    contractProgress: { "line-1": 100 }, variationProgress: { "vo-1": 100 }, unapprovedVariationIds: [],
    previousCertifiedAmount: 82030, previousRetentionWithheld: 6310, previousRetentionReleased: 0,
    retentionRelease: 0, retentionOverrideAmount: 6534, retentionOverrideReason: "Assessment sample override",
  }, [approvedVariation]);
  assert.equal(result.grossCumulative, 127600);
  assert.equal(result.retentionWithheld, 6534);
  assert.equal(result.cumulativeNet, 121066);
  assert.equal(result.thisClaimExGst, 39036);
  assert.equal(result.thisClaimIncGst, 42939.6);
});

test("assessment record calculates the requested $42,939.60 example from cumulative assessed values", () => {
  const claim = {
    id: "claim-assessed", projectId: project.id, projectName: project.name, projectCode: project.code, assignedUserIds: ["admin"],
    claimNumber: 1, status: "assessed", periodStart: "2026-01-01", periodEnd: "2026-01-31",
    contractProgress: { "line-1": 100 }, variationProgress: {}, unapprovedVariationIds: ["vo-1"],
    previousCertifiedAmount: 82030, previousRetentionWithheld: 6310, previousRetentionReleased: 0, retentionRelease: 0,
    assessment: { contractCumulative: 126200, variationsCumulative: 1400, unapprovedVariationsCumulative: 0, retentionWithheld: 6534, retentionReleased: 0 },
    createdByUid: "admin", createdByName: "Admin",
  };
  const result = model.calculateAssessment(project, claim);
  assert.equal(result.previousGrossApproved, 88340);
  assert.equal(result.approvedAmount, 39260);
  assert.equal(result.retentionThisClaim, 224);
  assert.equal(result.thisPayment, 39036);
  assert.equal(result.gst, 3903.6);
  assert.equal(result.total, 42939.6);
});

test("later claim carries submitted values and cumulative releases without deducting an old release again", () => {
  const firstResult = model.calculateClaim(project, firstClaim, [submittedVariation]);
  const previous = { id: "claim-1", projectId: project.id, projectName: project.name, projectCode: project.code, assignedUserIds: ["admin"], claimNumber: 1, status: "submitted", periodStart: "2026-01-01", periodEnd: "2026-01-31", contractProgress: firstClaim.contractProgress, variationProgress: firstClaim.variationProgress, unapprovedVariationIds: firstClaim.unapprovedVariationIds, previousUnapprovedVariationIds: [], previousCertifiedAmount: firstClaim.previousCertifiedAmount, previousRetentionWithheld: firstClaim.previousRetentionWithheld, previousRetentionReleased: firstClaim.previousRetentionReleased, retentionRelease: firstClaim.retentionRelease, createdByUid: "admin", createdByName: "Admin", lockedCalculation: firstResult };
  const carry = model.buildClaimCarryForward(project, previous, [submittedVariation]);
  assert.equal(carry.claimNumber, 2);
  assert.equal(carry.contractProgress["line-1"], 100);
  assert.equal(carry.previousCertifiedAmount, 127413);
  assert.equal(carry.previousRetentionWithheld, 6534);
  assert.equal(carry.previousRetentionReleased, 3267);
  assert.deepEqual(carry.previousUnapprovedVariationIds, ["vo-1"]);
  const next = model.calculateClaim(project, {
    contractProgress: carry.contractProgress, variationProgress: carry.variationProgress, unapprovedVariationIds: [],
    previousUnapprovedVariationIds: carry.previousUnapprovedVariationIds, previousCertifiedAmount: carry.previousCertifiedAmount,
    previousRetentionWithheld: carry.previousRetentionWithheld, previousRetentionReleased: carry.previousRetentionReleased, retentionRelease: 1000,
  }, [submittedVariation]);
  assert.equal(next.grossCumulative, 130680);
  assert.equal(next.retentionReleased, 4267);
  assert.equal(next.cumulativeNet, 128413);
  assert.equal(next.thisClaimIncGst, 1100);
});

test("opening balances seed claim number, cumulative percentages and retention", () => {
  const projectWithOpening = { ...project, lastClaimNumber: 0, openingNextClaimNumber: 6, openingPreviousCertifiedAmount: 82030, openingRetentionWithheld: 6310, openingRetentionReleased: 250, contractLines: [{ ...project.contractLines[0], openingPercent: 70 }] };
  const carry = model.buildClaimCarryForward(projectWithOpening, undefined, [{ ...submittedVariation, openingProgressPercent: 35 }]);
  assert.equal(carry.claimNumber, 6);
  assert.equal(carry.contractProgress["line-1"], 70);
  assert.equal(carry.variationProgress["vo-1"], 35);
  assert.equal(carry.previousCertifiedAmount, 82030);
  assert.equal(carry.previousRetentionWithheld, 6310);
  assert.equal(carry.previousRetentionReleased, 250);
});

test("assessed cumulative percentages take precedence over the submitted values on the next claim", () => {
  const previous = { id: "claim-1", projectId: project.id, projectName: project.name, projectCode: project.code, assignedUserIds: ["admin"], claimNumber: 1, status: "assessed", periodStart: "2026-01-01", periodEnd: "2026-01-31", contractProgress: { "line-1": 70 }, variationProgress: { "vo-1": 20 }, unapprovedVariationIds: [], previousCertifiedAmount: 50000, previousRetentionWithheld: 2500, previousRetentionReleased: 0, retentionRelease: 0, createdByUid: "admin", createdByName: "Admin", assessmentContractProgress: { "line-1": 82 }, assessmentVariationProgress: { "vo-1": 45 }, assessment: { contractCumulative: 103484, variationsCumulative: 0, retentionWithheld: 5000, retentionReleased: 800 }, certifiedAmount: 99300 };
  const carry = model.buildClaimCarryForward(project, previous, [{ ...submittedVariation, status: "approved" }]);
  assert.equal(carry.contractProgress["line-1"], 82);
  assert.equal(carry.variationProgress["vo-1"], 45);
  assert.equal(carry.previousCertifiedAmount, 99300);
  assert.equal(carry.previousRetentionWithheld, 5000);
  assert.equal(carry.previousRetentionReleased, 800);
});

test("variation quote totals add lines and subtract omissions", () => {
  const amount = model.calculateVariationAmount([
    { id: "omit", description: "Remove scope", quantity: 2, unit: "ea", rate: 300, section: "omit" },
    { id: "add", description: "Add scope", quantity: 5, unit: "m", rate: 200, section: "add" },
  ]);
  assert.equal(amount, 400);
});

test("approved variation amount overrides quote value, and no-cost variations add nothing", () => {
  const approved = { ...submittedVariation, status: "approved", approvedAmount: 1400 };
  const noCost = { ...submittedVariation, id: "vo-free", number: 2, status: "noCost", amount: 950 };
  const result = model.calculateClaim({ ...project, originalContractValue: 0, retentionBasis: "workCompleted", retentionRate: 0 }, {
    contractProgress: { "line-1": 0 }, variationProgress: { "vo-1": 100, "vo-free": 100 }, unapprovedVariationIds: [], previousCertifiedAmount: 0, retentionRelease: 0,
  }, [approved, noCost]);
  assert.equal(result.approvedVariationsCumulative, 1400);
  assert.equal(result.grossCumulative, 1400);
});

test("an assessed unapproved variation amount carries into the next claim", () => {
  const previous = { id: "claim-1", projectId: project.id, projectName: project.name, projectCode: project.code, assignedUserIds: ["admin"], claimNumber: 1, status: "assessed", periodStart: "2026-01-01", periodEnd: "2026-01-31", contractProgress: { "line-1": 100 }, variationProgress: {}, unapprovedVariationIds: ["vo-1"], previousUnapprovedVariationIds: [], previousCertifiedAmount: 0, previousRetentionWithheld: 0, previousRetentionReleased: 0, retentionRelease: 0, createdByUid: "admin", createdByName: "Admin", assessmentUnapprovedVariationAmounts: { "vo-1": 1400 }, assessment: { contractCumulative: 126200, variationsCumulative: 0, unapprovedVariationsCumulative: 1400, retentionWithheld: 0, retentionReleased: 0 }, certifiedAmount: 127600 };
  const carry = model.buildClaimCarryForward(project, previous, [submittedVariation]);
  assert.equal(carry.previousUnapprovedVariationAmounts["vo-1"], 1400);
  const next = model.calculateClaim(project, { contractProgress: carry.contractProgress, variationProgress: carry.variationProgress, unapprovedVariationIds: [], previousUnapprovedVariationIds: carry.previousUnapprovedVariationIds, previousUnapprovedVariationAmounts: carry.previousUnapprovedVariationAmounts, previousCertifiedAmount: carry.previousCertifiedAmount, previousRetentionWithheld: carry.previousRetentionWithheld, previousRetentionReleased: carry.previousRetentionReleased, retentionRelease: 0 }, [submittedVariation]);
  assert.equal(next.unapprovedVariationsThisClaim, 1400);
  assert.equal(next.grossCumulative, 127600);
});
