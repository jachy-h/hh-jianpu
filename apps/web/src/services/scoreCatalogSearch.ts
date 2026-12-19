import { scoreActivityMarkers } from './scoreActivity';
import type { MyScore } from './myScores';
import { SCORE_CATEGORIES } from './scoreLibrary';

export function searchScoreCatalog(myScores: readonly MyScore[], query: string) {
  const text = query.trim().toLocaleLowerCase();
  const visibleScores = myScores.filter(score => score.title.toLocaleLowerCase().includes(text));
  const libraryMatches = SCORE_CATEGORIES.flatMap(category =>
    category.scores.filter(score => score.name.toLocaleLowerCase().includes(text))
      .map(score => ({ category, score })),
  );
  return {
    isSearching: text.length > 0,
    visibleScores,
    libraryMatches,
    activityMarkers: scoreActivityMarkers(visibleScores),
  };
}
