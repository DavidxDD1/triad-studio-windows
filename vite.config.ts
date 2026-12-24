import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5175,
    strictPort: true,
    fs: { deny: [".env", ".env.*", "*.{crt,pem,key}", "**/.git/**", "**/work/**", "**/releases/**"] },
    proxy: {
      "/api": { target: "http://127.0.0.1:4325", changeOrigin: true },
      "/ws": {
        target: "ws://127.0.0.1:4325",
        changeOrigin: true,
        ws: true
      }
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true
  }
});
