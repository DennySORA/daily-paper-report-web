import { type Story, paperStage, linkTo } from "./types";
import { copyAndTell } from "../ui/clipboard";
export type Lang = "zh" | "en";
export const say = (lang: Lang) => (zh: string, en: string) => (lang === "en" ? en : zh);
const axisNames: Record<string, string> = {
  研究價值: "Research value",
  原創貢獻: "Originality",
  方法嚴謹度: "Methodological rigor",
  證據強度: "Evidence",
  適用範圍: "Scope",
  可重現性: "Reproducibility",
  實作效益: "Practical impact",
  表達品質: "Clarity",
};
export function axisName(label: string, lang: Lang) {
  return lang === "zh" ? label : (axisNames[label] ?? label);
}
export function titleOf(s: Story, lang: Lang) {
  return lang === "zh" ? (s.paper?.title_zh ?? s.title) : s.title;
}
export function stageOf(s: Story, lang: Lang) {
  if (lang === "zh") return paperStage(s);
  if (s.paper?.unrated_reason != null) return "Unrated";
  if (s.paper?.place !== undefined) return "Read later · Unranked";
  if (s.paper?.deep_read === false) return "Full text unread · Initial score";
  if (s.paper?.deep_read && (s.paper.rank ?? 0) > 100) return "Reviewed";
  return {
    deep: "Full review",
    abstract: "Abstract review",
    preview: "Waiting for dot",
    "initial-preview": "Screened",
    "deep-preview": "Translating",
  }[s.mode];
}
export function copyLink(s: Story, lang: Lang) {
  copyAndTell(new URL("#" + linkTo(s), location.href).href, say(lang)("已複製日報連結", "Daily link copied"));
}
export const reviewParts = [
  ["insight", "心得", "Insights"],
  ["overview", "概論", "Overview"],
  ["details", "細論", "Details"],
  ["summary", "新摘要", "Summary"],
] as const;
