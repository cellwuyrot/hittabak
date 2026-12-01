-- Store the exact availability phrase from the SEO workbook separately from numeric stock.
-- Existing products are preserved and receive an empty text value.
ALTER TABLE "Product" ADD COLUMN "availabilityText" TEXT NOT NULL DEFAULT '';
