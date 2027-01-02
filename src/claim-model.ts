export type ContractLine = {
  id: string;
  ref: string;
  description: string;
  value: number;
  notes: string;
  openingPercent?: number;
};

export type RetentionBasis = "contractValue" | "revisedContractValue" | "workCompleted";

export type ProjectRecord = {
  id: string;
  name: string;
  code: string;
  contractNumber: string;
  clientName: string;
  clientAbn?: string;
  clientAddress?: string;
  clientContact?: string;
  clientEmail?: string;
  clientPhone?: string;
  claimantAddress?: string;
  claimantContact?: string;
  claimantEmail?: string;
  claimantPhone?: string;
  packageName: string;
  address: string;
  originalContractValue: number;
  gstRate: number;
  retentionRate: number;
  retentionBasis: RetentionBasis;
  startDate: string;
  finishDate: string;
  assignedUserIds: string[];
  contractLines: ContractLine[];
  lastClaimNumber?: number;
  openingNextClaimNumber?: number;
  openingPreviousCertifiedAmount?: number;
  openingRetentionWithheld?: number;
  openingRetentionReleased?: number;
  lastVariationNumber?: number;
  active?: boolean;
};

export type VariationStatus = "submitted" | "approved" | "noCost" | "noted" | "assessing" | "reserved" | "withdrawn";

export type VariationLine = { id: string; description: string; quantity: number; unit: string; rate: number; section: "omit" | "add" };

export type VariationRecord = {
  id: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  assignedUserIds: string[];
  number: number;
  description: string;
  amount: number;
  approvedAmount?: number | null;
  status: VariationStatus;
  submittedDate: string;
  approvalReference?: string;
  lines?: VariationLine[];
  createdByUid: string;
  openingProgressPercent?: number;
  createdAt?: unknown;
};

export type ClaimStatus = "draft" | "submitted" | "assessed";

export type EarlyPaymentRequest = {
  requestedAmount: number;
  note: string;
  requestedAt: string;
  requestedByUid: string;
  status: "requested";
};

export type ClaimAssessment = {
  contractCumulative: number;
  variationsCumulative: number;
  unapprovedVariationsCumulative?: number;
  retentionWithheld: number;
  retentionReleased: number;
};

export type ClaimAttachmentNames = { contract: string[]; claim: string[]; variation: string[] };
export type LineSupportingEntry = { text: string; authorName: string; createdAt: string; attachment?: { name: string; url: string } };

export type AssessmentCalculation = {
  grossCumulative: number;
  previousGrossApproved: number;
  approvedAmount: number;
  retentionWithheld: number;
  retentionReleased: number;
  retentionThisClaim: number;
  netPayable: number;
  previousPayments: number;
  thisPayment: number;
  gst: number;
  total: number;
};

export type ClaimCalculation = {
  contractCumulative: number;
  approvedVariationsCumulative: number;
  unapprovedVariationsThisClaim: number;
  grossCumulative: number;
  retentionBase: number;
  retentionWithheld: number;
  retentionReleased: number;
  cumulativeNet: number;
  previousCertified: number;
  thisClaimExGst: number;
  gst: number;
  thisClaimIncGst: number;
};

export type LockedProjectSnapshot = Pick<ProjectRecord, "originalContractValue" | "gstRate" | "retentionRate" | "retentionBasis" | "contractLines">;

export type ClaimRecord = {
  id: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  assignedUserIds: string[];
  claimNumber: number;
  claimDate?: string;
  status: ClaimStatus;
  periodStart: string;
  periodEnd: string;
  contractProgress: Record<string, number>;
  variationProgress: Record<string, number>;
  previousContractProgress?: Record<string, number>;
  previousVariationProgress?: Record<string, number>;
  unapprovedVariationIds: string[];
  previousUnapprovedVariationIds?: string[];
  previousUnapprovedVariationAmounts?: Record<string, number>;
  previousCertifiedAmount: number;
  previousRetentionWithheld?: number;
  previousRetentionReleased?: number;
  retentionRelease: number;
  retentionOverrideAmount?: number | null;
  retentionOverrideReason?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  submittedAt?: unknown;
  assessedAt?: unknown;
  assessedBy?: string;
  assessment?: ClaimAssessment;
  assessmentContractProgress?: Record<string, number>;
  assessmentVariationProgress?: Record<string, number>;
  assessmentUnapprovedVariationAmounts?: Record<string, number>;
  assessmentReasons?: Record<string, string>;
  claimantComments?: string;
  respondentComments?: string;
  certifiedAmount?: number;
  builderInvoiceNumber?: string;
  paymentDate?: string;
  amountPaid?: number;
  earlyPaymentRequest?: EarlyPaymentRequest;
  attachmentNames?: string[];
  attachmentNamesByGroup?: ClaimAttachmentNames;
  lineSupportingInformation?: Record<string, LineSupportingEntry[]>;
  builderInvoiceDate?: string;
  builderVendorReference?: string;
  builderAgreementNumber?: string;
  builderApproverName?: string;
  lockedCalculation?: ClaimCalculation;
  lockedProjectSnapshot?: LockedProjectSnapshot;
  lockedVariationsSnapshot?: VariationRecord[];
};

export type ClaimCarryForward = {
  claimNumber: number;
  contractProgress: Record<string, number>;
  variationProgress: Record<string, number>;
  previousContractProgress: Record<string, number>;
  previousVariationProgress: Record<string, number>;
  previousUnapprovedVariationIds: string[];
  previousUnapprovedVariationAmounts: Record<string, number>;
  previousCertifiedAmount: number;
  previousRetentionWithheld: number;
  previousRetentionReleased: number;
};

export const variationStatusLabels: Record<VariationStatus, string> = {
  submitted: "Submitted - awaiting approval",
  approved: "Approved",
  noCost: "No cost",
  noted: "Costs withheld / noted",
  assessing: "Being assessed",
  reserved: "Reserving right to claim",
  withdrawn: "Withdrawn",
};

export function variationLineTotal(line: VariationLine) {
  return money(Number(line.quantity || 0) * Number(line.rate || 0));
}

export function calculateVariationAmount(lines: VariationLine[]) {
  return money(lines.reduce((sum, line) => sum + (line.section === "omit" ? -1 : 1) * variationLineTotal(line), 0));
}

export function variationClaimValue(item: VariationRecord) {
  return item.status === "approved" && item.approvedAmount !== undefined && item.approvedAmount !== null ? Number(item.approvedAmount) : Number(item.amount || 0);
}

export function money(value: number) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatAud(value: number) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
}

type CalculationClaim = Pick<ClaimRecord, "contractProgress" | "variationProgress" | "unapprovedVariationIds" | "previousCertifiedAmount" | "retentionRelease"> & Partial<Pick<ClaimRecord, "status" | "previousRetentionWithheld" | "previousRetentionReleased" | "previousUnapprovedVariationIds" | "previousUnapprovedVariationAmounts" | "retentionOverrideAmount" | "retentionOverrideReason" | "lockedCalculation" | "assessment">>;

export function calculateClaim(project: ProjectRecord, claim: CalculationClaim, variations: VariationRecord[]): ClaimCalculation {
  // Submitted records from before calculation snapshots retain their original calculation behavior.
  // This keeps historical submitted and assessed figures stable while new drafts use the updated model.
  if (claim.status !== undefined && claim.status !== "draft" && claim.lockedCalculation) return claim.lockedCalculation;
  if (claim.status !== undefined && claim.status !== "draft" && !claim.lockedCalculation) return calculateLegacyClaim(project, claim, variations);

  const contractCumulative = money(project.contractLines.reduce((sum, line) => sum + line.value * clampPercent(claim.contractProgress[line.id] ?? line.openingPercent ?? 0) / 100, 0));
  const approvedVariationsCumulative = money(variations.filter((item) => item.status === "approved").reduce((sum, item) => sum + variationClaimValue(item) * clampPercent(claim.variationProgress[item.id] ?? item.openingProgressPercent ?? 100) / 100, 0));
  const priorUnapprovedIds = new Set(claim.previousUnapprovedVariationIds || []);
  const currentUnapprovedIds = new Set(claim.unapprovedVariationIds || []);
  const priorUnapprovedAmounts = claim.previousUnapprovedVariationAmounts || {};
  const priorUnapprovedTotal = variations.filter((item) => item.status === "submitted" && (priorUnapprovedIds.has(item.id) || priorUnapprovedAmounts[item.id] !== undefined)).reduce((sum, item) => sum + Number(priorUnapprovedAmounts[item.id] ?? item.amount ?? 0), 0);
  const currentUnapprovedTotal = variations.filter((item) => item.status === "submitted" && currentUnapprovedIds.has(item.id) && !priorUnapprovedIds.has(item.id)).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const unapprovedVariationsThisClaim = money(priorUnapprovedTotal + currentUnapprovedTotal);
  const grossCumulative = money(contractCumulative + approvedVariationsCumulative + unapprovedVariationsThisClaim);
  const retentionBase = money(project.retentionBasis === "workCompleted"
    ? contractCumulative + approvedVariationsCumulative
    : project.retentionBasis === "contractValue"
      ? Number(project.originalContractValue || 0) + variations.filter((item) => item.status === "approved" || (item.status === "submitted" && (priorUnapprovedIds.has(item.id) || currentUnapprovedIds.has(item.id)))).reduce((sum, item) => sum + (item.status === "approved" ? variationClaimValue(item) : Number(item.amount || 0)), 0)
      : grossCumulative);
  const override = claim.retentionOverrideAmount;
  const retentionWithheld = money(override === undefined || override === null ? Math.max(Number(claim.previousRetentionWithheld || 0), retentionBase * (project.retentionRate / 100)) : Number(override));
  const retentionReleased = money(Math.max(0, Number(claim.previousRetentionReleased || 0)) + Math.max(0, Number(claim.retentionRelease || 0)));
  const cumulativeNet = money(grossCumulative - retentionWithheld + retentionReleased);
  const previousCertified = money(claim.previousCertifiedAmount || 0);
  const thisClaimExGst = money(cumulativeNet - previousCertified);
  const gst = money(thisClaimExGst * (project.gstRate / 100));
  return { contractCumulative, approvedVariationsCumulative, unapprovedVariationsThisClaim, grossCumulative, retentionBase, retentionWithheld, retentionReleased, cumulativeNet, previousCertified, thisClaimExGst, gst, thisClaimIncGst: money(thisClaimExGst + gst) };
}

export function calculateAssessment(project: ProjectRecord, claim: ClaimRecord): AssessmentCalculation {
  const assessment = claim.assessment || {
    contractCumulative: 0,
    variationsCumulative: 0,
    unapprovedVariationsCumulative: 0,
    retentionWithheld: 0,
    retentionReleased: 0,
  };
  const grossCumulative = money(Number(assessment.contractCumulative || 0) + Number(assessment.variationsCumulative || 0) + Number(assessment.unapprovedVariationsCumulative || 0));
  const previousWithheld = money(Number(claim.previousRetentionWithheld ?? project.openingRetentionWithheld ?? 0));
  const previousReleased = money(Number(claim.previousRetentionReleased ?? project.openingRetentionReleased ?? 0));
  const retentionWithheld = money(Number(assessment.retentionWithheld || 0));
  const retentionReleased = money(Number(assessment.retentionReleased || 0));
  const previousPayments = money(Number(claim.previousCertifiedAmount || 0));
  const previousGrossApproved = money(previousPayments + previousWithheld - previousReleased);
  const approvedAmount = money(grossCumulative - previousGrossApproved);
  const retentionThisClaim = money((retentionWithheld - previousWithheld) - (retentionReleased - previousReleased));
  const netPayable = money(grossCumulative - retentionWithheld + retentionReleased);
  const thisPayment = money(netPayable - previousPayments);
  const gst = money(thisPayment * Number(project.gstRate || 0) / 100);
  return { grossCumulative, previousGrossApproved, approvedAmount, retentionWithheld, retentionReleased, retentionThisClaim, netPayable, previousPayments, thisPayment, gst, total: money(thisPayment + gst) };
}

export function buildClaimCarryForward(project: ProjectRecord, previous: ClaimRecord | undefined, variations: VariationRecord[]): ClaimCarryForward {
  const openingContract = Object.fromEntries(project.contractLines.map((line) => [line.id, clampPercent(line.openingPercent || 0)]));
  const priorContract = previous?.status === "assessed" ? previous.assessmentContractProgress || previous.contractProgress : previous?.contractProgress;
  const contractProgress = { ...openingContract, ...(priorContract || {}) };
  const openingVariations = Object.fromEntries(variations.map((item) => [item.id, clampPercent(item.openingProgressPercent ?? (item.status === "approved" ? 100 : 0))]));
  const priorVariations = previous?.status === "assessed" ? previous.assessmentVariationProgress || previous.variationProgress : previous?.variationProgress;
  const variationProgress = { ...openingVariations, ...(priorVariations || {}) };
  variations.filter((item) => item.status === "approved" && variationProgress[item.id] === undefined).forEach((item) => { variationProgress[item.id] = 100; });
  const previousCalculation = previous ? calculateClaim(project, previous, variations) : null;
  const previousUnapprovedVariationIds = [...new Set([...(previous?.previousUnapprovedVariationIds || []), ...(previous?.unapprovedVariationIds || [])])];
  const previousUnapprovedVariationAmounts: Record<string, number> = previous?.status === "assessed" && previous.assessmentUnapprovedVariationAmounts
    ? { ...previous.assessmentUnapprovedVariationAmounts }
    : { ...(previous?.previousUnapprovedVariationAmounts || {}) };
  if (previous && previous.status !== "assessed") previous.unapprovedVariationIds.forEach((id) => { if (previousUnapprovedVariationAmounts[id] === undefined) previousUnapprovedVariationAmounts[id] = Number(variations.find((item) => item.id === id)?.amount || 0); });
  if (previous && previous.status === "assessed" && !previous.assessmentUnapprovedVariationAmounts) previousUnapprovedVariationIds.forEach((id) => { if (previousUnapprovedVariationAmounts[id] === undefined) previousUnapprovedVariationAmounts[id] = Number(variations.find((item) => item.id === id)?.amount || 0); });
  return {
    claimNumber: Math.max(Number(project.lastClaimNumber || 0) + 1, Number(project.openingNextClaimNumber || 1)),
    contractProgress,
    variationProgress,
    previousContractProgress: { ...contractProgress },
    previousVariationProgress: { ...variationProgress },
    previousUnapprovedVariationIds,
    previousUnapprovedVariationAmounts,
    previousCertifiedAmount: previous ? previous.status === "assessed" ? Number(previous.certifiedAmount ?? previous.previousCertifiedAmount ?? 0) : Number(previousCalculation?.cumulativeNet ?? previous.previousCertifiedAmount ?? 0) : Number(project.openingPreviousCertifiedAmount || 0),
    previousRetentionWithheld: previous ? previous.status === "assessed" && previous.assessment ? Number(previous.assessment.retentionWithheld || 0) : Number(previousCalculation?.retentionWithheld || 0) : Number(project.openingRetentionWithheld || 0),
    previousRetentionReleased: previous ? previous.status === "assessed" && previous.assessment ? Number(previous.assessment.retentionReleased || 0) : Number(previousCalculation?.retentionReleased || 0) : Number(project.openingRetentionReleased || 0),
  };
}

function calculateLegacyClaim(project: ProjectRecord, claim: CalculationClaim, variations: VariationRecord[]): ClaimCalculation {
  const contractCumulative = money(project.contractLines.reduce((sum, line) => sum + line.value * clampPercent(claim.contractProgress[line.id] ?? 0) / 100, 0));
  const approvedVariationsCumulative = money(variations.filter((item) => item.status === "approved").reduce((sum, item) => sum + variationClaimValue(item) * clampPercent(claim.variationProgress[item.id] ?? 100) / 100, 0));
  const unapprovedVariationsThisClaim = money(variations.filter((item) => item.status === "submitted" && claim.unapprovedVariationIds.includes(item.id)).reduce((sum, item) => sum + item.amount, 0));
  const grossCumulative = money(contractCumulative + approvedVariationsCumulative + unapprovedVariationsThisClaim);
  const retentionBase = money(project.retentionBasis === "workCompleted" ? contractCumulative + approvedVariationsCumulative : grossCumulative);
  const retentionWithheld = money(retentionBase * (project.retentionRate / 100));
  const retentionReleased = money(Math.max(0, claim.retentionRelease));
  const cumulativeNet = money(grossCumulative - retentionWithheld + retentionReleased);
  const previousCertified = money(claim.previousCertifiedAmount || 0);
  const thisClaimExGst = money(cumulativeNet - previousCertified);
  const gst = money(thisClaimExGst * (project.gstRate / 100));
  return { contractCumulative, approvedVariationsCumulative, unapprovedVariationsThisClaim, grossCumulative, retentionBase, retentionWithheld, retentionReleased, cumulativeNet, previousCertified, thisClaimExGst, gst, thisClaimIncGst: money(thisClaimExGst + gst) };
}

export function clampPercent(value: number) {
  return Math.min(100, Math.max(0, Number.isFinite(Number(value)) ? Number(value) : 0));
}
