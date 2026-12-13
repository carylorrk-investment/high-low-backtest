import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Relative base path ('./') works seamlessly on GitHub Pages (any repo subpath) and local preview.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
});
