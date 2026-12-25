import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Đăng nhập | We Can Bid" };
export default function Page() { return <Suspense><AuthForm mode="login" /></Suspense>; }
