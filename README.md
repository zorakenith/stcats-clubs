# St Cat's Y1/Y2 Clubs Planner

Unofficial parent helper for St Catherine's British School Lower School
co-curricular clubs 2026–27, Years 1 & 2. Browse and filter clubs, plan
picks per child with clash warnings and cost totals.

- Data transcribed from the official Co-Curricular Programme Booklet 2026–27.
  **Always confirm details and sign up on SchoolsBuddy.**
- All "my children" data is stored in the browser's localStorage only.
  Nothing is sent to any server.

## Develop

No build step. Serve locally:

    python3 -m http.server 8788

## Test

    node --test 'test/*.mjs'

## Deploy

Cloudflare Pages, static, repo root as output directory. No build command.
