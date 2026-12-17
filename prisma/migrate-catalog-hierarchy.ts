// Retired: the previous implementation created categories from inconsistent
// legacy data and did not update products assigned directly to the root.
console.error("Используйте python3 scripts/catalog-repair.py --db /path/to/dev.db (предпросмотр), затем --apply после проверки.");
process.exitCode = 1;
