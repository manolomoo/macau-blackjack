# 澳門 21 點基本策略練習

Standalone practice app for Macau blackjack basic strategy (Wizard of Macau chart). Teaching mode, live practice, quick drills, the strategy chart, and the rules are included. Progress is stored in the browser with `localStorage`.

```bash
npm install
npm run dev
npm run build
```

Local dev and the Grok Build site use base `/`. The GitHub Pages workflow builds with `VITE_BASE_PATH=/macau-blackjack/` so the site can live at `https://manolomoo.github.io/macau-blackjack/`.
