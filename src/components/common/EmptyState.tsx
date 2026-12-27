// 2.0：单行轻文案空状态——无虚线大框、无操作引导语，空视图只安静地说一句话。
import type { ReactNode } from "react";

export default function EmptyState({ children }: { children: ReactNode }) {
  return <p className="ui-empty">{children}</p>;
}
