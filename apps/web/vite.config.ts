import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In dev the API runs on :4000; in production Vercel serves /api on the same domain.
    proxy: { "/api": "http://localhost:4000" },
  },
});
