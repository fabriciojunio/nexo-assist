import { terms } from '@nexo/core';
import { DEMO_ARTICLES, type Article } from './articles.ts';

export type ArticleMatch = {
  id: string;
  title: string;
  body: string;
  /** Falso quando o artigo existe, mas não vale para o computador da pessoa. */
  applies: boolean;
  limitation: string | null;
};

const MAX_RESULTS = 3;
const MIN_SCORE = 1.5;
const TITLE_WEIGHT = 2;

/** Termo raro na central vale mais: "809" aponta um artigo, "rede" aponta vários. */
function buildIndex(articles: Article[]) {
  const entries = articles.map((article) => ({
    article,
    title: terms(article.title),
    all: terms(`${article.title} ${article.keywords}`),
  }));
  const weight = (term: string): number => {
    const holders = entries.filter(({ all }) => all.has(term)).length;
    return holders === 0 ? 0 : Math.log(1 + entries.length / holders);
  };
  return { entries, weight };
}

export type HelpCenter = { search: (query: string, operatingSystem: string) => ArticleMatch[] };

export function createHelpCenter(articles: Article[] = DEMO_ARTICLES): HelpCenter {
  const { entries, weight } = buildIndex(articles);
  return {
    search(query, operatingSystem) {
      const wanted = [...terms(query)];
      return entries
        .map(({ article, title, all }) => ({
          article,
          score: wanted.reduce(
            (sum, term) => sum + (all.has(term) ? weight(term) * (title.has(term) ? TITLE_WEIGHT : 1) : 0),
            0,
          ),
        }))
        .filter(({ score }) => score >= MIN_SCORE)
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RESULTS)
        .map(({ article }) => {
          const applies = article.appliesTo.length === 0 || article.appliesTo.includes(operatingSystem);
          return {
            id: article.id,
            title: article.title,
            body: article.body,
            applies,
            limitation: applies
              ? null
              : `Vale só para ${article.appliesTo.join(', ')}; o computador desta pessoa é ${operatingSystem}.`,
          };
        });
    },
  };
}
