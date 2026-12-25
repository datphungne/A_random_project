import type { Metadata } from "next";
import { TenderList } from "@/components/TenderList";

export const metadata: Metadata = { title: "Gói thầu | We Can Bid" };
export default function Page() { return <TenderList />; }
