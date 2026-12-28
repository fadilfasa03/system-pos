-- Migration: 20261224024834_create_walkin_queue_table

CREATE TABLE IF NOT EXISTS public.walkin_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_date DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Asia/Jakarta')::date),
  queue_number INTEGER NOT NULL CHECK (queue_number > 0),
  customer_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000'::uuid REFERENCES public.customers(id) ON DELETE RESTRICT,
  guest_name TEXT,
  preferred_therapist_id UUID REFERENCES public.therapists(id) ON DELETE SET NULL,
  assigned_therapist_id UUID REFERENCES public.therapists(id) ON DELETE SET NULL,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Waiting' CHECK (status IN ('Waiting', 'In Chair', 'Done', 'Cancelled')),
  notes TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_walkin_queue_date_number
  ON public.walkin_queue (queue_date, queue_number);

CREATE INDEX IF NOT EXISTS idx_walkin_queue_date_status
  ON public.walkin_queue (queue_date, status);

CREATE INDEX IF NOT EXISTS idx_walkin_queue_assigned_therapist
  ON public.walkin_queue (assigned_therapist_id)
  WHERE status = 'In Chair';

ALTER TABLE public.walkin_queue ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.walkin_queue TO authenticated;

DROP POLICY IF EXISTS "Manage walkin_queue based on role" ON public.walkin_queue;
CREATE POLICY "Manage walkin_queue based on role"
  ON public.walkin_queue
  FOR ALL
  TO authenticated
  USING (
    (SELECT get_current_user_role())::text IN ('Owner/Manager', 'Kasir/Front Desk')
  )
  WITH CHECK (
    (SELECT get_current_user_role())::text IN ('Owner/Manager', 'Kasir/Front Desk')
  );

NOTIFY pgrst, 'reload schema';
