// vite.config.js
import { defineConfig } from "vite";

export default defineConfig({
  root: ".", // use the app folder as root
  base: "./", // ensure relative asset URLs when deployed behind Cloudflare
  publicDir: "public", // optional; ignore if none
  build: {
    outDir: "dist", // ensure a separate dist per app
    emptyOutDir: true
  },
  server: {
    host: "0.0.0.0", // allow Cloudflare tunnel access
    port: process.env.PORT || 8080
  }
});
