import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "../..",
  // Prepared before the first page load. Found late, they'd make Vite reload the page mid-game.
  optimizeDeps: {
    include: [
      "react",
      "react-dom/client",
      "react/jsx-dev-runtime",
      "react-router",
      "three",
      "three/addons/geometries/RoundedBoxGeometry.js",
      "three/addons/utils/BufferGeometryUtils.js",
      "@colyseus/sdk",
    ],
  },
  server: { host: true, port: 5173, strictPort: true },
  preview: { host: true, port: 4173, strictPort: true },
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
});
