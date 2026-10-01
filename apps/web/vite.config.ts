import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
if (process.env.SERVE_WEB === "1" && !process.env.VITE_PRIVY_APP_ID)
  throw new Error("VITE_PRIVY_APP_ID is required when building the public web app");

export default defineConfig({
  plugins: [react()],
});
