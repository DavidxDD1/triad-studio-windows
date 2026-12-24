import { useState } from "react";
import { Modal, Icon, LoadingLabel } from "../ui";

export interface CliStatusItem {
  provider: "agy" | "clidex" | "codex";
  label: string;
  path: string | null;
  available: boolean;
  loginCommand: string;
  hint: string;
}

export interface CliStatusPayload {
  generatedAt: string;
  items: CliStatusItem[];
}

interface Props {
  status: CliStatusPayload;
  onDone: () => void;
  onNotify: (message: string, icon?: string) => void;
}

export function CliOnboarding({ status, onDone, onNotify }: Props) {
  const [opening, setOpening] = useState<string | null>(null);

  async function openLogin(provider: CliStatusItem["provider"]) {
    if (opening) return;
    setOpening(provider);
    try {
      const response = await fetch("/api/cli-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider })
      });
      const result = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error || "无法打开 PowerShell");
      onNotify("PowerShell 已打开");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "无法打开 PowerShell", "!");
    } finally {
      setOpening(null);
    }
  }

  return <Modal open title="检查本机 CLI" description="Triad Studio 会复用各 CLI 的本机登录状态，不保存 Token。缺少某个 CLI 时仍可继续使用其他模型。"
    onClose={onDone} className="sp-cli-onboarding"
    footer={<button type="button" className="sp-btn-ink" onClick={onDone}>进入工作台</button>}>
    <div className="sp-cli-list" aria-label="CLI 可用状态">
      {status.items.map(item => <div className="sp-cli-item" key={item.provider}>
        <div className="sp-cli-item-head">
          <strong>{item.label}</strong>
          <span className={item.available ? "sp-cli-state is-ready" : "sp-cli-state is-missing"}>
            <Icon name={item.available ? "check" : "warning"} size="sm" />
            {item.available ? "已发现" : "未发现"}
          </span>
        </div>
        <code>{item.path || item.loginCommand}</code>
        <p>{item.hint}</p>
        <button type="button" className="sp-btn-ghost" onClick={() => void openLogin(item.provider)} disabled={opening !== null}>
          {opening === item.provider ? <LoadingLabel>打开中</LoadingLabel> : "打开 PowerShell"}
        </button>
      </div>)}
    </div>
  </Modal>;
}
