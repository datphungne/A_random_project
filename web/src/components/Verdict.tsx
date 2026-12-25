/** WE CAN'T BID thành WE CAN BID: chữ 'T gục xuống tại chỗ, BID khép lại. Chỉ dùng transition nên kéo qua lại vẫn liền mạch. */
export function Verdict({ can, unsure }: { can: boolean; unsure: boolean }) {
  if (unsure && !can) return <h1 className="verdict" data-unsure="true">CAN WE BID?</h1>;
  return (
    <h1 className="verdict" data-open={can} aria-live="polite" aria-label={can ? "WE CAN BID" : "WE CAN'T BID"}>
      <span aria-hidden="true">WE CAN</span><span className="verdict-t" aria-hidden="true">’T</span><span className="verdict-bid" aria-hidden="true">BID</span>
    </h1>
  );
}
