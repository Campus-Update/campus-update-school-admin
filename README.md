# Campus Update — Super Admin Dashboard

React + Vite + Tailwind implementation of the Super admin dashboard (Figma file `Q6j1UvZdZom5quoburcZa9`).

## Run

```bash
npm install
npm run dev        # http://localhost:5174
npm test           # API and live refresh tests
npm run build      # production build (CI check)
```

Vercel uses `vercel.json` to proxy `/api/*` requests and serve the single-page
app for frontend routes. Preview deployments for the `develop` and `staging`
branches use the staging API; other deployments use the production API.

## Screens

| Page | Route (hash) | Figma frame |
| --- | --- | --- |
| Overview (zero states) | `#/` | 670:563 area |
| Users | `#/users` | 710:10597 |

The School administrators screen is owned by another developer and is not part of this branch
(a reference implementation lives outside the repo if needed).

## Structure

```
src/
  App.jsx                     # hash routing between pages
  components/admin/
    Sidebar.jsx               # full nav (Publishing / Commercial / Government)
    Topbar.jsx                # page title + subtitle + bell + profile chip
    OverviewPage.jsx          # Overview zero-states screen
    UsersPage.jsx             # Users table, filters, chips, dept. stats
    modals.jsx                # User modals: Assign Institution, Suspend, Deactivate (+ shared admin modal set)
    ui.jsx                    # StatCard, StatusBadge, AvatarChip, footer, filters, fields
    Icons.jsx                 # inline SVG icon set
public/
  logo-admin.svg
  images/avatar-john.png
```

Navigation between pages is state + hash based (`#/users`); sidebar Overview / Users are wired,
the rest are placeholders for future work.

The Overview refreshes registered student and staff totals and weekly active students every
15 seconds while visible, and when the tab is focused or becomes visible. Counts come from
the institution user totals; department registration totals are used if user totals are not
available to the account. Failed refreshes keep the last known counts visible and show an error.
