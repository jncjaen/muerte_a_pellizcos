# Contributing to Muerte a pellizcos

Thanks for your interest! To keep the repository clean and protect the main branch, all changes must come via Pull Requests (PRs) from forks.

## Quick Flow
1. Fork the repo ("Fork" button on GitHub).
2. Clone your fork:
   ```bash
   git clone https://github.com/<your-username>/muerte_a_pellizcos.git
   cd muerte_a_pellizcos
   ```
3. Create a feature branch:
   ```bash
   git checkout -b feature/short-description
   ```
4. Make changes, commit with clear messages:
   ```bash
   git add .
   git commit -m "feat: add X (brief rationale)"
   git push origin feature/short-description
   ```
5. Open a Pull Request against `main` in the upstream repo (`jncjaen/muerte_a_pellizcos`).
6. Wait for review. Address comments, re-push.
7. After approval, the maintainer merges (fast-forward or squash).

## Branching Rules
- No direct pushes to `main` (branch is protected).
- Prefer small, focused PRs (≤ 400 lines diff when possible).
- Use conventional commit prefixes: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`.

## Code Style
- JavaScript/Node: keep existing patterns; avoid large rewrites.
- React: functional components, hooks, no unused state.
- Keep language Spanish for UI texts (`i18n/es.js`).

## Tests (Future)
If/when tests are added, PRs should keep them green. Include at least one test for new logic.

## Security / Sensitive Data
- Do not commit `.env` with secrets.
- No production credentials in examples.

## Licensing
All custom Spanish card/content contributions are released under **CC BY-NC-SA 4.0**. By submitting a PR you agree your contributions follow this license (non-commercial, attribution, share-alike). If you include third‑party text, ensure you have rights or provide source attribution.

## Attribution & Trademark
This project is an unofficial, fan-made adaptation inspired by Cards Against Humanity® (registered trademark of Cards Against Humanity, LLC). Your contributions must not imply endorsement or affiliation.

## PR Checklist
Before marking ready for review:
- [ ] Builds / runs locally (`docker compose up` or local dev) without errors.
- [ ] No lint warnings you introduced (if linting added later).
- [ ] Updated README or docs if behavior changes.
- [ ] UI strings localized when user-facing.

## Communication
Open an Issue first for larger features. Use draft PRs for early feedback. Be respectful and concise.

Thanks for helping improve the game! 
