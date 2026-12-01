# AIMO Platform

A working **prototype** of an AI-assisted marketing platform for agencies: sign in, pick a client, and use cross-channel analytics with explained insights, SEO tooling, a content calendar with client approvals, 90-day forecasts and white-label reports you can present as slides.

![Dashboard](docs/screenshots/3-dashboard.png)

## What this is, and what it is not

This is a first slice of a larger idea, built to be honest about its scope.

| Planned in the full product | In this prototype |
| --- | --- |
| Live connectors to GA4, Search Console, Google/Meta/LinkedIn Ads, Mailchimp | **Not built.** Six *mock* connectors over generated sample data. "Sync" only records a timestamp. |
| LLM-written insights, content and recommendations | **Not built.** No language model is called. Insights are rule-based comparisons; posts are filled-in templates. |
| Publishing to social networks | **Not built.** Posts are drafted, scheduled and approved inside the app; nothing leaves it. |
| ML forecasting | **Not built.** A least-squares trend over 90 days with a prediction band, labelled with its fit quality. |
| Branded PDF and PowerPoint exports | **Not built.** Reports download as HTML, Markdown, CSV or JSON, and can be presented as in-app slides. |
| SSO, multi-tenant database | **Not built.** Demo accounts, signed tokens, three roles, per-client access, a small JSON state file. |

All data is generated sample data for four fictional clients. Numbers on screen come from code you can read in `src/domain/`.

## Run it

```bash
npm install
npm run build
npm start          # http://localhost:3000
```

Node 20 or newer. No runtime dependencies. Set `PORT`, `HOST`, `DATA_DIR` and `SESSION_SECRET` to change the defaults.

### Demo accounts

All use the password `demo-password`. They are published on purpose; there is no real user database.

| Email | Role | Clients | Can |
| --- | --- | --- | --- |
| j.dawson@nexus.example | Agency owner | all four | everything, including white-label branding |
| s.rajan@nexus.example | Analyst | all four | everything except branding |
| n.ecoshop@ecoshop.example | Client | EcoShop Retail only | read, and approve or reject posts |

Five failed sign-ins lock an email for 15 minutes.

## Features

- **Dashboard.** Revenue, spend, ROAS, conversions, clicks and conversion rate against the previous period, a daily revenue chart, a funnel, a channel table and filters for range and channels.
- **Explained insights.** For each channel the app splits a conversion change into a traffic effect and a conversion-rate effect, suggests a budget move, and flags channels with ROAS below 1. Outcome figures are labelled estimates that assume constant returns.
- **SEO.** Sample health score, technical issues and keyword opportunities (based on a generic CTR curve). Two tools run on real input: an **on-page audit** of pasted HTML (title, description, h1, heading order, image alt text, canonical, viewport, lang, noindex, JSON-LD, empty links) and a **keyword clustering** tool. A three-phase 90-day roadmap is built from the issues found.
- **Content.** Fill in a brief and preview three posts per platform with character counts against each platform's limit, or build a calendar of 7 to 30 days. Every post fits its platform's limit. Clients approve or reject each post; decisions are final and logged.
- **Integrations.** Status of six mock connectors, including one that is still in setup.
- **Predictions.** Revenue, conversions and clicks for the next 90 days with a 90% prediction band that widens with distance.
- **Reports.** HTML, Markdown, CSV (formula-injection safe) and JSON, executive or detailed, with the agency's name and accent colour. A five-slide presentation mode uses the same data.
- **Team and activity.** Who has access, and a log of syncs, calendar changes and decisions.

## Security notes

Passwords are hashed with scrypt and compared in constant time; unknown emails take the same time as wrong passwords. Tokens are HMAC-signed and expire after 8 hours. Every route except health and overview needs a token, and every client-scoped route checks that the user may open that client. Request bodies are capped (413 beyond the cap), JSON is validated, output is HTML-escaped, and the content security policy forbids inline scripts and styles. This is a demo: use real identity infrastructure before putting real data near it.

## Develop

```bash
npm run typecheck
npm test            # domain rules, API, auth, RBAC, persistence, concurrency
npm run build
```

API reference: [docs/API.md](docs/API.md). CI runs typecheck, tests, build and a smoke test of the built server on Linux and Windows with Node 20 and 22.

## License

MIT
