import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

export function ErrorNotice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-xl border-2 border-risk bg-white p-3 text-base">
      <CircleAlert className="mt-0.5 shrink-0 text-risk" size={20} />
      <span>{children}</span>
    </p>
  );
}
