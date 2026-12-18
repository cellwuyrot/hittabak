ALTER TABLE "SiteSettings" ADD COLUMN "managerTelegram" TEXT NOT NULL DEFAULT '';
ALTER TABLE "ContactMessage" ADD COLUMN "notificationSentAt" DATETIME;

CREATE TABLE "NewsletterSubscriber" (
    "email" TEXT NOT NULL PRIMARY KEY,
    "consentedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Clear only the seeded former seller details, preserving owner-entered replacements.
UPDATE "SellerProfileExtra"
SET "sellerRegion" = CASE WHEN "sellerRegion" = 'Московская область, г. Красногорск' THEN '' ELSE "sellerRegion" END,
    "sellerOkved" = CASE WHEN "sellerOkved" = 'Основной ОКВЭД: 47.26 — торговля розничная табачными изделиями в специализированных магазинах. Дополнительные ОКВЭД: 47.11 — розничная торговля в неспециализированных магазинах; 46.35 — оптовая торговля табачными изделиями.' THEN '' ELSE "sellerOkved" END
WHERE "id" IN (SELECT "id" FROM "SellerProfile" WHERE "sellerInn" = '502487890935' OR "sellerOgrn" = '323502388379908');

UPDATE "SellerProfile"
SET "sellerName" = CASE WHEN "sellerName" = 'Индивидуальный предприниматель Ковалёв Денис Олегович' THEN '' ELSE "sellerName" END,
    "operatorName" = CASE WHEN "operatorName" = 'Индивидуальный предприниматель Ковалёв Денис Олегович' THEN '' ELSE "operatorName" END,
    "sellerInn" = CASE WHEN "sellerInn" = '502487890935' THEN '' ELSE "sellerInn" END,
    "sellerOgrn" = CASE WHEN "sellerOgrn" = '323502388379908' THEN '' ELSE "sellerOgrn" END;
ALTER TABLE "ContactMessage" ADD COLUMN "notificationAttemptAt" DATETIME;
