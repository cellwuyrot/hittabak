-- Preserve the published URL when moving the existing product to its ASCII slug.
INSERT INTO "ProductSlugRedirect" ("id", "oldSlug", "newSlug")
SELECT lower(hex(randomblob(16))), "slug", 'iqos-lil-solid-4-0-zhemchuzhnaya-noch-zhemchuzhnaya-noch'
FROM "Product"
WHERE "slug" = 'iqos-lil-solid-4-0-zhemchuzhnaya-nochь-zhemchuzhnaya-nochь'
  AND NOT EXISTS (
    SELECT 1 FROM "Product" WHERE "slug" = 'iqos-lil-solid-4-0-zhemchuzhnaya-noch-zhemchuzhnaya-noch'
  )
ON CONFLICT ("oldSlug") DO UPDATE SET "newSlug" = excluded."newSlug";

UPDATE "Product"
SET "slug" = 'iqos-lil-solid-4-0-zhemchuzhnaya-noch-zhemchuzhnaya-noch'
WHERE "slug" = 'iqos-lil-solid-4-0-zhemchuzhnaya-nochь-zhemchuzhnaya-nochь'
  AND NOT EXISTS (
    SELECT 1 FROM "Product" WHERE "slug" = 'iqos-lil-solid-4-0-zhemchuzhnaya-noch-zhemchuzhnaya-noch'
  );
