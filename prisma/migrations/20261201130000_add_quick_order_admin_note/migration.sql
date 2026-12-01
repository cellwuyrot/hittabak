-- Add an internal-only note to quick-order requests without rebuilding the table.
-- Existing quick orders are preserved and receive an empty note.
ALTER TABLE "QuickOrder" ADD COLUMN "adminNote" TEXT NOT NULL DEFAULT '';
