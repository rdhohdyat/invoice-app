-- =================================================
-- Freelancer Invoice Manager - Supabase Schema
-- Run this in your Supabase SQL Editor
-- =================================================

-- 1. Profiles table (linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  full_name TEXT,
  company_name TEXT,
  email TEXT,
  phone TEXT,
  bank_name TEXT,
  account_number TEXT,
  account_holder TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', NEW.email);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Clients table
CREATE TABLE IF NOT EXISTS clients (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  company TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Services table
CREATE TABLE IF NOT EXISTS services (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Invoices table
CREATE TABLE IF NOT EXISTS invoices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','paid','unpaid','overdue','cancelled')),
  date DATE NOT NULL,
  due_date DATE NOT NULL,
  subtotal NUMERIC NOT NULL DEFAULT 0,
  discount NUMERIC NOT NULL DEFAULT 0,
  tax NUMERIC NOT NULL DEFAULT 0,
  total NUMERIC NOT NULL DEFAULT 0,
  bank_name TEXT,
  account_number TEXT,
  account_holder TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Invoice items table
CREATE TABLE IF NOT EXISTS invoice_items (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE NOT NULL,
  description TEXT NOT NULL,
  quantity NUMERIC NOT NULL DEFAULT 1,
  price NUMERIC NOT NULL DEFAULT 0
);

-- =================================================
-- Row Level Security (RLS)
-- =================================================

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "Users can view own profile" ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = id);

-- Clients policies
CREATE POLICY "Users can view own clients" ON clients FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own clients" ON clients FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own clients" ON clients FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own clients" ON clients FOR DELETE USING (auth.uid() = user_id);

-- Services policies
CREATE POLICY "Users can view own services" ON services FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own services" ON services FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own services" ON services FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own services" ON services FOR DELETE USING (auth.uid() = user_id);

-- Invoices policies
CREATE POLICY "Users can view own invoices" ON invoices FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own invoices" ON invoices FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own invoices" ON invoices FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own invoices" ON invoices FOR DELETE USING (auth.uid() = user_id);

-- Invoice items policies (access via invoice ownership)
CREATE POLICY "Users can view own invoice items" ON invoice_items FOR SELECT
  USING (EXISTS (SELECT 1 FROM invoices WHERE invoices.id = invoice_items.invoice_id AND invoices.user_id = auth.uid()));
CREATE POLICY "Users can insert invoice items" ON invoice_items FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM invoices WHERE invoices.id = invoice_items.invoice_id AND invoices.user_id = auth.uid()));
CREATE POLICY "Users can update invoice items" ON invoice_items FOR UPDATE
  USING (EXISTS (SELECT 1 FROM invoices WHERE invoices.id = invoice_items.invoice_id AND invoices.user_id = auth.uid()));
CREATE POLICY "Users can delete invoice items" ON invoice_items FOR DELETE
  USING (EXISTS (SELECT 1 FROM invoices WHERE invoices.id = invoice_items.invoice_id AND invoices.user_id = auth.uid()));


-- =================================================
-- 001: Sequential Invoice Numbering & Atomic RPCs
-- =================================================

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_rate NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS project_name TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS qris_image_url TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS qris_image_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'invoices_user_number_key'
  ) THEN
    ALTER TABLE invoices ADD CONSTRAINT invoices_user_number_key UNIQUE (user_id, number);
  END IF;
END
$$;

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

-- 005: Database Indexes & Security Hardening
CREATE INDEX IF NOT EXISTS idx_clients_user_id ON clients(user_id);
CREATE INDEX IF NOT EXISTS idx_services_user_id ON services(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client_id ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_user_status ON invoices(user_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_user_due_date ON invoices(user_id, due_date);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items(invoice_id);

ALTER FUNCTION public.handle_new_user() SET search_path = public;

-- 006: Partial Payments (DP & Pelunasan) & RPCs
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_amount NUMERIC NOT NULL DEFAULT 0;

ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
ALTER TABLE invoices
  ADD CONSTRAINT invoices_status_check
  CHECK (status IN ('draft','sent','paid','unpaid','partial','overdue','cancelled'));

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

-- 007: Invoice Language Preference on Profiles
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS invoice_language TEXT NOT NULL DEFAULT 'id';

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_invoice_language_check;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_invoice_language_check
  CHECK (invoice_language IN ('id', 'en'));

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
