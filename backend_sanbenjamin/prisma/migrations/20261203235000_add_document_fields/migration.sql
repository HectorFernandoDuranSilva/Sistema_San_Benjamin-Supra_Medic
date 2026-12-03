CREATE TYPE "DocumentType" AS ENUM ('INVOICE', 'DELIVERY_NOTE');

ALTER TABLE "sales"
ADD COLUMN "document_type" "DocumentType" NOT NULL DEFAULT 'INVOICE',
ADD COLUMN "commercial_name" TEXT NOT NULL DEFAULT 'San Benjamin',
ADD COLUMN "invoice_number" TEXT,
ADD COLUMN "stock_pending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "cancel_reason" TEXT;

ALTER TABLE "purchases"
ADD COLUMN "document_type" "DocumentType" NOT NULL DEFAULT 'INVOICE',
ADD COLUMN "commercial_name" TEXT NOT NULL DEFAULT 'San Benjamin',
ADD COLUMN "invoice_number" TEXT,
ADD COLUMN "stock_pending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "cancel_reason" TEXT;

ALTER TABLE "quotations"
ADD COLUMN "commercial_name" TEXT NOT NULL DEFAULT 'San Benjamin';
