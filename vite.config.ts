import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves this app at /macau-blackjack/. Local dev and the Grok
// Build site stay at /. The Pages workflow sets VITE_BASE_PATH.
const base = process.env.VITE_BASE_PATH || "/";

export default defineConfig({
  base,
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
