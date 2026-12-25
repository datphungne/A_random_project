import { showDate } from "./dates";
import type { Criterion } from "./extract";
import type { Tender } from "./model";

export function draftLetter(companyName: string, tender: Tender, c: Criterion, reason: string): string {
  return [
    `Kính gửi: Bên mời thầu`,
    `Công ty chúng tôi, ${companyName}, đang nghiên cứu hồ sơ mời thầu gói thầu “${tender.name}”${tender.closing ? `, đóng thầu ngày ${showDate(tender.closing)}` : ""}.`,
    `Hồ sơ mời thầu${c.page ? `, trang ${c.page},` : ""} có yêu cầu về ${c.name.toLowerCase()}: “${c.quote}”.`,
    `Chúng tôi nhận thấy: ${reason.trim().replace(/\.$/, "")}.`,
    `Đề nghị Bên mời thầu làm rõ căn cứ của yêu cầu trên và xem xét điều chỉnh nếu phù hợp, để các nhà thầu có năng lực tương đương có thể tham dự.`,
    `Trân trọng cảm ơn.`,
    companyName,
  ].join("\n\n");
}

export async function downloadDocx(text: string, fileName: string): Promise<void> {
  const { Document, Packer, Paragraph, TextRun, AlignmentType } = await import("docx");
  const font = "Times New Roman";
  const body = text.split(/\n+/).map((line) => new Paragraph({ spacing: { after: 160, line: 320 }, children: [new TextRun({ text: line, font, size: 26 })] }));
  const title = new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 320 }, children: [new TextRun({ text: "ĐỀ NGHỊ LÀM RÕ HỒ SƠ MỜI THẦU", bold: true, font, size: 28 })] });
  const blob = await Packer.toBlob(new Document({ sections: [{ children: [title, ...body] }] }));
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: fileName }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
