-- =================================================
-- 004: Static QRIS Payment Support & Storage Policies
-- =================================================

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS qris_image_url TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS qris_image_url TEXT;

CREATE OR REPLACE FUNCTION create_invoice_with_items(p_invoice JSONB, p_items JSONB)
RETURNS invoices
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_date DATE := (p_invoice->>'date')::DATE;
  v_year INT := EXTRACT(YEAR FROM (p_invoice->>'date')::DATE);
  v_discount NUMERIC := GREATEST(COALESCE((p_invoice->>'discount')::NUMERIC, 0), 0);
  v_tax_rate NUMERIC := GREATEST(COALESCE((p_invoice->>'tax_rate')::NUMERIC, 0), 0);
  v_project_name TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'project_name', '')), '');
  v_qris_url TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'qris_image_url', '')), '');
  v_client_id_text TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'client_id', '')), '');
  v_client_name TEXT := NULLIF(TRIM(COALESCE(p_invoice->>'client_name', '')), '');
  v_client_id UUID;
  v_subtotal NUMERIC;
  v_tax NUMERIC;
  v_seq INT;
  v_inv invoices;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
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

  INSERT INTO invoice_counters (user_id, year, last_value)
  VALUES (v_user, v_year, 1)
  ON CONFLICT (user_id, year) DO UPDATE SET last_value = invoice_counters.last_value + 1
  RETURNING last_value INTO v_seq;

  INSERT INTO invoices (
    user_id, client_id, project_name, number, status, date, due_date,
    subtotal, discount, tax_rate, tax, total,
    bank_name, account_number, account_holder, qris_image_url, notes
  ) VALUES (
    v_user,
    v_client_id,
    v_project_name,
    'INV-' || v_year || '-' || LPAD(v_seq::TEXT, 4, '0'),
    COALESCE(p_invoice->>'status', 'draft'),
    v_date,
    (p_invoice->>'due_date')::DATE,
    v_subtotal, v_discount, v_tax_rate, v_tax,
    GREATEST(0, v_subtotal - v_discount + v_tax),
    p_invoice->>'bank_name', p_invoice->>'account_number', p_invoice->>'account_holder',
    v_qris_url,
    p_invoice->>'notes'
  )
  RETURNING * INTO v_inv;

  INSERT INTO invoice_items (invoice_id, description, quantity, price)
  SELECT v_inv.id, TRIM(i->>'description'), (i->>'quantity')::NUMERIC, (i->>'price')::NUMERIC
  FROM jsonb_array_elements(p_items) i;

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
  v_inv invoices;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM invoices WHERE id = p_invoice_id AND user_id = v_user) THEN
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

  UPDATE invoices SET
    client_id = v_client_id,
    project_name = v_project_name,
    status = COALESCE(p_invoice->>'status', status),
    date = (p_invoice->>'date')::DATE,
    due_date = (p_invoice->>'due_date')::DATE,
    subtotal = v_subtotal,
    discount = v_discount,
    tax_rate = v_tax_rate,
    tax = v_tax,
    total = GREATEST(0, v_subtotal - v_discount + v_tax),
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

-- Supabase Storage bucket for payment assets (QRIS)
INSERT INTO storage.buckets (id, name, public)
VALUES ('payment-assets', 'payment-assets', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public read payment assets" ON storage.objects;
CREATE POLICY "Public read payment assets"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'payment-assets');

DROP POLICY IF EXISTS "Users can upload own payment assets" ON storage.objects;
CREATE POLICY "Users can upload own payment assets"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'payment-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update own payment assets" ON storage.objects;
CREATE POLICY "Users can update own payment assets"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'payment-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete own payment assets" ON storage.objects;
CREATE POLICY "Users can delete own payment assets"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'payment-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
