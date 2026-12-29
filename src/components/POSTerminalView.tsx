import React, { useState, useEffect, useMemo, useRef } from 'react';
import { RefreshCw, Banknote, AlertCircle, ShoppingBag, Receipt, ClipboardList } from 'lucide-react';
import { Treatment, CartItem, Customer, Discount, CashShift, OfflineTransaction, Therapist } from '../types';
import { safeAddToQueue, saveActiveShift, loadActiveShift, clearActiveShift, openSecureDB, updateQueuedTransactionCustomer } from '../utils/storageEngine';
import { compressImage } from '../lib/imageCompressor';
import { getFlag } from '../utils/featureFlags';
import {
  calculateCustomerTier,
  isWalkinGuestCustomer,
  LOYALTY_THRESHOLDS,
  resolveCustomerDiscount
} from '../utils/loyalty';

// Import newly refactored subcomponents
import ProductCatalog from './pos/ProductCatalog';
import CartPanel from './pos/CartPanel';
import CustomerSelector from './pos/CustomerSelector';
import ReceiptModal from './pos/ReceiptModal';
import TransactionHistoryTab from './pos/TransactionHistoryTab';
import ShiftRecapTab from './pos/ShiftRecapTab';

type PaymentMethod = 'Cash' | 'QRIS' | 'Bank Transfer';
type OfflineVerificationMode = 'sender' | 'photo';

interface POSTerminalViewProps {
  treatments: Treatment[];
  onAddTransaction: (amount: number, updatedCustomersList: Customer[], appointmentId?: string, walkinQueueId?: string) => void;
  onLocalRetailStockDelta?: (deltas: Array<{ serviceId: string; delta: number }>) => Promise<void> | void;
  customers: Customer[];
  therapists?: Therapist[];
  isOnline: boolean;
  onRefreshQueues: () => void;
  preFilledCart?: {
    customerId: string;
    treatmentId?: string;
    appointmentId?: string;
    walkinQueueId?: string;
    therapistId?: string;
  } | null;
  onClearPreFilledCart?: () => void;
  discounts: Discount[];
  currentUser?: {
    id: string;
    email: string;
    nama_lengkap: string;
  };
  isAuthReady: boolean;
  offlineQueue?: any[];
  isMobile?: boolean;
  userRole?: string;
}

const MEANINGLESS_INPUTS = ['', '.', '-', 'test', 'xxx', 'asdf', '0', '00', 'n/a'];
function sanitizeCustomerInput(val: string): string | null {
  const trimmed = val.trim().toLowerCase();
  if (MEANINGLESS_INPUTS.includes(trimmed)) return null;
  if (trimmed.length < 2) return null;
  return val.trim();
}

export default function POSTerminalView({
  treatments,
  onAddTransaction,
  onLocalRetailStockDelta,
  customers,
  therapists = [],
  isOnline,
  onRefreshQueues,
  preFilledCart,
  onClearPreFilledCart,
  discounts,
  currentUser,
  isAuthReady,
  offlineQueue = [],
  isMobile = false,
  userRole = 'Kasir/Front Desk',
}: POSTerminalViewProps) {
  const isOwner = userRole === 'Owner/Manager';
  const [posSubTab, setPosSubTab] = useState<'kasir' | 'history' | 'shifts'>('kasir');

  useEffect(() => {
    if (!isOwner && posSubTab !== 'kasir') {
      setPosSubTab('kasir');
    }
  }, [isOwner, posSubTab]);
  const cleanCashierId = (currentUser?.id && currentUser.id !== 'undefined' && currentUser.id !== 'null' && currentUser.id.trim() !== '')
    ? currentUser.id
    : 'd0000000-0000-0000-0000-000000000001';

  const CHECKOUT_V2_ENABLED = getFlag('CHECKOUT_V2_ENABLED');
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [checkoutCustomerMode, setCheckoutCustomerMode] = useState<'fast' | 'customer'>('fast');
  const [customerNameInput, setCustomerNameInput] = useState('');
  const [customerPhoneInput, setCustomerPhoneInput] = useState('');

  // Checkout V2 Post-Checkout Capture Modal state
  const [isCustomerCaptureOpen, setIsCustomerCaptureOpen] = useState(false);
  const [captureName, setCaptureName] = useState('');
  const [captureWA, setCaptureWA] = useState('');
  const [captureError, setCaptureError] = useState('');
  const [capturedCustomerName, setCapturedCustomerName] = useState('Walk-in Guest');

  // --- Catalog & Cart ---
  const [searchTerm, setSearchTerm] = useState('');
  const [catalogTypeFilter, setCatalogTypeFilter] = useState<'all' | 'service' | 'retail'>('all');

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const backup = sessionStorage.getItem('fsrms_emergency_cart_backup');
      if (backup) {
        const parsed = JSON.parse(backup);
        if (parsed.cart && parsed.cart.length > 0) return parsed.cart;
      }
    } catch (e) { }
    return [];
  });

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(() => {
    try {
      const backup = sessionStorage.getItem('fsrms_emergency_cart_backup');
      if (backup) {
        const parsed = JSON.parse(backup);
        if (parsed.selectedCustomerId) {
          return parsed.selectedCustomerId;
        }
      }
    } catch (e) { }
    return '00000000-0000-0000-0000-000000000000';
  });

  const [selectedTherapistId, setSelectedTherapistId] = useState<string>(() => {
    try {
      const backup = sessionStorage.getItem('fsrms_emergency_cart_backup');
      if (backup) {
        const parsed = JSON.parse(backup);
        sessionStorage.removeItem('fsrms_emergency_cart_backup');
        if (parsed.selectedTherapistId) return parsed.selectedTherapistId;
      }
    } catch (e) { }
    return '';
  });
  const [tipAmountInput, setTipAmountInput] = useState<string>('');

  useEffect(() => {
    if (!selectedTherapistId && tipAmountInput) {
      setTipAmountInput('');
    }
  }, [selectedTherapistId, tipAmountInput]);

  const activeTherapists = useMemo(
    () => therapists.filter((t) => t.is_active),
    [therapists]
  );

  const selectedTherapistName = useMemo(
    () => activeTherapists.find((t) => t.id === selectedTherapistId)?.nama || '',
    [activeTherapists, selectedTherapistId]
  );

  useEffect(() => {
    if (customers.length > 0 && selectedCustomerId && !customers.some((c) => c.id === selectedCustomerId)) {
      setSelectedCustomerId('00000000-0000-0000-0000-000000000000');
    }
  }, [customers, selectedCustomerId]);

  useEffect(() => {
    if (activeTherapists.length > 0 && selectedTherapistId && !activeTherapists.some((t) => t.id === selectedTherapistId)) {
      setSelectedTherapistId('');
    }
  }, [activeTherapists, selectedTherapistId]);

  useEffect(() => {
    if (cart.length > 0) {
      sessionStorage.setItem('fsrms_emergency_cart_backup', JSON.stringify({
        cart,
        selectedCustomerId,
        selectedTherapistId
      }));
    } else {
      sessionStorage.removeItem('fsrms_emergency_cart_backup');
    }
  }, [cart, selectedCustomerId, selectedTherapistId]);

  const [activeAppointmentId, setActiveAppointmentId] = useState<string | undefined>(undefined);
  const [activeWalkinQueueId, setActiveWalkinQueueId] = useState<string | undefined>(undefined);

  // Void Flow States
  const [lastTransactionId, setLastTransactionId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidPin, setVoidPin] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);
  const [isVoiding, setIsVoiding] = useState(false);
  const [showVoidInput, setShowVoidInput] = useState(false);

  // --- Shift / Cash Harian ---
  const [activeShift, setActiveShift] = useState<CashShift | null>(null);
  const [isShiftLoading, setIsShiftLoading] = useState(true);

  const [startingCashInput, setStartingCashInput] = useState('');
  const [operatorNameInput, setOperatorNameInput] = useState('');
  const [actualCashInput, setActualCashInput] = useState('');
  const [closingNotesInput, setClosingNotesInput] = useState('');
  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);

  // Restore activeShift from IndexedDB
  useEffect(() => {
    const restoreShiftFromIDB = async () => {
      try {
        const restored = await loadActiveShift();
        if (restored) {
          setActiveShift(restored as CashShift);
        }
      } catch (err) {
        console.error('[ActiveShift] Failed to restore shift:', err);
      } finally {
        setIsShiftLoading(false);
      }
    };
    restoreShiftFromIDB();
  }, []);

  // Auto-fill operator name
  useEffect(() => {
    const name = currentUser?.nama_lengkap;
    if (name) {
      setOperatorNameInput((prev) => prev === '' ? name : prev);
    }
  }, [currentUser]);

  // Sync Shift state and recalculate expected_cash strictly from this shift's Cash transactions
  const fetchCashShifts = async () => {
    if (!isOnline || !activeShift?.id) return;
    try {
      const { supabase } = await import('../lib/supabaseClient');
      const [{ data, error }, { data: shiftCashTxs }] = await Promise.all([
        supabase
          .from('cash_shifts')
          .select('*')
          .eq('id', activeShift.id)
          .maybeSingle(),
        supabase
          .from('transactions')
          .select('id, total_amount')
          .eq('shift_id', activeShift.id)
          .eq('status', 'Done')
          .eq('payment_method', 'Cash')
      ]);

      if (error) throw error;
      if (data) {
        const seenIds = new Set<string>();
        const onlineShiftCash = (shiftCashTxs || []).reduce((sum, tx: any) => {
          if (tx.id) seenIds.add(tx.id);
          return sum + (Number(tx.total_amount) || 0);
        }, 0);
        const offlineShiftCash = (Array.isArray(offlineQueue) ? offlineQueue : []).reduce((sum, item: any) => {
          if (item.type !== 'CREATE_TRANSACTION' || !item.metadata) return sum;
          if (item.id && seenIds.has(item.id)) return sum;
          if (item.metadata.payment_method !== 'Cash') return sum;
          if (item.metadata.shift_id && item.metadata.shift_id !== data.id) return sum;
          return sum + (Number(item.metadata.total_amount) || 0);
        }, 0);

        const computedExpected = (Number(data.starting_cash) || 0) + onlineShiftCash + offlineShiftCash;
        const syncedShift: CashShift = {
          ...(data as CashShift),
          expected_cash: computedExpected
        };
        setActiveShift(syncedShift);
        await saveActiveShift(syncedShift);
      }
    } catch (err) {
      console.error('Failed to verify shift on server:', err);
    }
  };

  useEffect(() => {
    if (!isAuthReady) return;
    fetchCashShifts();
  }, [isAuthReady, activeShift?.id, isOnline]);

  const isOperatorNameValid = operatorNameInput.trim().length >= 3;
  const isOpenShiftReady = startingCashInput !== '' && isOperatorNameValid && !!isAuthReady;

  const handleOpenShift = async () => {
    if (!isOpenShiftReady) return;
    const shiftId = crypto.randomUUID();
    const operatorName = operatorNameInput.trim();
    const startingCash = parseFloat(startingCashInput);

    const newShiftData: CashShift = {
      id: shiftId,
      cashier_id: cleanCashierId,
      operator_name: operatorName,
      starting_cash: isNaN(startingCash) ? 0 : startingCash,
      expected_cash: isNaN(startingCash) ? 0 : startingCash,
      status: 'Open',
      start_time: new Date().toISOString(),
    };

    setActiveShift(newShiftData);
    await saveActiveShift(newShiftData);

    const payload = {
      id: shiftId,
      cashier_id: cleanCashierId,
      operator_name: operatorName,
      starting_cash: newShiftData.starting_cash,
      expected_cash: newShiftData.expected_cash,
      status: 'Open',
      start_time: newShiftData.start_time
    };

    if (isOnline) {
      try {
        const { supabase } = await import('../lib/supabaseClient');
        const { error } = await supabase.from('cash_shifts').insert(payload);
        if (error) throw error;
      } catch (err: any) {
        console.error('Failed to open shift on server, queuing offline:', err);
        await safeAddToQueue({ type: 'CREATE_CASH_SHIFT', payload });
        onRefreshQueues();
      }
    } else {
      await safeAddToQueue({ type: 'CREATE_CASH_SHIFT', payload });
      onRefreshQueues();
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shift-updated'));
    }
  };

  const handleCloseShift = async () => {
    if (!activeShift?.id || !actualCashInput || !isAuthReady) return;

    const actualCash = parseFloat(actualCashInput);
    const startingCash = Number(activeShift.starting_cash) || 0;
    let expectedCash = Number(activeShift.expected_cash);
    if (isNaN(expectedCash)) expectedCash = startingCash;

    // Recalculate authoritative expected_cash strictly for this shift_id before closing
    const seenIds = new Set<string>();
    let onlineShiftCash = 0;
    if (isOnline) {
      try {
        const { supabase } = await import('../lib/supabaseClient');
        const { data: shiftCashTxs, error: cashErr } = await supabase
          .from('transactions')
          .select('id, total_amount')
          .eq('shift_id', activeShift.id)
          .eq('status', 'Done')
          .eq('payment_method', 'Cash');

        if (!cashErr && Array.isArray(shiftCashTxs)) {
          onlineShiftCash = shiftCashTxs.reduce((sum, tx: any) => {
            if (tx.id) seenIds.add(tx.id);
            return sum + (Number(tx.total_amount) || 0);
          }, 0);
          const offlineShiftCash = (Array.isArray(offlineQueue) ? offlineQueue : []).reduce((sum, item: any) => {
            if (item.type !== 'CREATE_TRANSACTION' || !item.metadata) return sum;
            if (item.id && seenIds.has(item.id)) return sum;
            if (item.metadata.payment_method !== 'Cash') return sum;
            if (item.metadata.shift_id && item.metadata.shift_id !== activeShift.id) return sum;
            return sum + (Number(item.metadata.total_amount) || 0);
          }, 0);
          expectedCash = startingCash + onlineShiftCash + offlineShiftCash;
        }
      } catch (err) {
        console.warn('[CloseShift] Could not fetch online shift cash transactions, using local expected_cash:', err);
      }
    }

    const trimmedNotes = closingNotesInput.trim() || null;
    const payload = {
      id: activeShift.id,
      end_time: new Date().toISOString(),
      actual_cash: isNaN(actualCash) ? 0 : actualCash,
      expected_cash: isNaN(expectedCash) ? 0 : expectedCash,
      closing_notes: trimmedNotes,
      status: 'Closed'
    };

    if (isOnline) {
      try {
        const { supabase } = await import('../lib/supabaseClient');
        const { error } = await supabase
          .from('cash_shifts')
          .update({
            end_time: payload.end_time,
            actual_cash: payload.actual_cash,
            expected_cash: payload.expected_cash,
            closing_notes: payload.closing_notes,
            status: 'Closed'
          })
          .eq('id', payload.id);

        if (error) throw error;
      } catch (err: any) {
        console.error('Failed to close shift, queuing offline:', err);
        await safeAddToQueue({ type: 'CLOSE_CASH_SHIFT', payload });
        onRefreshQueues();
      }
    } else {
      await safeAddToQueue({ type: 'CLOSE_CASH_SHIFT', payload });
      onRefreshQueues();
    }

    await clearActiveShift();
    setActiveShift(null);
    setOperatorNameInput('');
    setActualCashInput('');
    setClosingNotesInput('');
    setIsCloseShiftModalOpen(false);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shift-updated'));
    }
  };

  // Auto-fill draft transaction from appointment or walk-in queue chair
  useEffect(() => {
    if (preFilledCart) {
      setPosSubTab('kasir');
      if (preFilledCart.treatmentId) {
        const treatment = treatments.find((t) => t.id === preFilledCart.treatmentId);
        if (treatment) {
          setCart([{ treatment, quantity: 1 }]);
        }
      }
      if (preFilledCart.customerId) {
        setSelectedCustomerId(preFilledCart.customerId);
      }
      setActiveAppointmentId(preFilledCart.appointmentId);
      setActiveWalkinQueueId(preFilledCart.walkinQueueId);
      if (preFilledCart.therapistId) {
        setSelectedTherapistId(preFilledCart.therapistId);
      }
      if (onClearPreFilledCart) {
        onClearPreFilledCart();
      }
    }
  }, [preFilledCart, treatments]);

  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [offlineVerificationMode, setOfflineVerificationMode] = useState<OfflineVerificationMode>('sender');
  const [senderName, setSenderName] = useState('');

  // Image upload compression
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [compressedImageMeta, setCompressedImageMeta] = useState<{
    originalSizeKB: number;
    sizeKB: number;
    base64: string;
  } | null>(null);

  const [isCheckoutSuccessOpen, setIsCheckoutSuccessOpen] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const isCheckingOutRef = useRef(false);

  const fallbackCustomer: Customer = {
    id: '00000000-0000-0000-0000-000000000000',
    name: 'Walk-in Customer/Guest',
    phone: '000000000000',
    totalVisits: 0,
    joinDate: '',
    tier: 'Silver'
  };

  const activeCustomer = useMemo(() => {
    if (CHECKOUT_V2_ENABLED) {
      if (checkoutCustomerMode === 'fast') {
        return {
          id: '00000000-0000-0000-0000-000000000000',
          name: 'Tamu/Guest',
          phone: '',
          totalVisits: 0,
          joinDate: '',
          tier: 'Silver' as const
        };
      } else {
        const sanitizedPhone = sanitizeCustomerInput(customerPhoneInput);
        const matched = sanitizedPhone ? customers.find((c) => c.phone === sanitizedPhone) : null;
        if (matched) return matched;

        const sanitizedName = sanitizeCustomerInput(customerNameInput);
        return {
          id: '00000000-0000-0000-0000-000000000000',
          name: sanitizedName || 'Tamu/Guest',
          phone: sanitizedPhone || '',
          totalVisits: 0,
          joinDate: '',
          tier: 'Silver' as const
        };
      }
    }
    return customers.find((c) => c.id === selectedCustomerId) || customers[0] || fallbackCustomer;
  }, [CHECKOUT_V2_ENABLED, checkoutCustomerMode, customerPhoneInput, customerNameInput, customers, selectedCustomerId, fallbackCustomer]);

  const requiresOfflineVerification = !isOnline && paymentMethod !== 'Cash';

  const isOfflineVerificationSatisfied = useMemo(() => {
    if (!requiresOfflineVerification) return true;
    if (offlineVerificationMode === 'sender') return senderName.trim().length > 0;
    if (offlineVerificationMode === 'photo') return compressedImageMeta !== null;
    return false;
  }, [requiresOfflineVerification, offlineVerificationMode, senderName, compressedImageMeta]);

  const hasPendingClose = useMemo(() => {
    return Array.isArray(offlineQueue) && offlineQueue.some(item => item.type === 'CLOSE_CASH_SHIFT');
  }, [offlineQueue]);

  const hasServiceInCart = useMemo(
    () => cart.some((item) => item.treatment.item_type !== 'retail'),
    [cart]
  );

  const isTherapistRequiredMissing = hasServiceInCart && activeTherapists.length > 0 && !selectedTherapistId;

  const isCheckoutDisabled =
    cart.length === 0 ||
    isTherapistRequiredMissing ||
    !isOfflineVerificationSatisfied ||
    hasPendingClose ||
    isCheckingOut ||
    isCheckoutSuccessOpen ||
    isCustomerCaptureOpen;

  // Cart operations
  const addToCart = (treatment: Treatment) => {
    if (!treatment.availableOffline) return;
    const isRetail = treatment.item_type === 'retail';
    const maxStock = isRetail ? Math.max(0, treatment.stock_qty ?? 0) : Infinity;
    if (isRetail && maxStock <= 0) return;

    setCart((prev) => {
      const existing = prev.find((item) => item.treatment.id === treatment.id);
      if (existing) {
        if (isRetail && existing.quantity >= maxStock) return prev;
        return prev.map((item) =>
          item.treatment.id === treatment.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { treatment, quantity: 1 }];
    });
  };

  const removeFromCart = (treatmentId: string) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.treatment.id === treatmentId);
      if (existing && existing.quantity > 1) {
        return prev.map((item) =>
          item.treatment.id === treatmentId ? { ...item, quantity: item.quantity - 1 } : item
        );
      }
      return prev.filter((item) => item.treatment.id !== treatmentId);
    });
  };

  // Totals calculations
  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.treatment.harga_jual * item.quantity, 0),
    [cart]
  );

  const activeDiscount = useMemo(
    () => resolveCustomerDiscount(activeCustomer, discounts),
    [activeCustomer, discounts]
  );

  const discountAmount = useMemo(() => {
    if (!activeDiscount) return 0;
    const rawDiscount = activeDiscount.tipe === 'percentage'
      ? (subtotal * activeDiscount.nilai) / 100
      : activeDiscount.nilai;
    return Math.round(rawDiscount);
  }, [subtotal, activeDiscount]);

  const grandTotal = useMemo(() => {
    const rawGrandTotal = subtotal - discountAmount;
    return Math.max(0, Math.round(rawGrandTotal));
  }, [subtotal, discountAmount]);

  const filteredTreatments = useMemo(
    () => {
      const q = searchTerm.trim().toLowerCase();
      return treatments.filter((t) => {
        const isRetail = t.item_type === 'retail';
        if (catalogTypeFilter === 'service' && isRetail) return false;
        if (catalogTypeFilter === 'retail' && !isRetail) return false;
        if (!q) return true;
        return (
          t.nama_layanan.toLowerCase().includes(q) ||
          t.kategori.toLowerCase().includes(q) ||
          (t.sku ? t.sku.toLowerCase().includes(q) : false)
        );
      });
    },
    [treatments, searchTerm, catalogTypeFilter]
  );

  const triggerFileSelect = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressing(true);
    try {
      const result = await compressImage(file);
      setCompressedImageMeta({
        originalSizeKB: result.originalSizeKB,
        sizeKB: result.sizeKB,
        base64: result.base64,
      });
    } catch (err) {
      console.error('Compression failed:', err);
    } finally {
      setIsCompressing(false);
    }
  };

  const handleCheckout = async () => {
    // Synchronous ref lock prevents double-submit from rapid double-taps before React re-renders
    if (isCheckingOutRef.current || cart.length === 0 || isCheckoutSuccessOpen || isCustomerCaptureOpen) {
      return;
    }
    isCheckingOutRef.current = true;
    setIsCheckingOut(true);

    try {
    const txId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const sessionId = crypto.randomUUID();

    const cartItems = cart.map((item) => ({
      service_id: item.treatment.id,
      nama_layanan: item.treatment.nama_layanan,
      harga_jual: item.treatment.harga_jual,
      quantity: item.quantity,
      item_type: item.treatment.item_type || 'service'
    }));

    const finalCustomerId = CHECKOUT_V2_ENABLED
      ? null
      : (selectedCustomerId || activeCustomer.id || '00000000-0000-0000-0000-000000000000');
    const finalCustomerName = CHECKOUT_V2_ENABLED ? null : activeCustomer.name;
    const finalCustomerPhone = CHECKOUT_V2_ENABLED ? null : null;

    const sanitizedTipAmount = selectedTherapistId
      ? Math.max(0, Math.round(Number(tipAmountInput) || 0))
      : 0;

    const tx: OfflineTransaction = {
      id: txId,
      session_id: sessionId,
      customer_id: finalCustomerId,
      customer_name: finalCustomerName,
      customer_phone: finalCustomerPhone,
      processed_by: cleanCashierId,
      shift_id: activeShift?.id || null,
      therapist_id: selectedTherapistId || null,
      operator_name: activeShift?.operator_name || undefined,
      appointment_id: activeAppointmentId,
      discount_id: activeDiscount?.id || undefined,
      discount_amount: discountAmount,
      tip_amount: sanitizedTipAmount,
      payment_method: paymentMethod,
      offline_sender: requiresOfflineVerification && offlineVerificationMode === 'sender' ? senderName.trim() : undefined,
      offline_media: requiresOfflineVerification && offlineVerificationMode === 'photo' && compressedImageMeta ? compressedImageMeta.base64 : undefined,
      status: 'Done',
      total_amount: grandTotal,
      created_at: nowIso,
      cart: cartItems,
      items: cartItems.map(item => ({
        service_id: item.service_id,
        price_at_sale: item.harga_jual,
        quantity: item.quantity
      }))
    };

    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('fsrms_last_tx_debug', JSON.stringify(tx));
    }

    let updatedCusts = [...customers];

    if (isOnline) {
      try {
        const { supabase } = await import('../lib/supabaseClient');

        // Ensure active shift exists in DB before inserting transaction with shift_id FK
        if (activeShift?.id) {
          await supabase.from('cash_shifts').upsert({
            id: activeShift.id,
            cashier_id: activeShift.cashier_id || cleanCashierId,
            operator_name: activeShift.operator_name || null,
            starting_cash: activeShift.starting_cash ?? 0,
            expected_cash: activeShift.expected_cash ?? activeShift.starting_cash ?? 0,
            status: activeShift.status || 'Open',
            start_time: activeShift.start_time || nowIso
          }, { onConflict: 'id', ignoreDuplicates: true });
        }

        const txInsertPayload = {
          id: tx.id,
          session_id: tx.session_id,
          customer_id: tx.customer_id,
          customer_name: tx.customer_name,
          customer_phone: tx.customer_phone,
          processed_by: tx.processed_by,
          shift_id: tx.shift_id || null,
          therapist_id: tx.therapist_id || null,
          appointment_id: tx.appointment_id || null,
          discount_id: tx.discount_id || null,
          discount_amount: tx.discount_amount,
          tip_amount: tx.tip_amount || 0,
          payment_method: tx.payment_method,
          offline_sender: tx.offline_sender || null,
          offline_media: tx.offline_media || null,
          status: 'Draft',
          total_amount: tx.total_amount,
          created_at: tx.created_at
        };

        let { error: txErr } = await supabase.from('transactions').insert(txInsertPayload);

        // Auto-recover if customer_id does not exist in cloud DB (stale cached customer FK 23503)
        if (txErr && txErr.code === '23503' && txErr.message?.includes('transactions_customer_id_fkey')) {
          console.warn('[Checkout] customer_id not found in cloud DB, falling back to Walk-in Customer/Guest');
          tx.customer_id = '00000000-0000-0000-0000-000000000000';
          const retryRes = await supabase.from('transactions').insert({
            ...txInsertPayload,
            customer_id: '00000000-0000-0000-0000-000000000000'
          });
          txErr = retryRes.error;
        }

        if (txErr && txErr.code === '23503' && txErr.message?.includes('transactions_therapist_id_fkey')) {
          console.warn('[Checkout] therapist_id not found in cloud DB, retrying without therapist_id');
          tx.therapist_id = null;
          const retryRes = await supabase.from('transactions').insert({
            ...txInsertPayload,
            customer_id: tx.customer_id,
            therapist_id: null
          });
          txErr = retryRes.error;
        }

        if (txErr) throw txErr;

        const itemsToInsert = tx.items.map(item => ({
          transaction_id: tx.id,
          service_id: item.service_id,
          price_at_sale: item.price_at_sale,
          quantity: item.quantity
        }));

        const { error: itemsErr } = await supabase.from('transaction_items').insert(itemsToInsert);
        if (itemsErr) throw itemsErr;

        const { error: statusErr } = await supabase
          .from('transactions')
          .update({ status: 'Done' })
          .eq('id', tx.id);
        if (statusErr) throw statusErr;

        if (tx.appointment_id) {
          const payload = { status: 'Done' };
          await supabase.from('appointments').update(payload).eq('id', tx.appointment_id);
        }

        if (activeWalkinQueueId) {
          await supabase
            .from('walkin_queue')
            .update({ status: 'Done', completed_at: nowIso })
            .eq('id', activeWalkinQueueId);
        }

        if (finalCustomerId && !isWalkinGuestCustomer(finalCustomerId)) {
          updatedCusts = updatedCusts.map((c) => {
            if (c.id === finalCustomerId) {
              const visits = (c.totalVisits || 0) + 1;
              const currentOmset = (c.totalOmset || 0) + grandTotal;
              const nextTier = calculateCustomerTier(visits, currentOmset, finalCustomerId);
              const nextDiscountId =
                nextTier === 'Platinum'
                  ? LOYALTY_THRESHOLDS.Platinum.discountId
                  : nextTier === 'Gold'
                    ? LOYALTY_THRESHOLDS.Gold.discountId
                    : undefined;
              return { ...c, totalVisits: visits, totalOmset: currentOmset, tier: nextTier, discount_id: nextDiscountId };
            }
            return c;
          });
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('global-sync-complete'));
        }

      } catch (err) {
        console.error('Online checkout failed, queuing offline:', err);
        await safeAddToQueue({ type: 'CREATE_TRANSACTION', payload: tx });
        onRefreshQueues();
      }
    } else {
      await safeAddToQueue({ type: 'CREATE_TRANSACTION', payload: tx });
      onRefreshQueues();
    }

    onAddTransaction(grandTotal, updatedCusts, activeAppointmentId, activeWalkinQueueId);

    // Immediately reflect retail stock deduction in local UI/cache (online sync also reconciles via fetchServices)
    const retailDeltas = cart
      .filter((item) => item.treatment.item_type === 'retail')
      .map((item) => ({ serviceId: item.treatment.id, delta: -item.quantity }));
    if (retailDeltas.length > 0 && onLocalRetailStockDelta) {
      await onLocalRetailStockDelta(retailDeltas);
    }

    // Keep active shift's expected_cash in sync for Cash payments (both online and offline)
    if (paymentMethod === 'Cash' && activeShift?.id) {
      const nextExpectedCash = (Number(activeShift.expected_cash) || Number(activeShift.starting_cash) || 0) + grandTotal;
      const updatedShift: CashShift = {
        ...activeShift,
        expected_cash: nextExpectedCash
      };
      setActiveShift(updatedShift);
      await saveActiveShift(updatedShift);

      if (isOnline) {
        try {
          const { supabase } = await import('../lib/supabaseClient');
          await supabase
            .from('cash_shifts')
            .update({ expected_cash: nextExpectedCash })
            .eq('id', activeShift.id);
        } catch (shiftErr) {
          console.warn('[Checkout] Failed to sync cash_shifts.expected_cash:', shiftErr);
        }
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shift-updated'));
      }
    }

    setLastTransactionId(tx.id);
    if (CHECKOUT_V2_ENABLED) {
      setCapturedCustomerName('Walk-in Guest');
      setCaptureName('');
      setCaptureWA('');
      setCaptureError('');
      setIsCustomerCaptureOpen(true);
    } else {
      setIsCheckoutSuccessOpen(true);
    }
    } finally {
      isCheckingOutRef.current = false;
      setIsCheckingOut(false);
    }
  };

  const handleSkipCapture = () => {
    setIsCustomerCaptureOpen(false);
    setIsCheckoutSuccessOpen(true);
  };

  const handleSaveCapture = async () => {
    setCaptureError('');
    const sanitizedName = sanitizeCustomerInput(captureName);
    const sanitizedWA = sanitizeCustomerInput(captureWA);
    const nameVal = sanitizedName || '';
    const waVal = sanitizedWA ? sanitizedWA.trim().replace(/\D/g, '') : '';

    if (!nameVal && !waVal) {
      handleSkipCapture();
      return;
    }

    if (sanitizedWA && !/^08\d{8,12}$/.test(waVal)) {
      setCaptureError('Format WhatsApp tidak valid (Gunakan format 08xxxxxxxxxx, 10-14 digit).');
      return;
    }

    try {
      let finalCustId: string | null = null;
      let finalCustName: string = '';
      let finalCustPhone: string | null = null;

      if (waVal) {
        const matched = customers.find((c) => c.phone.replace(/\D/g, '') === waVal);
        if (matched) {
          finalCustId = matched.id;
          finalCustName = matched.name;
          finalCustPhone = matched.phone;
        }
      }

      if (!finalCustId) {
        finalCustId = crypto.randomUUID();
        finalCustPhone = waVal || null;
        finalCustName = nameVal || 'WhatsApp Customer';
        const isPartial = !waVal;

        const newCustomer: Customer = {
          id: finalCustId,
          name: finalCustName,
          phone: finalCustPhone || '',
          totalVisits: 1,
          totalOmset: grandTotal,
          tier: 'Silver' as const,
          customer_type: isPartial ? 'PARTIAL' : 'STANDARD'
        };

        const db = await openSecureDB();
        const cacheTx = db.transaction('LOCAL_CUSTOMER_CACHE', 'readwrite');
        await cacheTx.objectStore('LOCAL_CUSTOMER_CACHE').put(newCustomer);
        await cacheTx.done;

        await safeAddToQueue({ type: 'CREATE_CUSTOMER', payload: newCustomer });
        window.dispatchEvent(new CustomEvent('customer-created'));
      }

      if (lastTransactionId) {
        await updateQueuedTransactionCustomer(lastTransactionId, finalCustId, finalCustName, finalCustPhone);

        if (typeof sessionStorage !== 'undefined') {
          const debugTxStr = sessionStorage.getItem('fsrms_last_tx_debug');
          if (debugTxStr) {
            const debugTx = JSON.parse(debugTxStr);
            if (debugTx.id === lastTransactionId) {
              debugTx.customer_id = finalCustId;
              debugTx.customer_name = finalCustName;
              debugTx.customer_phone = finalCustPhone;
              sessionStorage.setItem('fsrms_last_tx_debug', JSON.stringify(debugTx));
            }
          }
        }

        if (isOnline) {
          const { supabase } = await import('../lib/supabaseClient');
          await supabase
            .from('transactions')
            .update({
              customer_id: finalCustId,
              customer_name: finalCustName,
              customer_phone: finalCustPhone
            })
            .eq('id', lastTransactionId);
        }
      }

      setCapturedCustomerName(finalCustName);
      setIsCustomerCaptureOpen(false);
      setIsCheckoutSuccessOpen(true);

      if (isOnline) {
        window.dispatchEvent(new CustomEvent('global-sync-complete'));
      }
    } catch (err: any) {
      setCaptureError(err.message || 'Terjadi kesalahan saat menyimpan data pelanggan.');
    }
  };

  const handleCloseReceipt = () => {
    setIsCheckoutSuccessOpen(false);
    setCart([]);
    setSelectedTherapistId('');
    setTipAmountInput('');
    setSenderName('');
    setCompressedImageMeta(null);
    setActiveAppointmentId(undefined);
    setActiveWalkinQueueId(undefined);
    setLastTransactionId(null);
    setVoidReason('');
    setVoidPin('');
    setVoidError(null);
    setShowVoidInput(false);
  };

  const handleVoidCashInActiveShift = async (amount: number) => {
    if (!activeShift?.id || !amount) return;
    const startingCash = Number(activeShift.starting_cash) || 0;
    const nextExpectedCash = Math.max(
      startingCash,
      (Number(activeShift.expected_cash) || startingCash) - amount
    );
    const updatedShift: CashShift = {
      ...activeShift,
      expected_cash: nextExpectedCash
    };
    setActiveShift(updatedShift);
    await saveActiveShift(updatedShift);

    if (isOnline) {
      try {
        const { supabase } = await import('../lib/supabaseClient');
        await supabase
          .from('cash_shifts')
          .update({ expected_cash: nextExpectedCash })
          .eq('id', activeShift.id);
      } catch (err) {
        console.warn('[VoidHistory] Failed to sync cash_shifts.expected_cash:', err);
      }
    }
  };

  const handleVoidTransaction = async () => {
    if (!lastTransactionId || !voidReason.trim()) return;
    const isOwnerRole = userRole === 'Owner/Manager';
    const cleanPin = voidPin.replace(/\D/g, '');
    if (!isOwnerRole && cleanPin.length !== 6) {
      setVoidError('Masukkan PIN atau Kode Void 6 digit dari Owner.');
      return;
    }

    setVoidError(null);
    setIsVoiding(true);
    try {
      if (!isOnline) {
        setVoidError('Anda sedang offline. Void hanya dapat dilakukan secara online.');
        return;
      }

      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase.rpc('void_transaction_with_pin', {
        p_tx_id: lastTransactionId,
        p_reason: voidReason.trim(),
        p_pin: isOwnerRole ? null : cleanPin,
        p_actor_id: currentUser?.id || null
      });

      if (error) throw error;
      const res = Array.isArray(data) ? data[0] : data;
      if (!res?.success) {
        setVoidError(res?.message || 'Otorisasi void ditolak.');
        setVoidPin('');
        return;
      }

      // Roll back active shift expected_cash when a Cash transaction is voided
      if (paymentMethod === 'Cash' && activeShift?.id) {
        const startingCash = Number(activeShift.starting_cash) || 0;
        const nextExpectedCash = Math.max(
          startingCash,
          (Number(activeShift.expected_cash) || startingCash) - grandTotal
        );
        const updatedShift: CashShift = {
          ...activeShift,
          expected_cash: nextExpectedCash
        };
        setActiveShift(updatedShift);
        await saveActiveShift(updatedShift);
        await supabase
          .from('cash_shifts')
          .update({ expected_cash: nextExpectedCash })
          .eq('id', activeShift.id);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shift-updated'));
        window.dispatchEvent(new CustomEvent('global-sync-complete'));
      }

      const approverLabel = res.approved_by_name ? ` (Disetujui: ${res.approved_by_name})` : '';
      alert(`Transaksi berhasil di-void${approverLabel}.`);
      handleCloseReceipt();
    } catch (err: any) {
      console.error('Failed to void transaction:', err);
      setVoidError(err?.message || 'Gagal melakukan void transaksi.');
    } finally {
      setIsVoiding(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-4 h-auto lg:h-full lg:min-h-[560px] max-w-[1280px] mx-auto w-full bg-[#F2E7D8] font-sans relative" id="pos-terminal-view">
      {/* Print stylesheet (mounted across Kasir & Riwayat Transaksi for thermal reprint) */}
      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          body * {
            visibility: hidden !important;
            background: none !important;
            box-shadow: none !important;
          }
          #thermal-receipt-area,
          #thermal-receipt-area * {
            visibility: visible !important;
          }
          #thermal-receipt-area {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 58mm !important;
            max-height: none !important;
            overflow: visible !important;
            padding: 2mm !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: white !important;
            font-family: Georgia, serif !important;
          }
          #thermal-receipt-area[data-paper-size="80mm"] {
            width: 80mm !important;
            padding: 3mm !important;
          }
          #thermal-receipt-area * {
            color: black !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          #thermal-receipt-area .font-mono,
          #thermal-receipt-area .font-mono * {
            font-family: 'Courier New', Courier, monospace !important;
          }
        }
      `}} />

      {/* Sub-tab Navigation Bar (Owner Only: Kasir POS | Riwayat Transaksi | Rekap Shift) + Shift Status */}
      <div className={`flex flex-wrap items-center gap-3 flex-shrink-0 no-print ${isOwner ? 'justify-between' : 'justify-end'}`}>
        {isOwner && (
          <div className="inline-flex items-center gap-1 bg-[#EFE3D3] p-1 rounded-xl border border-[#DFCEB8] shadow-xs">
            <button
              type="button"
              id="pos-subtab-kasir"
              onClick={() => setPosSubTab('kasir')}
              className={`px-4 min-h-[44px] py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                posSubTab === 'kasir'
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                  : 'text-[#6E5A4B] hover:text-[#141414] hover:bg-[#FCF9F4]'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Kasir POS</span>
            </button>
            <button
              type="button"
              id="pos-subtab-history"
              onClick={() => setPosSubTab('history')}
              className={`px-4 min-h-[44px] py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                posSubTab === 'history'
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                  : 'text-[#6E5A4B] hover:text-[#141414] hover:bg-[#FCF9F4]'
              }`}
            >
              <Receipt className="w-4 h-4" />
              <span>Riwayat Transaksi</span>
            </button>
            <button
              type="button"
              id="pos-subtab-shifts"
              onClick={() => setPosSubTab('shifts')}
              className={`px-4 min-h-[44px] py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                posSubTab === 'shifts'
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                  : 'text-[#6E5A4B] hover:text-[#141414] hover:bg-[#FCF9F4]'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              <span>Rekap Shift</span>
            </button>
          </div>
        )}

        <div className="text-sm font-semibold text-[#6E5A4B] flex items-center gap-2">
          {activeShift ? (
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#FCF9F4] border border-[#DFCEB8] text-[#4A3323]">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 flex-shrink-0" />
              Shift Aktif: <strong className="text-[#141414]">{activeShift.operator_name || currentUser?.nama_lengkap || 'Kasir'}</strong>
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#FAF5EE] border border-[#DFCEB8] text-[#6E5A4B]">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 flex-shrink-0" />
              Shift Kasir Belum Dibuka
            </span>
          )}
        </div>
      </div>

      {isOwner && posSubTab === 'history' ? (
        <TransactionHistoryTab
          isOnline={isOnline}
          userRole={userRole}
          activeShift={activeShift}
          currentUser={currentUser}
          offlineQueue={offlineQueue}
          treatments={treatments}
          therapists={therapists}
          customers={customers}
          onVoidCashInActiveShift={handleVoidCashInActiveShift}
        />
      ) : isOwner && posSubTab === 'shifts' ? (
        <ShiftRecapTab
          isOnline={isOnline}
          userRole={userRole}
          activeShift={activeShift}
          offlineQueue={offlineQueue}
        />
      ) : isShiftLoading ? (
        <div className="flex-1 flex items-center justify-center bg-[#F2E7D8]">
          <div className="flex flex-col items-center gap-3 text-[#6E5A4B]">
            <RefreshCw className="w-7 h-7 animate-spin text-[#6F4E37]" />
            <p className="text-xs font-bold text-[#141414]">Memuat sesi shift...</p>
          </div>
        </div>
      ) : !activeShift ? (
        <div className="flex-1 flex flex-col items-center justify-center py-6 px-2 sm:p-6 w-full font-sans bg-[#F2E7D8]">
          <div className="max-w-lg w-full bg-[#FCF9F4] p-6 sm:p-8 rounded-3xl shadow-premium-lg border border-[#DFCEB8] text-center space-y-6">
            <div className="w-16 h-16 bg-[#6F4E37] rounded-2xl flex items-center justify-center mx-auto text-[#FCF9F4] mb-2 shadow-[0_8px_24px_rgba(111,78,55,0.28)] border border-[#6F4E37]/20">
              <Banknote className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#141414] font-display">Buka Shift Kasir</h2>
              <p className="text-base text-[#6E5A4B] font-normal leading-relaxed mt-2">
                Deklarasikan identitas kasir bertugas dan saldo kas awal laci sebelum melayani transaksi penjualan.
              </p>
            </div>

            {/* Cashier Name Input */}
            <div className="space-y-2 text-left">
              <label htmlFor="operator-name-input" className="text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                Nama Lengkap Kasir/Operator <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                id="operator-name-input"
                value={operatorNameInput}
                onChange={(e) => setOperatorNameInput(e.target.value)}
                placeholder="Masukkan nama operator..."
                className={`w-full min-h-[48px] bg-[#FAF5EE] border rounded-xl py-3 px-4 text-base font-semibold text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37] focus:ring-2 focus:ring-[rgba(111,78,55,0.18)] transition-all ${
                  operatorNameInput.length > 0 && !isOperatorNameValid
                    ? 'border-red-500'
                    : 'border-[#DFCEB8]'
                }`}
              />
              {operatorNameInput.length > 0 && !isOperatorNameValid && (
                <p className="text-sm text-red-600 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" /> Nama minimal 3 karakter.
                </p>
              )}
            </div>

            {/* Saldo Awal Kas Input */}
            <div className="space-y-2 text-left">
              <label htmlFor="starting-cash-input" className="text-xs font-bold uppercase tracking-wider text-[#4A3323]">Saldo Awal Kas Laci</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-bold text-[#6E5A4B]">Rp</span>
                <input
                  type="number"
                  id="starting-cash-input"
                  value={startingCashInput}
                  onChange={(e) => setStartingCashInput(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl py-3 pl-12 pr-4 text-base font-mono text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37] focus:ring-2 focus:ring-[rgba(111,78,55,0.18)] transition-all"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenShift}
              disabled={!isOpenShiftReady}
              id="open-shift-btn"
              className="w-full min-h-[50px] bg-[#6F4E37] text-[#FCF9F4] font-bold uppercase tracking-wider text-sm py-3.5 rounded-full hover:bg-[#583C29] shadow-[0_4px_20px_rgba(111,78,55,0.32)] hover:shadow-[0_6px_28px_rgba(111,78,55,0.42)] active:translate-y-0 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none cursor-pointer"
            >
              Buka Shift &amp; Jualan
            </button>

            {!isOpenShiftReady && (
              <p className="text-xs text-red-600 font-bold uppercase tracking-wider -mt-2">
                {!isOperatorNameValid ? 'Lengkapi nama operator kasir.' : 'Saldo laci wajib dideklarasikan.'}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row gap-5 min-h-0 lg:overflow-hidden relative">
          {/* Hidden File Upload Capturer */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            capture="environment"
            className="hidden"
          />

          {/* LEFT COLUMN: Product / Service Catalog */}
          <div className="flex-1 min-w-0 lg:overflow-y-auto">
            <ProductCatalog
              filteredTreatments={filteredTreatments}
              cart={cart}
              addToCart={addToCart}
              searchTerm={searchTerm}
              setSearchTerm={setSearchTerm}
              catalogTypeFilter={catalogTypeFilter}
              setCatalogTypeFilter={setCatalogTypeFilter}
              onOpenCloseShift={() => setIsCloseShiftModalOpen(true)}
            />
          </div>

      {/* RIGHT COLUMN: Cart Panel (Full width di tablet potret, Statis samping di lanskap/laptop, Bottom Sheet di HP) */}
      {!isMobile ? (
        <div className="w-full lg:w-[344px] xl:w-[400px] flex-shrink-0 lg:h-full lg:min-h-0">
          <CartPanel
            cart={cart}
            removeFromCart={removeFromCart}
            subtotal={subtotal}
            discountAmount={discountAmount}
            activeDiscount={activeDiscount}
            grandTotal={grandTotal}
            activeCustomer={activeCustomer}
            selectedCustomerId={selectedCustomerId}
            setSelectedCustomerId={setSelectedCustomerId}
            customers={customers}
            therapists={therapists}
            selectedTherapistId={selectedTherapistId}
            setSelectedTherapistId={setSelectedTherapistId}
            tipAmountInput={tipAmountInput}
            setTipAmountInput={setTipAmountInput}
            hasServiceInCart={hasServiceInCart}
            CHECKOUT_V2_ENABLED={CHECKOUT_V2_ENABLED}
            isCheckoutDisabled={isCheckoutDisabled}
            isCheckingOut={isCheckingOut}
            hasPendingClose={hasPendingClose}
            requiresOfflineVerification={requiresOfflineVerification}
            offlineVerificationMode={offlineVerificationMode}
            setOfflineVerificationMode={setOfflineVerificationMode}
            senderName={senderName}
            setSenderName={setSenderName}
            compressedImageMeta={compressedImageMeta}
            isCompressing={isCompressing}
            triggerFileSelect={triggerFileSelect}
            handleCheckout={handleCheckout}
            paymentMethod={paymentMethod}
            setPaymentMethod={setPaymentMethod}
            isOnline={isOnline}
          />
        </div>
      ) : (
        isMobileCartOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-xs animate-fade-in">
            <div className="absolute inset-0" onClick={() => setIsMobileCartOpen(false)} />
            <div className="relative bg-[#FCF9F4] border-t border-[#DFCEB8] rounded-t-3xl shadow-2xl flex flex-col h-[85vh] z-50">
              <div className="px-6 py-4 border-b border-[#DFCEB8] flex justify-between items-center flex-shrink-0 bg-[#FAF5EE] rounded-t-3xl">
                <div>
                  <h3 className="text-sm font-bold text-[#141414] uppercase tracking-wider">Keranjang Belanja</h3>
                  <span className="text-[10px] text-[#6E5A4B]">Total: {cart.length} item layanan</span>
                </div>
                <button 
                  type="button"
                  aria-label="Tutup keranjang belanja"
                  onClick={() => setIsMobileCartOpen(false)} 
                  className="text-[#6E5A4B] hover:text-[#141414] font-bold bg-[#FCF9F4] border border-[#DFCEB8] rounded-full min-w-[44px] min-h-[44px] flex items-center justify-center shadow-sm cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 pb-20">
                <CartPanel
                  cart={cart}
                  removeFromCart={removeFromCart}
                  subtotal={subtotal}
                  discountAmount={discountAmount}
                  activeDiscount={activeDiscount}
                  grandTotal={grandTotal}
                  activeCustomer={activeCustomer}
                  selectedCustomerId={selectedCustomerId}
                  setSelectedCustomerId={setSelectedCustomerId}
                  customers={customers}
                  therapists={therapists}
                  selectedTherapistId={selectedTherapistId}
                  setSelectedTherapistId={setSelectedTherapistId}
                  tipAmountInput={tipAmountInput}
                  setTipAmountInput={setTipAmountInput}
                  hasServiceInCart={hasServiceInCart}
                  CHECKOUT_V2_ENABLED={CHECKOUT_V2_ENABLED}
                  isCheckoutDisabled={isCheckoutDisabled}
                  isCheckingOut={isCheckingOut}
                  hasPendingClose={hasPendingClose}
                  requiresOfflineVerification={requiresOfflineVerification}
                  offlineVerificationMode={offlineVerificationMode}
                  setOfflineVerificationMode={setOfflineVerificationMode}
                  senderName={senderName}
                  setSenderName={setSenderName}
                  compressedImageMeta={compressedImageMeta}
                  isCompressing={isCompressing}
                  triggerFileSelect={triggerFileSelect}
                  handleCheckout={async () => {
                    await handleCheckout();
                    setIsMobileCartOpen(false);
                  }}
                  paymentMethod={paymentMethod}
                  setPaymentMethod={setPaymentMethod}
                  isOnline={isOnline}
                />
              </div>
            </div>
          </div>
        )
      )}

      {/* Floating Action Button (FAB) Keranjang di Mobile */}
      {isMobile && cart.length > 0 && !isMobileCartOpen && (
        <button 
          onClick={() => setIsMobileCartOpen(true)}
          className="fixed bottom-20 right-5 z-40 bg-gradient-to-r from-[#6F4E37] to-[#583C29] text-[#E8D8C3] border border-[#E8D8C3]/30 font-extrabold py-3.5 px-6 rounded-full flex items-center gap-2 shadow-2xl hover:scale-105 active:scale-95 transition-all text-xs uppercase tracking-wider cursor-pointer"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E8D8C3] opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E8D8C3]"></span>
          </span>
          <span>Tinjau Keranjang ({cart.length})</span>
          <span className="font-mono bg-[#141414]/40 px-2 py-0.5 rounded-md">Rp {(grandTotal / 1000).toFixed(0)}K</span>
        </button>
      )}

      {/* Receipt success & thermal printer preview Modal */}
      <ReceiptModal
        isOpen={isCheckoutSuccessOpen}
        onClose={handleCloseReceipt}
        transactionId={lastTransactionId}
        activeShift={activeShift}
        therapistName={selectedTherapistName}
        capturedCustomerName={capturedCustomerName}
        activeCustomer={activeCustomer}
        CHECKOUT_V2_ENABLED={CHECKOUT_V2_ENABLED}
        paymentMethod={paymentMethod}
        isOnline={isOnline}
        offlineVerificationMode={offlineVerificationMode}
        senderName={senderName}
        cart={cart}
        subtotal={subtotal}
        discountAmount={discountAmount}
        activeDiscount={activeDiscount}
        grandTotal={grandTotal}
        showVoidInput={showVoidInput}
        setShowVoidInput={(show) => {
          setShowVoidInput(show);
          setVoidError(null);
          if (!show) setVoidPin('');
        }}
        voidReason={voidReason}
        setVoidReason={(val) => {
          setVoidReason(val);
          if (voidError) setVoidError(null);
        }}
        voidPin={voidPin}
        setVoidPin={(val) => {
          setVoidPin(val);
          if (voidError) setVoidError(null);
        }}
        voidError={voidError}
        userRole={userRole}
        handleVoidTransaction={handleVoidTransaction}
        isVoiding={isVoiding}
      />

      {/* Customer Post-Checkout Capture link (V2) */}
      <CustomerSelector
        isOpen={isCustomerCaptureOpen}
        onClose={handleSkipCapture}
        captureName={captureName}
        setCaptureName={setCaptureName}
        captureWA={captureWA}
        setCaptureWA={setCaptureWA}
        captureError={captureError}
        handleSkipCapture={handleSkipCapture}
        handleSaveCapture={handleSaveCapture}
      />

      {/* Close Shift Confirmation overlay */}
      {isCloseShiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#141414]/60 backdrop-blur-md" onClick={() => setIsCloseShiftModalOpen(false)} />
          <div className="relative bg-[#FCF9F4] text-[#141414] max-w-md w-full rounded-3xl p-6 shadow-premium-lg border border-[#DFCEB8] anim-zoom-in">
            <h3 className="text-lg font-bold text-[#141414] mb-2 flex items-center gap-2 font-display">
              <Banknote className="w-5 h-5 text-[#6F4E37]" />
              Tutup Shift Harian
            </h3>
            <p className="text-base text-[#6E5A4B] font-normal mb-4 leading-relaxed">
              Masukkan jumlah uang tunai fisik riil di dalam laci kasir saat ini untuk mengakhiri sesi.
            </p>

            {activeShift && (
              <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-3.5 mb-4 flex justify-between items-center text-sm">
                <span className="text-[#6E5A4B] font-semibold">Ekspektasi Laci Kas:</span>
                <span className="font-mono font-bold text-[#141414] text-base">
                  Rp {(Number(activeShift.expected_cash ?? activeShift.starting_cash) || 0).toLocaleString('id-ID')}
                </span>
              </div>
            )}

            <div className="space-y-3 text-left mb-6">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-[#4A3323]">Saldo Fisik Kas Riil</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-bold text-[#6E5A4B]">Rp</span>
                  <input
                    type="number"
                    value={actualCashInput}
                    onChange={(e) => setActualCashInput(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl py-3 pl-12 pr-4 text-base font-mono text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37] transition-all"
                  />
                </div>
              </div>

              {activeShift && actualCashInput.trim() !== '' && (() => {
                const expected = Number(activeShift.expected_cash ?? activeShift.starting_cash) || 0;
                const actual = parseFloat(actualCashInput) || 0;
                const diff = actual - expected;
                return (
                  <div className="flex justify-between items-center px-3.5 py-2.5 rounded-xl bg-[#FAF5EE] border border-[#DFCEB8] text-sm font-bold font-mono">
                    <span className="text-[#6E5A4B] font-sans">Selisih:</span>
                    <span className={diff < 0 ? 'text-red-600' : 'text-emerald-700'}>
                      {diff === 0
                        ? 'Sesuai (Rp 0)'
                        : diff > 0
                          ? `Surplus +Rp ${diff.toLocaleString('id-ID')}`
                          : `Defisit -Rp ${Math.abs(diff).toLocaleString('id-ID')}`}
                    </span>
                  </div>
                );
              })()}

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                  Catatan Tutup Shift (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={closingNotesInput}
                  onChange={(e) => setClosingNotesInput(e.target.value)}
                  placeholder="Contoh: Selisih karena uang receh / beli air galon..."
                  className="w-full bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3.5 py-2.5 text-base text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37] resize-none"
                />
              </div>
            </div>

            <div className="flex gap-3 font-sans">
              <button
                type="button"
                onClick={() => setIsCloseShiftModalOpen(false)}
                className="flex-1 min-h-[48px] bg-[#F5EDE2] border border-[#DFCEB8] text-[#4A3323] font-bold uppercase tracking-wider text-sm py-3 rounded-xl hover:bg-[#E8D8C3] transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleCloseShift}
                disabled={!actualCashInput}
                className="flex-1 min-h-[48px] bg-red-600 text-white font-bold uppercase tracking-wider text-sm py-3 rounded-xl hover:bg-red-700 shadow-premium-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                Tutup Shift
              </button>
            </div>
          </div>
        </div>
      )}
        </div>
      )}
    </div>
  );
}