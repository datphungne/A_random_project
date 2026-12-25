import { Hero } from "@/components/Hero";

/** Trang chủ chỉ có một màn: thấy CAN'T thành CAN, rồi vào làm. Mọi chức năng nằm trên thanh điều hướng và trong từng gói. */
export default function Page() {
  return <main className="home front"><Hero app /></main>;
}
