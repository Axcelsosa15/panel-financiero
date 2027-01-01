# Panel Financiero — backend foundation

## Architecture / design decision

Keep the existing offline-first model, Supabase Auth, RLS and shared JS finance engine. The canonical cloud write model is still **panel_state** (one row per authenticated owner). The local SQLite API continues to work independently; it must not be exposed to the public as a multi-tenant server. Do not create writable relational duplicates of the household while clients synchronize whole models.

```text
Pages / Vercel browser (offline-first)
   ├── shared finance engine + local cache
   └── Auth JWT → panel_commit (owner assertion + CAS)
                      │
                 panel_state ← existing legacy sync
                   ├── panel_revisions (10 full snapshots)
                   ├── panel_change_log (200 metadata revisions)
                   └── read-only RLS views (records, transactions,
                        weekly recorded activity and data-quality issues)
```

This migration is **proposed**, not proof of deployment. It is strictly additive and does not replace existing state, change Auth, delete a user's financial records or require a paid branch. It backfills a baseline metadata row, not synthetic history.

## API contract

All endpoints use the authenticated user's JWT and existing RLS. Never embed a service-role key in a client. No writes from anon. RPCs explicitly reject mismatched owners, including an account switch during sync.

| Endpoint | Purpose |
|---|---|
| RPC panel_commit(owner, expected revision, model, device) | Initialize at expected revision 0 or atomic compare-and-swap; returns applied, revision, updatedAt. A conflict does not write. |
| RPC panel_restore_revision(owner, expected revision, source revision, device) | Restore a retained snapshot as a **new** revision; rejects stale updates, unavailable snapshots, and transitions that violate protected subscription/payment evidence. |
| panel_state | Current household/settings and canonical model; compatible existing writes. |
| panel_records | Read-only projection by collection and record ID, e.g. debts, budgets, accounts, transactions, investments, goals, prop firms, savings, planned payments, journal, months and categories. |
| panel_transactions | Read-only indexed shape: transaction ID, month, week, date, amount, source account and transfer metadata, plus `is_excluded_duplicate`. SQL numeric preserves exact JSON number values. |
| panel_excluded_transactions | Duplicates the person excluded in Conciliación (`settings.reconciliationReviews`), with the record kept and the reason. Recomputed with the same rules as `resolveExclusions()` in `server/reconciliationReviews.js`: reopened, stale, blocked or conflicting decisions exclude nothing. Rows are never deleted. Invalid timestamps, noncanonical evidence and malformed identifiers fail open (all rows count). |
| panel_weekly_activity | Recorded totals by month/week/section, excluding transfers and excluded duplicates. Not available-to-spend, taxable income, account balance, or a combined cash-flow metric. |
| panel_data_issues | Non-destructive candidates: transactions without an account, orphan accounts/months, duplicates, matching debt manual payments, incomplete transfers and stale plan payment links. Excluded duplicates are not flagged again. Pairs marked "son distintos" in Conciliación are not flagged either, as in `reconciliationFindings()`: a row stays flagged while any of its matches is unreviewed, and reopened, stale, malformed or conflicting decisions keep the pair flagged. Duplicates use the app's match rule: names compare trimmed and case-insensitive, a row without a valid account matches a row on any account, and unnamed rows are never candidates. |
| panel_change_log | Last 200 revisions with server time, device, previous revision and changed top-level keys. |
| panel_revisions | Last 10 immutable, full snapshots. |

PostgREST client names: `p_owner_id`, `p_expected_rev`, `p_model`, `p_device`, `p_source_rev`. See `src/sync/backend.js` for the client adapter. Only missing-RPC error PGRST202 triggers the legacy CAS fallback; integrity/auth/network/revision errors are not suppressed. Existing direct writes use the same new validation/audit triggers. The validator rejects corrupt roots, incorrect collection types and nonpositive, fractional or duplicate IDs; unknown fields are preserved. Business-domain inconsistencies remain warnings, not automatic data deletion or repair.

### Coverage and boundaries

- All existing CRUD operations remain available offline through the existing client/model, then sync atomically.
- Financial formulas (paycheck allocation, installment scheduling, debt payments, balance, investments, budget and scenario calculations) are still the existing shared JS engine. SQL projections are deliberately not alternate formula implementations.
- Fine-grained server command execution, a history/restore screen, reconciliation UI, long-term off-site encrypted backup, SMTP and optional leaked-password protection are not deployed by this migration.
- Snapshot restore requires a UI flow with explicit confirmation, a local backup and no unsynced changes; after restore, pull a clean state, not a merge of the previous local state.
- Audit metadata does not duplicate every amount and note. Detailed before/after is limited by snapshot retention. Neither history table is independent disaster recovery or PITR.
- The projections use security-invoker views, with no extra storage or public service keys. They expand one user's JSON state; measure latency at realistic volumes before adding more complex server-side aggregation.

## Deployment gates

1. Review open PRs and resolve overlapping changes with the sync and reconciliation features.
2. Run Backend integrity CI against disposable PostgreSQL 17 and the normal UI quality pipeline. The test Auth shim is not a production Auth server.
3. Preflight read-only aggregate checks against hosted schema/data; retain a separate user-controlled export before schema changes. Do not apply test bootstrap or fixture SQL to hosted Supabase.
4. Apply only the approved new numbered migration to the intended project; confirm recorded migration version, RLS, advisors and legacy client compatibility. Do not rerun the three already registered migrations.
5. Publish the client adapter after the database migration is verified; it has a narrow legacy fallback if deployed out of order.
6. Validate sync on two devices, revision conflict and audit/restore with a dedicated test account. For a deployment incident, pause rollout, revert the client PR, and use a reviewed forward migration (never delete the state or revision tables). If schema causes a compatibility failure, disable only the new validation trigger via a reviewed migration; keep snapshots and data. Re-enable after correcting the contract.

## Verification

`server/verify-cloud-backend.js` checks the adapter contract and narrow fallback.
`supabase/verify_backend_upgrade.sql` protects existing state and prior snapshots during upgrade.
`supabase/verify_backend_foundation.sql` checks RLS, cross-account access, CAS, invalid payloads, old-client writes, restore, projected totals, transfer/duplicate warnings, duplicate exclusions (active, reopened, stale, conflicting, plan-linked, malformed), pairs marked distinct (active, reopened, stale, conflicting, partial, malformed, cross-user), the app's duplicate match rule (name case and spacing, missing or unknown account, different accounts, blank names), retention limits. The read helpers live in schema `panel_read`, which only `authenticated` can use; `panel_private` stays closed.
`.github/workflows/backend-check.yml` uses PostgreSQL 17 with synthetic data only. No production credentials or financial records.
