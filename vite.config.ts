import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/languish/",
  plugins: [solid()],
});
