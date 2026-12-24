import React, { useEffect, useState } from "react";
import type { StudioConfig } from "../types";
import { Button, Card, Mono, Select, NumberField } from "../ui";
import { CLAUDE_MODELS as claudeCatalog } from "../../runtime/scripts/claude-models.mjs";

interface RulesPageProps {
  config: StudioConfig;
  onConfigSaved: (next: StudioConfig) => void;
  onNotify: (message: string) => void;
}

const CLAUDE_MODELS = claudeCatalog.flatMap(({ value, efforts }) =>
  efforts.map(effort => `${value}-${effort}`)
);

export const RulesPage: React.FC<RulesPageProps> = ({ config, onConfigSaved, onNotify }) => {
  const [policy, setPolicy] = useState<{ path: string; content: string } | null>(null);
  const [draft, setDraft] = useState<StudioConfig>(config);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  useEffect(() => {
    fetch("/api/policy")
      .then((r) => r.json())
      .then((data) => setPolicy(data))
      .catch(() => setPolicy({ path: "runtime/rules/AGENTS.md", content: "读取规则失败" }));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const invalid = e.currentTarget.querySelector<HTMLInputElement>("input:invalid");
    if (invalid) {
      onNotify(`请输入 ${invalid.min}–${invalid.max} 之间的整数`);
      invalid.focus();
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft)
      });
      if (!res.ok) throw new Error("保存失败");
      const next = (await res.json()) as StudioConfig;
      onConfigSaved(next);
      onNotify("守门阈值与模型配置已保存到 ~/.triad-studio/config.json");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="s-ui studio-container">
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <h1 className="s-h2">规则与守门</h1>
      </header>

      <div className="rules-grid">
        {/* Left: Read-only global AGENTS.md */}
        <Card>
          <div style={{ marginBottom: 14 }}>
            <h2 className="s-h3">全局派活规则（只读）</h2>
            {policy && (
              <div style={{ marginTop: 4 }}>
                <Mono className="s-tertiary">{policy.path.replace(/^\/Users\/[^/]+/, "~")}</Mono>
              </div>
            )}
          </div>
          <pre className="policy-pre">{policy ? policy.content : "正在读取 AGENTS.md…"}</pre>
        </Card>

        {/* Right: Editable Base Web Grouped Settings Card */}
        <form noValidate onSubmit={handleSave}>
          <Card>
            <div className="section-bar">
              <h2 className="s-h3">守门与模型参数</h2>
              <Mono className="s-tertiary">~/.triad-studio/config.json</Mono>
            </div>

            <div className="settings-group">
              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="s-body">Claude 默认档位</span>
                  <span className="s-caption s-tertiary">绿灯放行时使用</span>
                </div>
                <div className="settings-row-control">
                  <Select label="Claude 默认档位" disabled={saving} value={draft.claude.defaultModel}
                    options={CLAUDE_MODELS.map(value => ({ value, label: value }))}
                    onChange={value => setDraft({ ...draft, claude: { ...draft.claude, defaultModel: value } })} />
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="s-body">重度架构 / 卡壳档位</span>
                  <span className="s-caption s-tertiary">--heavy 升级档位</span>
                </div>
                <div className="settings-row-control">
                  <Select label="重度架构 / 卡壳档位" disabled={saving} value={draft.claude.heavyModel}
                    options={CLAUDE_MODELS.map(value => ({ value, label: value }))}
                    onChange={value => setDraft({ ...draft, claude: { ...draft.claude, heavyModel: value } })} />
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="s-body">黄灯降级档位</span>
                  <span className="s-caption s-tertiary">低于预警线自动切换</span>
                </div>
                <div className="settings-row-control">
                  <Select label="黄灯降级档位" disabled={saving} value={draft.claude.fallbackModel}
                    options={CLAUDE_MODELS.map(value => ({ value, label: value }))}
                    onChange={value => setDraft({ ...draft, claude: { ...draft.claude, fallbackModel: value } })} />
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="s-body">预警降级阈值 (%)</span>
                  <span className="s-caption s-tertiary">低于此值自动切 Sonnet</span>
                </div>
                <div className="settings-row-control">
                  <NumberField label="预警降级阈值 (%)" min={10} max={90} value={draft.claude.warnThresholdPercent}
                    onChange={value => setDraft({ ...draft, claude: { ...draft.claude, warnThresholdPercent: value } })} />
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="s-body">红线拦截阈值 (%)</span>
                  <span className="s-caption s-tertiary">触发退出码 42 需人工确认</span>
                </div>
                <div className="settings-row-control">
                  <NumberField label="红线拦截阈值 (%)" min={1} max={80} value={draft.claude.blockThresholdPercent}
                    onChange={value => setDraft({ ...draft, claude: { ...draft.claude, blockThresholdPercent: value } })} />
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-info">
                  <span className="s-body">额度缓存 TTL (秒)</span>
                  <span className="s-caption s-tertiary">agy usage 采样缓存时长</span>
                </div>
                <div className="settings-row-control">
                  <NumberField label="额度缓存 TTL (秒)" min={15} max={600} value={draft.quotaCacheTtlSeconds}
                    onChange={value => setDraft({ ...draft, quotaCacheTtlSeconds: value })} />
                </div>
              </div>
            </div>

            <div style={{ marginTop: 18 }}>
              <Button type="submit" variant="primary" fullWidth loading={saving}>
                保存配置
              </Button>
            </div>
          </Card>
        </form>
      </div>
    </div>
  );
};
