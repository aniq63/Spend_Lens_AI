-- SpendLens AI complete PostgreSQL schema for Supabase

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name VARCHAR(150),
    email VARCHAR(255) NOT NULL UNIQUE,
    timezone VARCHAR(100) NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Categories
CREATE TABLE public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    icon VARCHAR(100),
    colour VARCHAR(20),
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ck_categories_system_owner CHECK (
        (is_system = TRUE AND user_id IS NULL) OR
        (is_system = FALSE AND user_id IS NOT NULL)
    )
);
CREATE INDEX ix_categories_user_id ON public.categories(user_id);

-- 3. Merchants
CREATE TABLE public.merchants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name VARCHAR(200) NOT NULL,
    normalized_name VARCHAR(200) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_merchants_user_normalized UNIQUE(user_id, normalized_name)
);
CREATE INDEX ix_merchants_user_id ON public.merchants(user_id);

-- 4. Receipts (also stores manual expenses)
CREATE TABLE public.receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    merchant_id UUID REFERENCES public.merchants(id) ON DELETE SET NULL,
    category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    description VARCHAR(255),
    ocr_text TEXT,
    ocr_confidence NUMERIC(5,2),
    receipt_date DATE NOT NULL,
    subtotal NUMERIC(12,2),
    discount NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax NUMERIC(12,2) NOT NULL DEFAULT 0,
    total NUMERIC(12,2) NOT NULL CHECK(total >= 0),
    currency_code VARCHAR(3) NOT NULL,
    source VARCHAR(20) NOT NULL CHECK(source IN ('ocr', 'manual')),
    processing_state VARCHAR(30) NOT NULL DEFAULT 'completed'
        CHECK(processing_state IN ('pending', 'processing', 'review_required', 'completed', 'failed')),
    reviewed_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_receipts_user_date ON public.receipts(user_id, receipt_date);
CREATE INDEX ix_receipts_merchant_id ON public.receipts(merchant_id);

-- 5. Products (future product identity/catalog)
CREATE TABLE public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    normalized_name VARCHAR(255) NOT NULL,
    default_unit VARCHAR(30),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_products_user_normalized UNIQUE(user_id, normalized_name)
);
CREATE INDEX ix_products_user_id ON public.products(user_id);

-- 6. Receipt Items
CREATE TABLE public.receipt_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id UUID NOT NULL REFERENCES public.receipts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    raw_name VARCHAR(255) NOT NULL,
    normalized_name VARCHAR(255) NOT NULL,
    quantity NUMERIC(12,3) NOT NULL CHECK(quantity > 0),
    unit VARCHAR(30),
    unit_price NUMERIC(12,2),
    line_total NUMERIC(12,2) NOT NULL CHECK(line_total >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_receipt_items_receipt_id ON public.receipt_items(receipt_id);
CREATE INDEX ix_receipt_items_user_product ON public.receipt_items(user_id, product_id);

-- 7. Product Aliases
CREATE TABLE public.product_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    alias_name VARCHAR(255) NOT NULL,
    normalized_alias VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_product_aliases_user_alias UNIQUE(user_id, normalized_alias)
);
CREATE INDEX ix_product_aliases_product_id ON public.product_aliases(product_id);

-- 8. Assistant Conversations
CREATE TABLE public.assistant_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_assistant_conversations_user_updated
    ON public.assistant_conversations(user_id, updated_at);

-- 9. Assistant Messages
CREATE TABLE public.assistant_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL
        REFERENCES public.assistant_conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_assistant_messages_conversation_created
    ON public.assistant_messages(conversation_id, created_at);

-- 10. Notifications
CREATE TABLE public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    reference_id UUID,
    reference_type VARCHAR(40),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_notifications_user_read_created
    ON public.notifications(user_id, is_read, created_at);

-- 11. Monthly Reports
CREATE TABLE public.monthly_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL CHECK(month BETWEEN 1 AND 12),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    total_spending NUMERIC(12,2) NOT NULL DEFAULT 0,
    previous_month_spending NUMERIC(12,2),
    percentage_change NUMERIC(8,2),
    top_category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    top_category_amount NUMERIC(12,2),
    transaction_count INTEGER NOT NULL DEFAULT 0,
    biggest_expense NUMERIC(12,2) NOT NULL DEFAULT 0,
    daily_average NUMERIC(12,2) NOT NULL DEFAULT 0,
    ai_summary TEXT,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending', 'processing', 'completed', 'failed')),
    generated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_monthly_reports_user_period UNIQUE(user_id, year, month),
    CONSTRAINT ck_monthly_reports_period CHECK(period_end > period_start)
);
CREATE INDEX ix_monthly_reports_user_period
    ON public.monthly_reports(user_id, year, month);

-- 12. Restock Predictions
CREATE TABLE public.restock_predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    predicted_restock_date DATE,
    days_until_restock INTEGER,
    prediction_confidence NUMERIC(5,2),
    suggested_quantity NUMERIC(12,3),
    unit VARCHAR(30),
    model_version VARCHAR(50) NOT NULL,
    features_snapshot JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending', 'viewed', 'dismissed', 'purchased', 'expired')),
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_restock_predictions_user_status
    ON public.restock_predictions(user_id, status);
CREATE INDEX ix_restock_predictions_product_generated
    ON public.restock_predictions(product_id, generated_at);

-- 13. Restock Feedback
CREATE TABLE public.restock_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    prediction_id UUID NOT NULL
        REFERENCES public.restock_predictions(id) ON DELETE CASCADE,
    action VARCHAR(30) NOT NULL
        CHECK(action IN ('purchased', 'dismissed', 'snoozed', 'not_needed')),
    actual_purchase_date DATE,
    actual_quantity NUMERIC(12,3),
    actual_unit VARCHAR(30),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_restock_feedback_prediction_id
    ON public.restock_feedback(prediction_id);

-- Enable Row Level Security.
-- These policies provide owner-level access. System categories (user_id IS NULL)
-- are readable by authenticated users.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restock_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restock_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_select_own" ON public.profiles
    FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));
CREATE POLICY "profiles_update_own" ON public.profiles
    FOR UPDATE TO authenticated USING (id = (SELECT auth.uid()))
    WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY "categories_select_own_or_system" ON public.categories
    FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR is_system = TRUE);
CREATE POLICY "categories_insert_own" ON public.categories
    FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND is_system = FALSE);
CREATE POLICY "categories_update_own" ON public.categories
    FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()) AND is_system = FALSE);
CREATE POLICY "categories_delete_own" ON public.categories
    FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()) AND is_system = FALSE);

-- Owner CRUD policies for user-owned tables.
DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'merchants', 'receipts', 'products', 'receipt_items', 'product_aliases',
        'assistant_conversations', 'assistant_messages', 'notifications',
        'monthly_reports', 'restock_predictions', 'restock_feedback'
    ]
    LOOP
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()))',
            table_name || '_owner_all', table_name
        );
    END LOOP;
END $$;

-- Note:
-- updated_at is defaulted on insert. Update it from your SQLAlchemy service layer
-- or add a shared PostgreSQL trigger before relying on database-side auto-updates.


-- Keep updated_at current for updates performed through SQL/API clients.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'profiles', 'categories', 'merchants', 'receipts', 'products',
        'receipt_items', 'assistant_conversations', 'monthly_reports',
        'restock_predictions'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
            table_name || '_set_updated_at', table_name
        );
    END LOOP;
END $$;

-- Automatically create a public profile when a Supabase Auth user signs up.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (
        NEW.id,
        NEW.email,
        NULLIF(NEW.raw_user_meta_data ->> 'full_name', '')
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
