-- 008: Guard invoice balances, preserve payment history and allow restores.
BEGIN;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
DROP POLICY IF EXISTS "Users can delete own invoices" ON public.invoices;

-- A change to an item total must also re-evaluate any payments already received.
CREATE OR REPLACE FUNCTION public.guard_invoice_balance()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.paid_amount <> 0 THEN
      RAISE EXCEPTION 'Catat pembayaran melalui riwayat pembayaran.';
    END IF;
  ELSE
    IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Pulihkan invoice sebelum mengubahnya.';
    END IF;
    IF NEW.paid_amount IS DISTINCT FROM OLD.paid_amount AND pg_trigger_depth() = 1 THEN
      RAISE EXCEPTION 'Catat pembayaran melalui riwayat pembayaran.';
    END IF;
  END IF;

  IF NEW.total < 0 OR NEW.total >= 'Infinity'::numeric OR NEW.paid_amount < 0
     OR NEW.paid_amount > NEW.total THEN
    RAISE EXCEPTION 'Pembayaran tidak boleh melebihi total invoice.';
  END IF;
  IF NEW.paid_amount > 0 AND (NEW.status IN ('draft', 'cancelled') OR NEW.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Invoice dengan pembayaran tidak dapat dihapus, dibatalkan, atau dijadikan draf.';
  END IF;

  IF NEW.status NOT IN ('draft', 'cancelled') THEN
    NEW.status := CASE
      WHEN NEW.paid_amount = NEW.total THEN 'paid'
      WHEN NEW.paid_amount > 0 THEN 'partial'
      WHEN NEW.status = 'sent' THEN 'sent'
      ELSE 'unpaid'
    END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_invoice_balance ON public.invoices;
CREATE TRIGGER guard_invoice_balance
BEFORE INSERT OR UPDATE OF total, paid_amount, status, deleted_at ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_balance();

-- Apply deltas while holding the invoice row lock. Historical balances from 006
-- may predate the payments table and have no known payment date.
CREATE OR REPLACE FUNCTION public.apply_invoice_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.amount <= 0 OR NEW.amount >= 'Infinity'::numeric THEN
      RAISE EXCEPTION 'Nominal pembayaran harus lebih dari 0.';
    END IF;
    IF NEW.paid_at > (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
      RAISE EXCEPTION 'Tanggal pembayaran tidak boleh di masa depan.';
    END IF;
    UPDATE public.invoices
       SET paid_amount = paid_amount + NEW.amount
     WHERE id = NEW.invoice_id AND user_id = NEW.user_id
       AND deleted_at IS NULL AND status NOT IN ('draft', 'cancelled')
       AND NEW.amount <= total - paid_amount;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Periksa status invoice dan sisa tagihan sebelum mencatat pembayaran.';
    END IF;
  ELSE
    UPDATE public.invoices
       SET paid_amount = paid_amount - OLD.amount
     WHERE id = OLD.invoice_id AND user_id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS apply_invoice_payment ON public.invoice_payments;
CREATE TRIGGER apply_invoice_payment
AFTER INSERT OR DELETE ON public.invoice_payments
FOR EACH ROW EXECUTE FUNCTION public.apply_invoice_payment();

CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_invoice_id uuid, p_amount numeric,
  p_paid_at date DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date,
  p_method text DEFAULT NULL, p_note text DEFAULT NULL
)
RETURNS public.invoices LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  v_inv public.invoices;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  INSERT INTO public.invoice_payments (invoice_id, user_id, amount, paid_at, method, note)
  VALUES (p_invoice_id, auth.uid(), p_amount,
          COALESCE(p_paid_at, (now() AT TIME ZONE 'Asia/Jakarta')::date),
          NULLIF(trim(p_method), ''), NULLIF(trim(p_note), ''));
  SELECT * INTO STRICT v_inv FROM public.invoices WHERE id = p_invoice_id AND user_id = auth.uid();
  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_invoice_payment(p_payment_id uuid)
RETURNS public.invoices LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  v_invoice_id uuid;
  v_inv public.invoices;
BEGIN
  DELETE FROM public.invoice_payments WHERE id = p_payment_id AND user_id = auth.uid()
  RETURNING invoice_id INTO v_invoice_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Data pembayaran tidak ditemukan'; END IF;
  SELECT * INTO STRICT v_inv FROM public.invoices WHERE id = v_invoice_id AND user_id = auth.uid();
  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_invoice_as_paid(p_invoice_id uuid)
RETURNS public.invoices LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  v_inv public.invoices;
BEGIN
  SELECT * INTO v_inv FROM public.invoices
   WHERE id = p_invoice_id AND user_id = auth.uid() AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_inv.status IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION 'Invoice tidak aktif.';
  END IF;
  IF v_inv.paid_amount >= v_inv.total THEN RETURN v_inv; END IF;
  RETURN public.record_invoice_payment(p_invoice_id, v_inv.total - v_inv.paid_amount, NULL, NULL, 'Pelunasan');
END;
$$;

COMMIT;
