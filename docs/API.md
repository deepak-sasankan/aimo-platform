# API

JSON over HTTP. Send `Authorization: Bearer <token>`. Client-scoped routes take `?client=<id>` (`ecoshop`, `volttech`, `luxhome`, `greenleaf`). Errors are `{ "error": "..." }`.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/health`, `/api/overview` | Public |
| POST | `/api/auth/login` | `{email, password}` returns `{token, user}`. 401 on bad credentials, 429 after five failures |
| GET | `/api/me`, `/api/clients` | Current user; clients the user may open |
| GET | `/api/dashboard` | `range` (7, 30, 60 or 90) and `channels` (comma list; absent means all connected, empty means none). KPIs, previous period, trend, channel table, insights |
| GET | `/api/integrations` | Status and last sync of each mock connector |
| POST | `/api/integrations/:id/sync` | Staff only. 409 if not connected |
| GET | `/api/seo/overview`, `/api/seo/roadmap` | Sample audit data and roadmap |
| POST | `/api/seo/audit` | Staff only. `{html}` up to 500,000 characters |
| POST | `/api/seo/cluster` | Staff only. `{keywords: string[]}` up to 200 |
| POST | `/api/content/generate` | Staff only. `{brief}` returns three posts per platform |
| POST/GET | `/api/content/calendar` | POST (staff) `{brief, start: "YYYY-MM-DD", days: 7-30}` returns 201; 409 beyond 300 stored posts. GET lists posts |
| POST | `/api/content/:id/decision` | Any role with access. `{decision: "approved" \| "rejected"}`. 409 once decided |
| POST | `/api/content/clear` | Staff only |
| GET | `/api/predictions` | `channels`. 90-day forecasts with prediction bands |
| GET | `/api/report` | `range`, `channels`, `style` (executive, detailed), `format` (json, md, html, csv) |
| GET/POST | `/api/brand` | POST is owner only. `{name, color: "#RRGGBB"}` |
| GET | `/api/team` | Staff only |
| GET | `/api/activity` | Recent activity for the client |

Status codes: 400 invalid input, 401 no or expired session, 403 role or client not allowed, 404 unknown route or post, 409 conflict, 413 body too large, 429 locked out.
