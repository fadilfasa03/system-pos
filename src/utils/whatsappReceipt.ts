export interface WhatsAppReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface WhatsAppReceiptPayload {
  receiptNumber?: string | null;
  dateStr: string;
  timeStr: string;
  cashierName: string;
  therapistName?: string | null;
  customerName: string;
  items: WhatsAppReceiptItem[];
  subtotal: number;
  discountAmount?: number;
  discountLabel?: string | null;
  grandTotal: number;
  paymentMethod: string;
  cashPaid?: number;
  changeAmount?: number;
  status?: 'Done' | 'Voided' | string;
  voidReason?: string | null;
}

const STORE_NAME = "GENTLEMEN'S BARBERSHOP";
const STORE_ADDRESS = 'Jl. Rodeo Drive No.27 Blok B6, Cikarang Utara, Bekasi';
const STORE_PHONE = '+62 812 8114 7726';
const STORE_IG = '@gentlemensbarbershop.id';

export function isDummyGuestPhone(raw?: string | null): boolean {
  if (!raw) return true;
  const digits = raw.replace(/\D/g, '');
  return digits.length === 0 || /^0+$/.test(digits);
}

/**
 * Normalizes Indonesian phone inputs (e.g. "0812-3456-7890", "+62 812...", "812...")
 * into E.164 digits without "+" ("6281234567890") suitable for https://wa.me/<digits>.
 * Returns null if empty, dummy guest phone, or clearly invalid length.
 */
export function normalizeIndonesianWhatsAppNumber(raw?: string | null): string | null {
  if (!raw || isDummyGuestPhone(raw)) return null;
  let digits = raw.trim().replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}

function formatPaymentMethodLabel(method: string): string {
  if (method === 'Cash') return 'Tunai (Cash)';
  if (method === 'Bank Transfer') return 'Transfer Bank';
  return method || 'Tunai (Cash)';
}

export function formatWhatsAppReceiptText(data: WhatsAppReceiptPayload): string {
  const divider = '────────────────────────';
  const lines: string[] = [];

  lines.push(`*${STORE_NAME}*`);
  lines.push(STORE_ADDRESS);
  lines.push(`WA: ${STORE_PHONE}`);
  lines.push(divider);

  if (data.status === 'Voided') {
    lines.push('*NOTA VOID (DIBATALKAN)*');
  } else {
    lines.push('*STRUK PEMBAYARAN*');
  }

  if (data.receiptNumber) {
    lines.push(`No. Nota : #${data.receiptNumber.toUpperCase()}`);
  }
  lines.push(`Tanggal  : ${data.dateStr} ${data.timeStr} WIB`);
  lines.push(`Kasir    : ${(data.cashierName || 'Front Desk').toUpperCase()}`);
  if (data.therapistName && data.therapistName.trim() && data.therapistName.trim() !== '-') {
    lines.push(`Kapster  : ${data.therapistName.trim()}`);
  }
  lines.push(`Pelanggan: ${data.customerName || 'Walk-in Customer/Guest'}`);
  lines.push(divider);

  lines.push('*Rincian Item:*');
  if (data.items.length > 0) {
    for (const item of data.items) {
      const lineTotal = item.unitPrice * item.quantity;
      lines.push(`• ${item.name} (${item.quantity}x)`);
      lines.push(`  Rp ${lineTotal.toLocaleString('id-ID')}`);
    }
  } else {
    lines.push('• Layanan Barbershop');
  }

  lines.push(divider);
  lines.push(`Subtotal : Rp ${Math.round(data.subtotal).toLocaleString('id-ID')}`);

  if (data.discountAmount && data.discountAmount > 0) {
    const labelSuffix = data.discountLabel ? ` (${data.discountLabel})` : '';
    lines.push(`Diskon   : -Rp ${Math.round(data.discountAmount).toLocaleString('id-ID')}${labelSuffix}`);
  }

  lines.push(`*TOTAL   : Rp ${Math.round(data.grandTotal).toLocaleString('id-ID')}*`);
  lines.push(`Metode   : ${formatPaymentMethodLabel(data.paymentMethod)}`);

  if (data.paymentMethod === 'Cash' && typeof data.cashPaid === 'number' && data.cashPaid > 0) {
    lines.push(`Dibayar  : Rp ${Math.round(data.cashPaid).toLocaleString('id-ID')}`);
    lines.push(`Kembali  : Rp ${Math.max(0, Math.round(data.changeAmount ?? 0)).toLocaleString('id-ID')}`);
  }

  if (data.status === 'Voided' && data.voidReason) {
    lines.push(`Alasan   : ${data.voidReason}`);
  }

  lines.push(divider);
  lines.push('_Terima kasih telah berkunjung!_');
  lines.push(`_Stay Sharp • IG: ${STORE_IG}_`);

  return lines.join('\n');
}

export function buildWhatsAppShareUrl(
  rawPhone: string | null | undefined,
  message: string
): { url: string; normalizedPhone: string | null; invalidPhone: boolean } {
  const trimmed = (rawPhone || '').trim();
  const encodedText = encodeURIComponent(message);

  // Blank phone: open WhatsApp contact picker with pre-filled receipt text
  if (!trimmed || isDummyGuestPhone(trimmed)) {
    return {
      url: `https://wa.me/?text=${encodedText}`,
      normalizedPhone: null,
      invalidPhone: false
    };
  }

  const normalized = normalizeIndonesianWhatsAppNumber(trimmed);
  if (!normalized) {
    return {
      url: '',
      normalizedPhone: null,
      invalidPhone: true
    };
  }

  return {
    url: `https://wa.me/${normalized}?text=${encodedText}`,
    normalizedPhone: normalized,
    invalidPhone: false
  };
}

export async function copyReceiptText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
