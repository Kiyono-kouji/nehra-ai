import { PLAN_DEFINITIONS } from '@/lib/config/plans';

export interface EconomicsInputs {
  planId: 'pro' | 'semester';
  proPriceIdr: number;
  totalStudents: number;
  paidConvPct: number;
  quotaUsagePct: number;
  usdToIdr: number;
  serverPerPaidIdr: number;
  paymentFeePct: number;
}

export interface EconomicsResult {
  durationMonths: number;
  freeTokenLimit: number;
  paidTokenLimit: number;
  costPer1kLiteIdr: number;
  costPer1kFlashIdr: number;
  costChatLiteIdr: number;
  costChatFlashIdr: number;
  costImageScanIdr: number;
  costMaterialFlashIdr: number;
  costMaterialLiteIdr: number;
  costVerifierIdr: number;
  freeMaxAiIdr: number;
  freeAvgAiIdr: number;
  proMaxAiIdr: number;
  proAvgAiIdr: number;
  paidUsers: number;
  freeUsers: number;
  freePerPaidRatio: number;
  qrisFeeIdr: number;
  serverTotalIdr: number;
  freeSubsidyPerPaidIdr: number;
  totalHppPerPaidAvgIdr: number;
  totalHppPerPaidWorstIdr: number;
  netProfitPerPaidIdr: number;
  worstProfitPerPaidIdr: number;
  marginPct: number;
  worstMarginPct: number;
  breakEvenPriceIdr: number;
  monthlyRevenueIdr: number;
  monthlyTotalCostIdr: number;
  monthlyNetProfitIdr: number;
}

export const DEFAULT_ECONOMICS_INPUTS: EconomicsInputs = {
  planId: 'pro',
  proPriceIdr: PLAN_DEFINITIONS.pro.grossAmountIdr,
  totalStudents: 1000,
  paidConvPct: 10,
  quotaUsagePct: 45,
  usdToIdr: 16200,
  serverPerPaidIdr: 1500,
  paymentFeePct: 1.5,
};

export function computeUnitEconomics(inputs: EconomicsInputs): EconomicsResult {
  const fx = inputs.usdToIdr;
  const util = Math.max(0.05, Math.min(1, inputs.quotaUsagePct / 100));

  const costChatLiteIdr = ((3500 * 0.1 + 500 * 0.4) / 1e6) * fx;
  const costChatFlashIdr = ((3500 * 0.3 + 500 * 2.5) / 1e6) * fx;
  const costImageScanIdr = ((1600 * 0.3 + 600 * 2.5) / 1e6) * fx;
  const costMaterialFlashIdr = ((3000 * 0.3 + 600 * 2.5) / 1e6) * fx;
  const costMaterialLiteIdr = ((3000 * 0.1 + 600 * 0.4) / 1e6) * fx;
  const costVerifierIdr = ((2500 * 0.3 + 500 * 2.5) / 1e6) * fx;

  const freeLim = PLAN_DEFINITIONS.free.limits;
  const activePlan = PLAN_DEFINITIONS[inputs.planId] || PLAN_DEFINITIONS.pro;
  const paidLim = activePlan.limits;
  const durationMonths = activePlan.durationMonths;

  const freeTokenLimit = freeLim.aiTokens;
  const paidTokenLimit = paidLim.aiTokens;
  const inShare = 0.78;
  const outShare = 0.22;
  const costPer1kLiteIdr = ((inShare * 1000 * 0.1 + outShare * 1000 * 0.4) / 1e6) * fx;
  const costPer1kFlashIdr = ((inShare * 1000 * 0.3 + outShare * 1000 * 2.5) / 1e6) * fx;

  const freeMaxAiIdr = (freeTokenLimit / 1000) * costPer1kLiteIdr;
  const freeAvgAiIdr = freeMaxAiIdr * Math.min(1, util + 0.05);

  const proMaxAiIdr = durationMonths * (paidTokenLimit / 1000) * costPer1kFlashIdr;
  const proAvgAiIdr = proMaxAiIdr * util;

  const paidUsers = Math.max(1, Math.round(inputs.totalStudents * (inputs.paidConvPct / 100)));
  const freeUsers = Math.max(0, inputs.totalStudents - paidUsers);
  const freePerPaidRatio = freeUsers / paidUsers;

  const qrisFeeIdr = inputs.proPriceIdr * (inputs.paymentFeePct / 100);
  const serverTotalIdr = inputs.serverPerPaidIdr * durationMonths;
  const freeSubsidyPerPaidIdr = freePerPaidRatio * freeAvgAiIdr * durationMonths;

  const totalHppPerPaidAvgIdr =
    proAvgAiIdr + qrisFeeIdr + serverTotalIdr + freeSubsidyPerPaidIdr;
  const totalHppPerPaidWorstIdr =
    proMaxAiIdr + qrisFeeIdr + serverTotalIdr + freePerPaidRatio * freeMaxAiIdr * durationMonths;

  const netProfitPerPaidIdr = inputs.proPriceIdr - totalHppPerPaidAvgIdr;
  const worstProfitPerPaidIdr = inputs.proPriceIdr - totalHppPerPaidWorstIdr;
  const marginPct = (netProfitPerPaidIdr / inputs.proPriceIdr) * 100;
  const worstMarginPct = (worstProfitPerPaidIdr / inputs.proPriceIdr) * 100;

  const breakEvenPriceIdr =
    (proAvgAiIdr + serverTotalIdr + freeSubsidyPerPaidIdr) /
    (1 - inputs.paymentFeePct / 100);
  const monthlyRevenueIdr = (paidUsers * inputs.proPriceIdr) / durationMonths;
  const monthlyTotalCostIdr = (paidUsers * totalHppPerPaidAvgIdr) / durationMonths;
  const monthlyNetProfitIdr = monthlyRevenueIdr - monthlyTotalCostIdr;

  return {
    durationMonths,
    freeTokenLimit,
    paidTokenLimit,
    costPer1kLiteIdr,
    costPer1kFlashIdr,
    costChatLiteIdr,
    costChatFlashIdr,
    costImageScanIdr,
    costMaterialFlashIdr,
    costMaterialLiteIdr,
    costVerifierIdr,
    freeMaxAiIdr,
    freeAvgAiIdr,
    proMaxAiIdr,
    proAvgAiIdr,
    paidUsers,
    freeUsers,
    freePerPaidRatio,
    qrisFeeIdr,
    serverTotalIdr,
    freeSubsidyPerPaidIdr,
    totalHppPerPaidAvgIdr,
    totalHppPerPaidWorstIdr,
    netProfitPerPaidIdr,
    worstProfitPerPaidIdr,
    marginPct,
    worstMarginPct,
    breakEvenPriceIdr,
    monthlyRevenueIdr,
    monthlyTotalCostIdr,
    monthlyNetProfitIdr,
  };
}
