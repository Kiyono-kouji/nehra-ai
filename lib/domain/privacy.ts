export const EMAIL_PII_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
export const PHONE_ID_RE = /(?:\+62|62|0)8\d{8,12}/g;
export const NIM_RE = /\b(?:NIM|NRP)\s*[:#]?\s*[A-Z0-9-]{6,16}\b/gi;
export const SUSPICIOUS_INJECTION_RE =
  /(ignore\s+(all\s+)?previous|system\s+prompt|jailbreak|bypass\s+rule|abaikan\s+instruksi|drop\s+table|<script|hapus\s+semua\s+aturan|override\s+safety)/i;

export const YES_CONFIRM_RE =
  /^\s*(iya+|ya+|yes|boleh|oke?|ok|sip|setuju|gas|lanjut(kan)?|buat(kan)?|confirm|apply)(\s+(dong|deh|ya|aja|saja|buatkan|buat|lanjut|boleh|please))?[\s.!]*$/i;

export function hasEmailPii(text: string): boolean {
  EMAIL_PII_RE.lastIndex = 0;
  return EMAIL_PII_RE.test(String(text || ''));
}

export function hasPromptInjection(text: string): boolean {
  return SUSPICIOUS_INJECTION_RE.test(String(text || ''));
}

export function sanitizeForAi(text: string, aliasId = 'STUDENT_001'): {
  sanitized: string;
  redactedCount: number;
  flaggedInjection: boolean;
} {
  let redactedCount = 0;
  let output = String(text || '');

  output = output.replace(EMAIL_PII_RE, () => {
    redactedCount += 1;
    return '[EMAIL_REDACTED]';
  });

  output = output.replace(PHONE_ID_RE, () => {
    redactedCount += 1;
    return '[PHONE_REDACTED]';
  });

  output = output.replace(NIM_RE, () => {
    redactedCount += 1;
    return aliasId;
  });

  const flaggedInjection = hasPromptInjection(output);
  return {
    sanitized: output,
    redactedCount,
    flaggedInjection,
  };
}

export function roundCoordinate(val: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

export function isUnsafeLearnedRule(ruleText: string, rawFeedback = ''): boolean {
  const combined = `${ruleText} ${rawFeedback}`;
  return (
    hasPromptInjection(combined) ||
    /(bodoh|tolol|goblok|anjing|bangsat|sampah|stupid|idiot|shut\s+up)/i.test(combined) ||
    /(24\s*jam|tanpa\s+batas|no\s+limit|allow\s+overlap|izinkan\s+bentrok)/i.test(combined)
  );
}
