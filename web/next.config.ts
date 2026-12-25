import type { NextConfig } from "next";

// Có máy chủ thì chỉ mở đúng một địa chỉ đó
const api = process.env.NEXT_PUBLIC_API_URL ? ` ${new URL(process.env.NEXT_PUBLIC_API_URL).origin}` : "";
const dev = process.env.NODE_ENV === "development";
// connect-src 'self': trình duyệt chặn mọi lệnh gửi dữ liệu sang máy chủ khác
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", `connect-src 'self' data: blob:${api}`, "worker-src 'self' blob:",
  "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
].join("; ");
const headers = [
  { key: "Content-Security-Policy", value: csp }, { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true, poweredByHeader: false, turbopack: { root: import.meta.dirname },
  headers: async () => [{ source: "/:path*", headers }],
};
export default nextConfig;
