import type { Metadata } from "next";
import { Suspense } from "react";
import { Importer } from "@/components/Importer";

export const metadata: Metadata = { title: "Thêm hồ sơ | We Can Bid" };
export default function Page() { return <Suspense><Importer /></Suspense>; }
