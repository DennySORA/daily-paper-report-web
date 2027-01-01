import { type Paper, type Signal, number, score } from "../data/types";
import { Badge } from "../ui/controls";
import { type Lang, say } from "../data/reading";

function Evidence({ line }: { line: string }) {
  if (!/^https?:\/\/\S+$/iu.test(line)) return line;
  return (
    <a href={line} target="_blank" rel="noopener noreferrer" className="text-brand-cyan hover:underline">
      {line}
    </a>
  );
}

const signals: Record<string, string> = {
  八項評讀: "Eight review criteria",
  六項評讀: "Six review criteria",
  topic: "Topics of interest",
  entity: "Followed authors and affiliations",
  release: "Code or model released",
  venue: "Accepted or published",
  hf: "Hugging Face daily picks",
};
export function Weights({ items, lang = "zh" }: { items: Signal[]; lang?: Lang }) {
  const t = say(lang);
  return (
    <section className="score-sources" aria-label={t("加權依據", "Score sources")}>
      <div>
        <strong>{t("加權依據", "Score sources")}</strong>
        <span>{t("原分", "Score")}</span>
        <span>{t("權重", "Weight")}</span>
        <span>{t("計入", "Points")}</span>
      </div>
      {items.map((item) => (
        <div key={item.key}>
          <span>{t(item.label, signals[item.label] ?? signals[item.key] ?? item.label)}</span>
          <span>{score(item.score)}</span>
          <span>{score(item.weight)}%</span>
          <b title={String(item.points)}>{score(item.points)}</b>
          <div>
            {item.evidence.length
              ? item.evidence.map((line) => (
                  <p key={line}>
                    <Evidence line={line} />
                  </p>
                ))
              : item.key === "model"
                ? item.label === "六項評讀"
                  ? t("依六項評分加權", "Weighted across six review criteria")
                  : t("依八項評分加權", "Weighted across eight review criteria")
                : t("未找到相關證據", "No evidence recorded")}
          </div>
        </div>
      ))}
    </section>
  );
}

export function Byline({
  paper: p,
}: {
  paper: Pick<Paper, "authors" | "affiliations" | "categories" | "affiliation_reason">;
}) {
  return (
    <>
      <section className="grid gap-2">
        <h3 className="m-0 text-data font-semibold">研究領域</h3>
        <div className="flex flex-wrap gap-1">
          {p.categories.map((c) => (
            <Badge key={c} tone="entity">
              {c}
            </Badge>
          ))}
        </div>
      </section>
      <section className="grid gap-1">
        <h3 className="m-0 text-data font-semibold">機構與學校</h3>
        <div className="text-body wrap-anywhere text-fg-secondary">
          {p.affiliations && p.affiliations.length > 0
            ? p.affiliations.join(" · ")
            : (p.affiliation_reason ?? "尚無可確認的機構")}
        </div>
      </section>
      <section className="grid gap-1">
        <h3 className="m-0 text-data font-semibold">
          作者 <span className="machine text-fg-tertiary">{number(p.authors.length)}</span>
        </h3>
        <div className="text-body wrap-anywhere text-fg-secondary">{p.authors.join(" · ")}</div>
      </section>
    </>
  );
}
