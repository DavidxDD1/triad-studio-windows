// Shared by the settings UI, the workflow server and the standalone advisor.
const opus = "claude-opus-5-6";
export const CLAUDE_DEFAULTS = {
  model: opus,
  effort: "medium",
  defaultModel: `${opus}-medium`,
  heavyModel: `${opus}-high`,
  fallbackModel: "claude-sonnet-5-5-medium",
  warnThresholdPercent: 35,
  blockThresholdPercent: 15,
  maxTimeoutSeconds: 180
};

export const CLAUDE_MODELS = [
  { value: opus, label: "Claude Opus 5.6", efforts: ["low", "medium", "high", "xhigh", "max"] },
  { value: "claude-opus-5-5", label: "Claude Opus 5.5", efforts: ["low", "medium", "high"] },
  { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", efforts: ["low", "medium", "high"] },
  { value: "haiku", label: "Claude Haiku", efforts: ["low", "medium", "high"] }
];
