import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  root: "ui",
  server: {
    port: 5173,
    strictPort: true,
  },
  base: "./",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "ui/window/index.html"),
      },
    },
  },
});