# Testing

## Automated (dotnet test)

Unit tests (no database):
- The Toyota Raize example from the proposal: revision 2 gives parts 110,000, misc 2,000, remove and refit 9,400,
  repair 23,300, paint 51,000, insurer 195,700 and customer 2,000.
- Section breakdown adds up to the insurer total.
- "ref" lines join the group of the line they point to.
- DR and parts without a price are pending; lines added after the last revision are not assessed.
- OA split always adds up to the line, with rounding cases.
- Revision checks: missing decisions, unknown groups, bad refs, groups with no lines.
- Plate matching, money rounding, who may allow work before approval, profit is owner only.
- Every panel id in the web diagrams is accepted by the server.

Database tests (real PostgreSQL, throw-away garages):
- 20 jobs created at the same moment get 20 different numbers with no gap.
- Accident date required on insurance jobs and not after the vehicle came in.
- A locked revision can't be changed through the service or straight SQL; its lines can't be edited.
- Second visit copies the first, DR becomes US, approved total updates.
- Two people saving the same revision: the second gets a conflict.
- Revision visit dates can't go backwards.
- Audit log rows can't be changed or deleted.
- Sign in locks after five wrong passwords.
- Front desk can't allow work before approval.
- Over HTTP: garage A's session is rejected at garage B, A's job is not visible at B, unknown hosts get 404.

## Browser walkthrough

`tests/e2e/walkthrough.mjs` (needs a running app with the greenauto.localhost garage and Chrome) signs in, opens a job through the form, adds
estimate lines, enters revision 1 through the screen, locks it, enters revision 2, adds a supplementary,
marks panels by clicking the diagram and checks the totals.

## Not done yet

- claude-security scan and an independent code review (Velkora standard steps 3 and 4).
- Load test with many users.
- Tests on a phone and a tablet.
