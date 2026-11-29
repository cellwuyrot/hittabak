-- Keep seller/legal data separate from operational site settings.
-- SiteSettings is required by existing email-verification controls. Its
-- creation was missing from the historic migration chain in some releases.
CREATE TABLE IF NOT EXISTS "SiteSettings" (
  "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
  "disableUserEmailVerification" BOOLEAN NOT NULL DEFAULT false,
  "disableCheckoutEmailVerification" BOOLEAN NOT NULL DEFAULT false
);

-- Keep seller/legal data separate from operational site settings.
-- IF NOT EXISTS also supports databases previously synchronized with db push.
CREATE TABLE IF NOT EXISTS "SellerProfile" (
  "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
  "sellerName" TEXT NOT NULL DEFAULT '',
  "operatorName" TEXT NOT NULL DEFAULT '',
  "sellerInn" TEXT NOT NULL DEFAULT '',
  "sellerOgrn" TEXT NOT NULL DEFAULT '',
  "sellerKpp" TEXT NOT NULL DEFAULT '',
  "sellerLegalAddress" TEXT NOT NULL DEFAULT '',
  "sellerPostalAddress" TEXT NOT NULL DEFAULT '',
  "sellerEmail" TEXT NOT NULL DEFAULT '',
  "sellerPhone" TEXT NOT NULL DEFAULT '',
  "sellerSupportEmail" TEXT NOT NULL DEFAULT '',
  "sellerSupportPhone" TEXT NOT NULL DEFAULT '',
  "sellerWorkingHours" TEXT NOT NULL DEFAULT ''
);
