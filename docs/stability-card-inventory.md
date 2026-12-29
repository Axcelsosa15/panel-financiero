# A11y and inline card details · stability #2

This is an opt-in inventory, not a change to global event capture or the financial model. Each new disclosure preserves the summary value, source data, formatting, warning and existing edit/link controls. Native `button` with `aria-expanded` and `aria-controls` is the keyboard target; pointer/touch on the noninteractive card background invokes the same action. Nested interactives, selection, scroll, long press and active layout editing are not captured. No disclosure writes stored financial data. Lists display the first 12 source rows and explicitly disclose truncation.

## Existing or updated summary-card surfaces

| Surface | Semantic summary/action cards | Existing or added detail |
|---|---|---|
| Hoy Actual/V3 | Budget hero, Cheque peek, action cards Próximo/Topes, catálogo | Canonical budget trace; same Cheque projection; original link action; earlier catalog opt-in |
| Mes native + classic | Native balance hero; 6 classic KPIs: income, fixed, variable, savings, debt, flow | Scoped actual ledger |
| Semana native + classic | Native totals; 4 classic KPIs income, spend, save, flow | Same week ledger |
| Día native + classic | Native totals; 4 classic KPIs income, spend, save, month-to-date expense | Day/period ledger; invalid dates excluded from certified accumulator |
| Presupuesto native/classic | Native margin hero; existing full budget KPIs | Existing monthly/weekly canonical trace, budget breakdown |
| Cheque | Native available-until-pay hero and peek | Existing projection and source due rows |
| Pasivos native | Debt hero; paid/overdue/next/progress | Debt sources, repayment rows; unknown/provisional explicit |
| Deudas classic | Existing four KPI cards | Existing debt sources |
| Patrimonio | Existing 3 native KPIs, Balance dashboard KPI/funding cards | Existing balance and funding source |
| Panorama patrimonial | Five overview metrics: net, assets, debt, liquid, next 15 days | Existing canonical traces, asset composition and due rows |
| Panorama standard | Existing individual KPI cards | Existing explicit breakdown |
| Fondeo/Equity/Prop Firms | Previously covered 3/6/4 KPI cards | Existing funding/capital/trading registered sources |
| Organizar/Futuro | Previously covered summary stats | Existing native detail |
| Pagos fijos | 3 amount / paid / remaining | Underlying payment and cap semantics |
| Patrones | 3 habit summaries | Marks and observed-day data |
| Importador Banco | Current and after import | Selected account and preview movement delta; no import on disclosure |
| Detalle | 4 filter KPIs, 6 month/debt KPI summaries | Visible filter records, active month ledger, debt evidence, interest |
| Anual | Accumulated income and flow, averages, best and negative months | Existing annual rows/evidence, monthly sources |
| Cuentas | 5: non-card, card, unassigned, transfers, types; cash and 3 recent activity cards | Real account rows, transaction and transfer lists; seven-day activity details |
| Próximos | 5 obligation summaries | Same 7/15/all/next/pending window and obligation rows |
| Etapas | 4: debt, reserve, coverage, closed-flow weeks | Existing month/week evidence |
| Categorías | 5 group usage plus debts | Existing category usage and source |
| Ajustes / Conexiones | 4: pages, links, month, colors | Exact links, active month, palette and contrast |
| Ayuda | 4: gaps, home/storage, month, incomplete debts | Actual gaps, storage context, debt names |
| Mapa financiero | Cash forecast 4, horizons 3, liquidity 4, snapshot 4 | Existing projection dates and scoped values; no recomputation |
| Resumen Metas | 3 KPI cards and goal rows | Separate stability #12 agent owns these |

## Explicitly not whole-card disclosures

- Form, field, selection and multi-action panels: ledger editors, pay/check forms, import/conciliation, goal/cierre editors, profile/settings forms, overview tables, notifications, transaction lists, layout editor and financial map's chart/day selector. Their individual actions are kept native; a background click cannot pick a destructive or ambiguous action.
- Charts, table rows and inline ratio/detail data: where the visible datum already has its specific native action, keep that action/reveal. Chart interactions remain local.
- Shell summary status and loading cards are not actionable financial cards.
- Exact pending audit surfaces: other group totals in complex multi-action panels, legacy immersive action navigation cards, some individual KPI sub-metrics in mixed panels; not claimed fully audited. No global conversion was added.

## Evidence

Baseline captured 48 screenshots (24 routes × 390/1440) from parent reconstructed exact tree `3b8d7da9907663787ab8849a9888e6cde4aef49a`, with synthetic data. New browser suite `verify-semantic-cards-browser.mjs` exercises visible card disclosures at 320/390/430/1440, normal and patrimonial modes, native keyboard detail, pointer/touch, no storage modifications, reduced motion and no detail overflow. Capture package uses the same fixture and no external HTTP. Existing browser tests remain unchanged.
