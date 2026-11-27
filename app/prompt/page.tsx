import fs from "node:fs/promises";
import path from "node:path";
import { PublicPage } from "@/components/jhuri/public-shell";

export const metadata = { title: "Master prompt" };

export default async function PromptPage() {
  const text = await fs.readFile(path.join(process.cwd(), "docs", "MASTER_PROMPT.md"), "utf8").catch(() => null);
  return (
    <PublicPage title="Master prompt" intro="The single prompt this product was built from.">
      {text ? (
        <pre className="receipt overflow-x-auto whitespace-pre-wrap break-words p-5 text-sm leading-relaxed">{text}</pre>
      ) : (
        <p className="receipt p-5">The file <code>docs/MASTER_PROMPT.md</code> is not present in this deployment.</p>
      )}
    </PublicPage>
  );
}
