-- Store region and OKVED in a separate singleton table. IF NOT EXISTS keeps
-- this migration compatible with environments where Prisma db push may have
-- created the table before migrate deploy was run.
CREATE TABLE IF NOT EXISTS "SellerProfileExtra" (
  "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
  "sellerRegion" TEXT NOT NULL DEFAULT '',
  "sellerOkved" TEXT NOT NULL DEFAULT ''
);

INSERT INTO "SellerProfileExtra" ("id", "sellerRegion", "sellerOkved")
VALUES (
  'default',
  'Московская область, г. Красногорск',
  'Основной ОКВЭД: 47.26 — торговля розничная табачными изделиями в специализированных магазинах. Дополнительные ОКВЭД: 47.11 — розничная торговля в неспециализированных магазинах; 46.35 — оптовая торговля табачными изделиями.'
)
ON CONFLICT("id") DO UPDATE SET
  "sellerRegion" = CASE WHEN trim("SellerProfileExtra"."sellerRegion") = '' THEN excluded."sellerRegion" ELSE "SellerProfileExtra"."sellerRegion" END,
  "sellerOkved" = CASE WHEN trim("SellerProfileExtra"."sellerOkved") = '' THEN excluded."sellerOkved" ELSE "SellerProfileExtra"."sellerOkved" END;

INSERT INTO "SellerProfile" (
  "id", "sellerName", "operatorName", "sellerInn", "sellerOgrn", "sellerKpp",
  "sellerLegalAddress", "sellerPostalAddress", "sellerEmail", "sellerPhone",
  "sellerSupportEmail", "sellerSupportPhone", "sellerWorkingHours"
) VALUES (
  'default',
  'Индивидуальный предприниматель Ковалёв Денис Олегович',
  'Индивидуальный предприниматель Ковалёв Денис Олегович',
  '502487890935',
  '323502388379908',
  '',
  '',
  '',
  'info@hittabak.ru',
  '',
  'info@hittabak.ru',
  '',
  'Приём заявок на сайте — круглосуточно. Обработка обращений менеджером: понедельник–пятница, 10:00–19:00 (МСК), кроме официальных праздничных дней.'
)
ON CONFLICT("id") DO UPDATE SET
  "sellerName" = CASE WHEN trim("SellerProfile"."sellerName") = '' THEN excluded."sellerName" ELSE "SellerProfile"."sellerName" END,
  "operatorName" = CASE WHEN trim("SellerProfile"."operatorName") = '' THEN excluded."operatorName" ELSE "SellerProfile"."operatorName" END,
  "sellerInn" = CASE WHEN trim("SellerProfile"."sellerInn") = '' THEN excluded."sellerInn" ELSE "SellerProfile"."sellerInn" END,
  "sellerOgrn" = CASE WHEN trim("SellerProfile"."sellerOgrn") = '' THEN excluded."sellerOgrn" ELSE "SellerProfile"."sellerOgrn" END,
  "sellerEmail" = CASE WHEN trim("SellerProfile"."sellerEmail") = '' THEN excluded."sellerEmail" ELSE "SellerProfile"."sellerEmail" END,
  "sellerSupportEmail" = CASE WHEN trim("SellerProfile"."sellerSupportEmail") = '' THEN excluded."sellerSupportEmail" ELSE "SellerProfile"."sellerSupportEmail" END,
  "sellerWorkingHours" = CASE WHEN trim("SellerProfile"."sellerWorkingHours") = '' THEN excluded."sellerWorkingHours" ELSE "SellerProfile"."sellerWorkingHours" END,
  -- The owner explicitly requested that no telephone number be published.
  "sellerPhone" = '',
  "sellerSupportPhone" = '';
