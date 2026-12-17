-- =================================================
-- 001: Sequential Invoice Numbering & Atomic RPCs
-- =================================================

-- Simpan persentase pajak supaya bisa dipulihkan saat edit
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_rate NUMERIC NOT NULL DEFAULT 0;

-- Cek duplikat (harus mengembalikan 0 baris sebelum menambah UNIQUE constraint):
-- SELECT user_id, number, COUNT(*) FROM invoices GROUP BY 1, 2 HAVING COUNT(*) > 1;

-- Nomor invoice unik per pengguna
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'invoices_user_number_key'
  ) THEN
    ALTER TABLE invoices ADD CONSTRAINT invoices_user_number_key UNIQUE (user_id, number);
  END IF;
END
$$;

-- Penghitung nomor urut per pengguna per tahun
CREATE TABLE IF NOT EXISTS invoice_counters (
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  year INT NOT NULL,
  last_value INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, year)
);

ALTER TABLE invoice_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own counters" ON invoice_counters;
CREATE POLICY "Users can view own counters" ON invoice_counters FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own counters" ON invoice_counters;
CREATE POLICY "Users can insert own counters" ON invoice_counters FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own counters" ON invoice_counters;
CREATE POLICY "Users can update own counters" ON invoice_counters FOR UPDATE USING (auth.uid() = user_id);

-- Validasi item dan hitung subtotal (dipakai create & update)
CREATE OR REPLACE FUNCTION invoice_items_subtotal(p_items JSONB)
RETURNS NUMERIC
LANGUAGE plpgsql
AS $$
DECLARE
  v_subtotal NUMERIC;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Invoice harus punya minimal 1 item';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) i
    WHERE COALESCE(TRIM(i->>'description'), '') = ''
       OR (i->>'quantity')::NUMERIC <= 0
       OR (i->>'price')::NUMERIC < 0
  ) THEN
    RAISE EXCEPTION 'Setiap item wajib punya deskripsi, quantity > 0, dan harga >= 0';
  END IF;
  SELECT SUM((i->>'quantity')::NUMERIC * (i->>'price')::NUMERIC) INTO v_subtotal
  FROM jsonb_array_elements(p_items) i;
  RETURN v_subtotal;
END;
$$;

-- Buat invoice + item dalam satu transaksi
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
  v_subtotal NUMERIC;
  v_tax NUMERIC;
  v_seq INT;
  v_inv invoices;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM clients WHERE id = (p_invoice->>'client_id')::UUID AND user_id = v_user
  ) THEN
    RAISE EXCEPTION 'Client tidak ditemukan';
  END IF;

  v_subtotal := invoice_items_subtotal(p_items);
  v_tax := ROUND((v_subtotal - v_discount) * v_tax_rate / 100);

  INSERT INTO invoice_counters (user_id, year, last_value)
  VALUES (v_user, v_year, 1)
  ON CONFLICT (user_id, year) DO UPDATE SET last_value = invoice_counters.last_value + 1
  RETURNING last_value INTO v_seq;

  INSERT INTO invoices (
    user_id, client_id, number, status, date, due_date,
    subtotal, discount, tax_rate, tax, total,
    bank_name, account_number, account_holder, notes
  ) VALUES (
    v_user,
    (p_invoice->>'client_id')::UUID,
    'INV-' || v_year || '-' || LPAD(v_seq::TEXT, 4, '0'),
    COALESCE(p_invoice->>'status', 'draft'),
    v_date,
    (p_invoice->>'due_date')::DATE,
    v_subtotal, v_discount, v_tax_rate, v_tax,
    GREATEST(0, v_subtotal - v_discount + v_tax),
    p_invoice->>'bank_name', p_invoice->>'account_number', p_invoice->>'account_holder',
    p_invoice->>'notes'
  )
  RETURNING * INTO v_inv;

  INSERT INTO invoice_items (invoice_id, description, quantity, price)
  SELECT v_inv.id, TRIM(i->>'description'), (i->>'quantity')::NUMERIC, (i->>'price')::NUMERIC
  FROM jsonb_array_elements(p_items) i;

  RETURN v_inv;
END;
$$;

-- Update invoice + ganti item dalam satu transaksi (nomor invoice tidak berubah)
CREATE OR REPLACE FUNCTION update_invoice_with_items(p_invoice_id UUID, p_invoice JSONB, p_items JSONB)
RETURNS invoices
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_discount NUMERIC := GREATEST(COALESCE((p_invoice->>'discount')::NUMERIC, 0), 0);
  v_tax_rate NUMERIC := GREATEST(COALESCE((p_invoice->>'tax_rate')::NUMERIC, 0), 0);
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
  IF NOT EXISTS (
    SELECT 1 FROM clients WHERE id = (p_invoice->>'client_id')::UUID AND user_id = v_user
  ) THEN
    RAISE EXCEPTION 'Client tidak ditemukan';
  END IF;

  v_subtotal := invoice_items_subtotal(p_items);
  v_tax := ROUND((v_subtotal - v_discount) * v_tax_rate / 100);

  UPDATE invoices SET
    client_id = (p_invoice->>'client_id')::UUID,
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
