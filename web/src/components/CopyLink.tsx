import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function CopyLink({ path, label }: { path: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(location.origin + path);
    setCopied(true);
    setTimeout(() => setCopied(false), 2_000);
  };
  return (
    <button className="btn-quiet" onClick={copy}>
      {copied ? <Check size={20} /> : <Copy size={20} />} {copied ? "Link copied" : label}
    </button>
  );
}
