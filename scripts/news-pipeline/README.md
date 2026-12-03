# Hittabak: AI-assisted news pipeline

Pipeline runs local Qwen in three editorial passes: **planner creates a scenario → writer creates a draft → reviewer checks claims and style → a human approves it → approved draft is published at 16:00 Europe/Moscow**.

The first stage is not a free-form article prompt. It chooses a search intent, reader question, opening, section-by-section narrative, internal-link plan, FAQ questions, source list and claims that need verification. The writer then follows that scenario. The scenario, source URLs, SEO title and description are kept with the draft for review in the admin panel.

## What runs daily

`news-scheduler.config.json` contains two independent jobs:

- `13:30 Europe/Moscow` — Qwen drafts one article and sends it to the site's restricted automation endpoint.
- `16:00 Europe/Moscow` — the publisher releases one article only if an editor approved it for that Moscow date.

If an editor approves after 16:00, the admin action schedules it for the next day at 16:00. If there is no approved article, nothing is published. Re-running the draft job for the same date is idempotent.

The local computer must be on, connected to the site and running the Qwen server. The sample agent settings use an OpenAI-compatible endpoint at `http://127.0.0.1:11434/v1`; change it if Qwen is running in another container or on another host. If a run is missed, the scheduler performs a catch-up run on startup and records it in its log/state. If a job fails, it retries once after 10 minutes (two attempts per job per Moscow date); a successful run is not repeated that day.

## Setup

1. Apply the Prisma migration to the target site database. Back up the SQLite database first:

   ```bash
   npx prisma migrate deploy
   npx prisma generate
   npm run build
   ```

2. Create a random secret of at least 32 characters:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Set it as `NEWS_AUTOMATION_TOKEN` in the site's server environment. Do not publish it in the repository.

3. Copy `.env.example` in this folder to `.env`. Set the same `NEWS_AUTOMATION_TOKEN`, the public HTTPS API URL and the model/API address served by the local Qwen application. The default URL assumes an OpenAI-compatible local endpoint such as LM Studio; use the model name exposed by the local runtime.

4. In the local Qwen application, load the selected Qwen model and enable its OpenAI-compatible API. Then verify configuration:

   ```bash
   node scripts/news-pipeline/news-agent.mjs --validate
   ```

5. Generate a test draft without saving it to the site:

   ```bash
   node scripts/news-pipeline/news-agent.mjs --draft --dry-run
   ```

   The preview is written to `scripts/news-pipeline/out/`. This test still uses the authenticated site context and local Qwen but does not create a database record.

6. Generate and save a real draft:

   ```bash
   node scripts/news-pipeline/news-agent.mjs --draft
   ```

7. Review it in **Админка → Новости**. Check the article scenario, sources, product facts, current links, image, claims and wording. Edit as needed, then click **«Одобрить на 16:00»**. An unapproved draft is never auto-published.

8. On Windows, double-click `start-news-scheduler.vbs`; use `status-news-scheduler.bat` and `stop-news-scheduler.bat` to inspect or stop it. Keep the computer and Qwen runtime available. The scheduler and agent write separate logs in this directory.

## Configuration

- `news-agent.config.json` — article length and structure, model defaults, topic suggestions, duplicate lookback and editorial warning thresholds.
- `news-scheduler.config.json` — time zone, the two daily jobs, and retry limits.
- `news-catalog.mjs` — maps the selected product to its exact card image.
- `news-policy.mjs` — shared topic-duplicate and readability checks, covered by regression tests.
- `NEWS_AGENT_SOURCE_ALLOWLIST` on the site — optional comma-separated list of approved HTTPS sources. The agent fetches only URLs from this allowlist, refuses redirects and sends short text excerpts to local Qwen. With no sources configured, the draft is still created but receives an explicit fact-check warning.
- Internal links and cover images must come from the live catalog/context endpoint. The API provides each in-stock product's primary image; the agent sets the selected product's image as the draft cover and stops with a clear error if that image is missing.
- The authenticated agent context includes recent published articles plus active automation drafts and their compact topic metadata. The planner checks up to the configured history window; deterministic title/topic/keyword checks reject obvious repeats before a draft is saved.
- Product rotation state is committed only after the site accepts the draft. A dry run does not consume a product. The database's unique `automationKey` remains the final idempotency guard for concurrent same-day runs.
- The HTML sanitizer on the server remains the final content-safety boundary. The agent additionally flags long paragraphs, long sentences and repeated sentences for editor review; those warnings do not replace human approval.

The editor remains responsible for confirming legal, health, compatibility, price and stock statements before approval. Do not treat generated source summaries as legal or medical review.

## SEO and editorial output

- One page-level H1 is generated by the site; the article body uses H2/H3 sections.
- The article page creates a linked contents list from those headings.
- Title, excerpt and SEO meta fields are generated separately; canonical URL, Open Graph and structured Article/NewsArticle data are emitted by the site.
- Publication date is recorded at release time and shown in Moscow time; home/news cards and sitemap sort from published content.
- The agent limits internal links to current site routes, asks the planner to avoid recent topics and targets a long-form, question-led article with FAQ and practical conclusion.

To move to autonomous publication later, change the approval policy deliberately and test it separately. Current endpoints will only publish editor-approved articles.