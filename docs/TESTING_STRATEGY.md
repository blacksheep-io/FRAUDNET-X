# Testing the workbench

## Service and inference

```sh
python -m unittest discover -s backend/tests -v
```

The suite runs against an isolated SQLite database and loopback HTTP service. It verifies authorization, case transitions, workspace isolation, rejected-import rollback, case reports, and repeated scoring. Model tests verify deterministic training and demo rows, scores independent of labels, valid feature domains, ranking metrics with ties and the shipped holdout results.

## Browser acceptance

Build the client first. In the QA directory install the separate Playwright test dependencies and a Chromium browser build:

```sh
npm --prefix frontend ci
npm --prefix frontend run build
cd qa
npm ci
npx playwright install chromium
npm test
```

Set `FRAUDNET_PYTHON` or `FRAUDNET_BROWSER` to use a specific Python executable or Chromium-based browser. The smoke script starts its own temporary service and database, provisions a local reviewer there, and checks demo sign-in, graph interaction, model comparison, CSV validation, case evidence and review. It also downloads a case report and checks retained state. Use the workbench's loopback server for acceptance testing.

## Verification scope

Nine service/model tests and the integrated headless Edge browser workflow passed on Windows. The graph component was also checked at 430 pixels wide. These checks cover the local milestone. Dataset transferability, production security, large graph performance and the effect of explanations on actual investigators require separate studies.
