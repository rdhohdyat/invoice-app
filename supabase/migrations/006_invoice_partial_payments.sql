-- =================================================
-- 006: Partial Payments (DP & Pelunasan) & RPCs
-- =================================================

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_amount NUMERIC NOT NULL DEFAULT 0;

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE invoices
  ADD CONSTRAINT invoices_status_check
  CHECK (status IN ('draft','sent','paid','unpaid','partial','overdue','cancelled'));

-- Backfill existing paid invoices so paid_amount matches total
UPDATE invoices
SET paid_amount = total
WHERE status = 'paid' AND paid_amount = 0 AND total > 0;

CREATE TABLE IF NOT EXISTS invoice_payments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  paid_at DATE NOT NULL DEFAULT CURRENT_DATE,
  method TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE invoice_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own invoice payments" ON invoice_payments;
CREATE POLICY "Users can view own invoice payments" ON invoice_payments
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own invoice payments" ON invoice_payments;
CREATE POLICY "Users can insert own invoice payments" ON invoice_payments
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM invoices
      WHERE invoices.id = invoice_payments.invoice_id AND invoices.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own invoice payments" ON invoice_payments;
CREATE POLICY "Users can delete own invoice payments" ON invoice_payments
  FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice_id ON invoice_payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_user_id ON invoice_payments(user_id);

CREATE OR REPLACE FUNCTION record_invoice_payment(
  p_invoice_id UUID,
  p_amount NUMERIC,
  p_paid_at DATE DEFAULT CURRENT_DATE,
  p_method TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS invoices
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_inv invoices;
  v_paid NUMERIC;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal pembayaran harus lebih dari 0';
  END IF;

  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tidak ditemukan';
  END IF;

  INSERT INTO invoice_payments (invoice_id, user_id, amount, paid_at, method, note)
  VALUES (
    p_invoice_id,
    v_user,
    p_amount,
    COALESCE(p_paid_at, CURRENT_DATE),
    NULLIF(TRIM(COALESCE(p_method, '')), ''),
    NULLIF(TRIM(COALESCE(p_note, '')), '')
  );

  SELECT COALESCE(SUM(amount), 0) INTO v_paid
  FROM invoice_payments
  WHERE invoice_id = p_invoice_id;

  UPDATE invoices SET
    paid_amount = v_paid,
    status = CASE
      WHEN v_paid >= total THEN 'paid'
      WHEN v_paid > 0 THEN 'partial'
      ELSE status
    END
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION delete_invoice_payment(p_payment_id UUID)
RETURNS invoices
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_invoice_id UUID;
  v_paid NUMERIC;
  v_inv invoices;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT invoice_id INTO v_invoice_id
  FROM invoice_payments
  WHERE id = p_payment_id AND user_id = v_user;

  IF v_invoice_id IS NULL THEN
    RAISE EXCEPTION 'Data pembayaran tidak ditemukan';
  END IF;

  DELETE FROM invoice_payments WHERE id = p_payment_id AND user_id = v_user;

  SELECT COALESCE(SUM(amount), 0) INTO v_paid
  FROM invoice_payments
  WHERE invoice_id = v_invoice_id;

  UPDATE invoices SET
    paid_amount = v_paid,
    status = CASE
      WHEN v_paid >= total THEN 'paid'
      WHEN v_paid > 0 THEN 'partial'
      WHEN status IN ('paid', 'partial') THEN 'unpaid'
      ELSE status
    END
  WHERE id = v_invoice_id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION mark_invoice_as_paid(p_invoice_id UUID)
RETURNS invoices
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_inv invoices;
  v_remaining NUMERIC;
  v_paid NUMERIC;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tidak ditemukan';
  END IF;

  v_remaining := GREATEST(0, v_inv.total - v_inv.paid_amount);

  IF v_remaining > 0 THEN
    INSERT INTO invoice_payments (invoice_id, user_id, amount, paid_at, method, note)
    VALUES (p_invoice_id, v_user, v_remaining, CURRENT_DATE, NULL, 'Pelunasan');
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_paid
  FROM invoice_payments
  WHERE invoice_id = p_invoice_id;

  UPDATE invoices SET
    paid_amount = GREATEST(v_paid, v_inv.total),
    status = 'paid'
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$$;

CREATE OR REPLACE FUNCTION update_invoice_with_items(p_invoice_id UUID, p_invoice JSONB, p_items JSONB)
RETURNS invoices
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_discount NUMERIC := GREATEST(COALESCE((p_invoice->>'discount')::NUMERIC, 0), 0);
  v_tax_rate NUMERIC := GREATEST(COALESCE((p_invoice->>'tax_rate')::NUMERIC, 0), 0);
  v_project_name TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'project_name', '')), '');
  v_qris_url TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'qris_image_url', '')), '');
  v_client_id_text TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'client_id', '')), '');
  v_client_name TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'client_name', '')), '');
  v_client_id UUID;
  v_subtotal NUMERIC;
  v_tax NUMERIC;
  v_total NUMERIC;
  v_existing_paid NUMERIC;
  v_requested_status TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'status', '')), '');
  v_inv invoices;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  SELECT paid_amount INTO v_existing_paid FROM invoices WHERE id = p_invoice_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tidak ditemukan';
  END IF;

  IF v_client_id_text IS NOT NULL THEN
    v_client_id := v_client_id_text::UUID;
    IF NOT EXISTS (
      SELECT 1 FROM clients WHERE id = v_client_id AND user_id = v_user
    ) THEN
      RAISE EXCEPTION 'Client tidak ditemukan';
    END IF;
  ELSE
    IF v_client_name IS NULL THEN
      RAISE EXCEPTION 'Client wajib diisi';
    END IF;

    SELECT id INTO v_client_id
    FROM clients
    WHERE user_id = v_user AND LOWER(TRIM(name)) = LOWER(v_client_name)
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_client_id IS NULL THEN
      INSERT INTO clients (user_id, name)
      VALUES (v_user, v_client_name)
      RETURNING id INTO v_client_id;
    END IF;
  END IF;

  v_subtotal := invoice_items_subtotal(p_items);
  v_tax := ROUND(GREATEST(0, v_subtotal - v_discount) * v_tax_rate / 100);
  v_total := GREATEST(0, v_subtotal - v_discount + v_tax);

  UPDATE invoices SET
    client_id = v_client_id,
    project_name = v_project_name,
    status = CASE
      WHEN v_requested_status IN ('draft', 'cancelled') THEN v_requested_status
      WHEN v_existing_paid > 0 AND v_existing_paid < v_total THEN 'partial'
      WHEN v_existing_paid > 0 AND v_existing_paid >= v_total THEN 'paid'
      ELSE COALESCE(v_requested_status, status)
    END,
    date = (p_invoice->>'date')::DATE,
    due_date = (p_invoice->>'due_date')::DATE,
    subtotal = v_subtotal,
    discount = v_discount,
    tax_rate = v_tax_rate,
    tax = v_tax,
    total = v_total,
    bank_name = p_invoice->>'bank_name',
    account_number = p_invoice->>'account_number',
    account_holder = p_invoice->>'account_holder',
    qris_image_url = v_qris_url,
    notes = p_invoice->>'notes'
  WHERE id = p_invoice_id
  RETURNING * INTO v_inv;

  DELETE FROM invoice_items WHERE invoice_id = p_invoice_id;

  INSERT INTO invoice_items (invoice_id, description, quantity, price)
  SELECT p_invoice_id, TRIM(i->>'description'), (i->>'quantity')::NUMERIC, (i->>'price')::NUMERIC
  FROM jsonb_array_elements(p_items) i;

  RETURN v_inv;
END;
$$;
