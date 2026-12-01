-- Add structured SEO/catalog attributes without rebuilding or moving existing product data.
ALTER TABLE "Product" ADD COLUMN "seoH1" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "flavorProfile" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "strength" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "productFormat" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "compatibility" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "searchQueries" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Product" ADD COLUMN "imageAlt" TEXT NOT NULL DEFAULT '';

-- Keep 301-compatible mappings when catalog slugs are replaced by the SEO slug column.
CREATE TABLE "ProductSlugRedirect" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "oldSlug" TEXT NOT NULL,
  "newSlug" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ProductSlugRedirect_oldSlug_key" ON "ProductSlugRedirect"("oldSlug");
CREATE INDEX "ProductSlugRedirect_newSlug_idx" ON "ProductSlugRedirect"("newSlug");
