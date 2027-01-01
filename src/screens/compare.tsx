import { Paragraphs } from "./paragraphs";
import { ArrowLeft, Bookmark, ExternalLink, Link2, X } from "lucide-react";
import { useMemo } from "react";
import { toggle, type Shelves } from "../data/shelves";
import { type Lang, axisName, copyLink, reviewParts, say, stageOf, titleOf } from "../data/reading";
import { type Day, type Story, dayPath, linkTo, score } from "../data/types";
import { Weights } from "./weights";

export interface ListProps {
  stories: Story[];
  shelves: Shelves;
  pending: number;
  failed: Day[];
  retry: () => void;
}
export function LoadState({
  failed,
  pending,
  retry,
  lang = "zh",
}: Pick<ListProps, "failed" | "pending" | "retry"> & { lang?: Lang }) {
  const t = say(lang);
  return (
    <>
      {pending > 0 && (
        <div className="px-4 py-2 text-data text-fg-secondary" role="status">
          {t("正在讀取日報", "Loading reports")} · {pending}
        </div>
      )}
      {failed.length > 0 && (
        <div className="row px-4 py-2 text-data text-warning" role="alert">
          {failed.map((d) => d.date).join(", ")} {t("讀取失敗", "Failed to load")}
          <button type="button" className="rim" onClick={retry}>
            {t("重試", "Retry")}
          </button>
        </div>
      )}
    </>
  );
}
export function Compare({
  stories,
  shelves,
  pending,
  failed,
  retry,
  lang,
  date,
}: ListProps & { lang: Lang; date: string }) {
  const t = say(lang);
  const chosen = useMemo(() => {
    const byKey = new Map(stories.map((s) => [s.key, s]));
    return shelves.compare.flatMap((id) => {
      const entry = byKey.get(id);
      return entry?.paper ? [entry] : [];
    });
  }, [stories, shelves.compare]);
  const axes = [...new Set(chosen.flatMap((s) => s.paper?.axes?.map((a) => a.label) ?? []))];
  const sections: [string, (s: Story) => string | undefined][] = [
    [t("未評原因", "Unrated"), (s) => s.paper?.unrated_reason ?? undefined],
  ];
  for (const name of axes) {
    sections.push([
      axisName(name, lang),
      (s) => {
        const i = s.paper?.axes?.findIndex((a) => a.label === name) ?? -1;
        const axis = s.paper?.axes?.[i];
        if (!axis) return;
        const comment = lang === "en" ? (s.paper?.en?.comments[i] ?? axis.comment) : axis.comment;
        return score(axis.score) + " / 100" + (comment != null && comment !== "" ? "\n" + comment : "");
      },
    ]);
  }
  for (const [key, zh, en] of reviewParts)
    sections.push([
      t(zh, en),
      (s) => (lang === "en" ? s.paper?.en?.[key] : undefined) ?? (key === "summary" ? s.summary : s.paper?.[key]),
    ]);
  sections.push(
    [t("原始摘要", "Abstract"), (s) => s.paper?.abstract],
    [t("作者", "Authors"), (s) => s.paper?.authors.join(", ")],
    [
      t("機構與學校", "Affiliations"),
      (s) =>
        s.paper?.affiliations && s.paper.affiliations.length > 0
          ? s.paper.affiliations.join(" · ")
          : (s.paper?.affiliation_reason ?? undefined),
    ],
    [t("主題", "Topics"), (s) => s.paper?.categories.join(" · ")],
  );
  const back = chosen.find((s) => s.date === date) ?? chosen[0];
  return (
    <>
      <header className="daily-header row">
        <h1>{t("並排比較", "Compare papers")}</h1>
        <small className="tag">{chosen.length}</small>
        <a className="push rim" href={"#" + (back ? linkTo(back) : dayPath(date))}>
          <ArrowLeft />
          {t("返回日報", "Back to daily")}
        </a>
      </header>
      <LoadState pending={pending} failed={failed} retry={retry} lang={lang} />
      <div className="box compare-table">
        {chosen.length === 0 ? (
          pending === 0 && (
            <div className="empty">
              {t("在論文旁按「比較」，即可跨日並排閱讀。", "Choose Compare on any paper to view it here.")}
            </div>
          )
        ) : (
          <table style={{ minWidth: chosen.length * 428 + 136 }}>
            <thead>
              <tr>
                <th scope="col">{t("比較項目", "Criteria")}</th>
                {chosen.map((s) => (
                  <th key={s.key} scope="col">
                    <div className="row faint">
                      {s.date} · {stageOf(s, lang)}
                      {s.paper?.score != null && (s.paper.rank != null || s.paper.place !== undefined) && (
                        <b className="push">
                          {s.paper.rank == null ? "" : "#" + String(s.paper.rank) + " · "}
                          {score(s.paper.score)}
                        </b>
                      )}
                    </div>
                    <a href={"#" + linkTo(s)} title={titleOf(s, lang)}>
                      {titleOf(s, lang)}
                    </a>
                    <div className="row">
                      <a href={s.url} target="_blank" rel="noreferrer">
                        arXiv
                        <ExternalLink />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          toggle("saved", s.key);
                        }}
                        aria-pressed={shelves.saved.includes(s.key)}
                      >
                        <Bookmark />
                        {shelves.saved.includes(s.key) ? t("已收藏", "Saved") : t("收藏", "Save")}
                      </button>
                      <button
                        type="button"
                        title={t("複製日報連結", "Copy daily link")}
                        onClick={() => {
                          copyLink(s, lang);
                        }}
                      >
                        <Link2 />
                      </button>
                      <button
                        type="button"
                        className="push"
                        onClick={() => {
                          toggle("compare", s.key);
                        }}
                      >
                        <X />
                        {t("移出比較", "Remove")}
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chosen.some((s) => (s.paper?.breakdown?.length ?? 0) > 0) && (
                <tr>
                  <th scope="row">{t("加權依據", "Score sources")}</th>
                  {chosen.map((s) => (
                    <td key={s.key}>
                      {s.paper?.breakdown?.length !== undefined && s.paper.breakdown.length > 0 ? (
                        <Weights items={s.paper.breakdown} lang={lang} />
                      ) : (
                        "—"
                      )}
                    </td>
                  ))}
                </tr>
              )}
              {sections
                .filter(([, value]) => chosen.some((s) => (value(s) ?? "") !== ""))
                .map(([name, value]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    {chosen.map((s) => (
                      <td key={s.key}>
                        <Paragraphs text={(value(s) ?? "") || "—"} />
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
