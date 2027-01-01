import { type Story, paperStage, linkTo, reviewOf } from "./types";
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
  新資訊: "New information",
  第一手證據: "First-hand evidence",
  實用: "Usefulness",
  深度: "Depth",
  可信: "Credibility",
  清楚: "Clarity",
};
export function axisName(label: string, lang: Lang) {
  return lang === "zh" ? label : (axisNames[label] ?? label);
}
export function titleOf(s: Story, lang: Lang) {
  return lang === "zh" ? (reviewOf(s)?.title_zh ?? s.title) : s.title;
}
const stageNames: Record<string, string> = {
  未評: "Unrated",
  "補讀 · 不列入名次": "Read later · Unranked",
  "未讀全文 · 初評": "Full text unread · Initial score",
  全文已評: "Reviewed",
  全文精選: "Full review",
  摘要初選: "Abstract review",
  "等 dot 打分": "Waiting for dot",
  "dot 初評已凍結": "Screened",
  "dot 深讀翻譯中": "Translating",
};
export function stageOf(s: Story, lang: Lang) {
  const stage = paperStage(s);
  return lang === "zh" ? stage : (stageNames[stage] ?? stage);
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
