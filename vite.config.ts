import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  // Deployed as a GitHub Pages project site; override with BASE_PATH when needed.
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  // garu-ko resolves its model with `new URL('../models/base.gmdl', import.meta.url)`,
  // so Vite has to treat .gmdl as an asset rather than try to parse it.
  assetsInclude: ["**/*.gmdl"],
  worker: {
    format: "es",
  },
  build: {
    target: "es2022",
  },
});
