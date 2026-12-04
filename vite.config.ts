import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    host: true,
    // Arena-превью подставляет свой Host-заголовок — не блокируем его
    allowedHosts: true,
  },
  preview: {
    host: true,
    allowedHosts: true,
  },
  test: {
    environment: "node",
    include: ["src/**/__tests__/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts", "src/app/**/*.ts", "src/utils/**/*.ts"],
      exclude: [
        "**/__tests__/**",
        "src/lib/matgen/presets/**", // данные пресетов покрыты parity-тестом
        "src/lib/matgen/index.ts", // barrel-реэкспорт
        "src/lib/matgen/baker.ts", // требует WebGL — покрывается tests/visual
      ],
      reporter: ["text", "html"],
    },
  },
});
