# Browser walkthroughs

End-to-end checks run against the production build in Chrome at phone size (Playwright for Python).

```bash
npm run build && npx vite preview --port 4173 &
pip install playwright && python -m playwright install chromium
python scripts/e2e_walkthrough.py   # 17 checks: upgrade, undo, ledger, units, regulatory states, backup, delete-all
python scripts/e2e_offline.py       # 14 checks: everything offline after one online visit
```

The scripts use `executable_path='/usr/bin/google-chrome'`; remove that argument to use Playwright's own Chromium.
Screenshots go to `./capturas/` (git-ignored).
