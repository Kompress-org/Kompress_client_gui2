// Parses the verified UTF-8 TSV string produced by the Rust `decode_pay_by_square`
// command (backed by `data-encoding`, `lzma-rust2`, and `crc32fast`).

export type PayBySquarePayment = {
  invoice_id?: string;
  amount?: string;
  currency?: string;
  due_date?: string;
  variable_symbol?: string;
  constant_symbol?: string;
  specific_symbol?: string;
  reference?: string;
  note?: string;
  iban?: string;
  bic?: string;
  beneficiary_name?: string;
  beneficiary_address?: string;
};

export function looksLikePayBySquare(raw: string): boolean {
  const trimmed = raw.trim();
  return /^[0-9A-Va-v]{16,}$/.test(trimmed);
}

function formatCompactDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (!match) return trimmed || undefined;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function parsePayBySquareTsv(tsv: string): PayBySquarePayment | null {
  const cols = tsv.split("\t");
  if (cols.length < 16) return null;

  const invoiceId = cols[0]?.trim() || undefined;
  const paymentCount = Number.parseInt(cols[1] ?? "0", 10);
  if (!Number.isFinite(paymentCount) || paymentCount <= 0) return null;

  const amount = cols[3]?.trim() || undefined;
  const currency = cols[4]?.trim().toUpperCase() || undefined;
  const dueDate = formatCompactDate(cols[5]);
  const variableSymbol = cols[6]?.trim() || undefined;
  const constantSymbol = cols[7]?.trim() || undefined;
  const specificSymbol = cols[8]?.trim() || undefined;
  const reference = cols[9]?.trim() || undefined;
  const note = cols[10]?.trim() || undefined;

  const bankCount = Number.parseInt(cols[11] ?? "0", 10) || 0;
  let idx = 12;
  let iban: string | undefined;
  let bic: string | undefined;
  for (let b = 0; b < bankCount; b++) {
    const bIban = cols[idx]?.trim();
    const bBic = cols[idx + 1]?.trim();
    if (b === 0) {
      iban = bIban || undefined;
      bic = bBic || undefined;
    }
    idx += 2;
  }

  idx += cols[idx] === "1" ? 5 : 1;
  idx += cols[idx] === "1" ? 9 : 1;

  const beneficiaryName = cols[idx]?.trim() || undefined;
  const addrParts = [cols[idx + 1]?.trim(), cols[idx + 2]?.trim()].filter(Boolean);
  const beneficiaryAddress = addrParts.length > 0 ? addrParts.join(", ") : undefined;

  return {
    invoice_id: invoiceId,
    amount,
    currency,
    due_date: dueDate,
    variable_symbol: variableSymbol,
    constant_symbol: constantSymbol,
    specific_symbol: specificSymbol,
    reference,
    note,
    iban,
    bic,
    beneficiary_name: beneficiaryName,
    beneficiary_address: beneficiaryAddress,
  };
}
