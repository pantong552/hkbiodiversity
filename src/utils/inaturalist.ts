/**
 * iNaturalist API Utilities for Biodiversity Project
 */

export interface InatObservation {
  id: number;
  uri: string;
  observed_on_details: {
    date: string;
    hour: number;
    minute: number;
  };
  time_observed_at: string;
  place_guess: string;
  location: string; // "lat,lng"
  photos: {
    url: string;
  }[];
  user: {
    login: string;
    name?: string;
  };
  quality_grade: string;
  geoprivacy?: string | null;
  obscured?: boolean | null;
  taxon_geoprivacy?: string | null;
  taxon?: {
    id?: number;
    name?: string;
    threatened?: boolean | null;
  } | null;
  /** Kept as a fallback for any cached/legacy observation payloads. */
  threatened?: boolean | null;
  positional_accuracy?: number | null;
}

export interface FetchObservationsResult {
  observations: InatObservation[];
  totalResults: number;
}

const completeInatFetchCache: Record<string, Promise<InatObservation[]>> = {};

/**
 * Fetch ALL observations for a specific taxon in Hong Kong with filters
 * Filters: Research Grade and Hong Kong. Accuracy and privacy rules are
 * applied by consumers after the complete result set is fetched.
 */
async function fetchAllInatObservationsUncached(
  taxonId: number,
  onProgress?: (current: number, total: number) => void,
  options?: { includeObscured?: boolean }
): Promise<InatObservation[]> {
  const allObservations: InatObservation[] = [];
  let totalResults = 0;
  const perPage = 200;
  const maxConcurrentPages = 3;
  const maxPages = 50;

  try {
    // Hong Kong place_id is 6903
    const baseUrl = 'https://api.inaturalist.org/v2/observations';
    const baseParams = new URLSearchParams({
      taxon_id: taxonId.toString(),
      place_id: '7613',
      quality_grade: 'research',
      per_page: perPage.toString(),
      fields: '(id:!t,uri:!t,observed_on_details:(date:!t,hour:!t,minute:!t),time_observed_at:!t,place_guess:!t,location:!t,positional_accuracy:!t,geoprivacy:!t,obscured:!t,taxon_geoprivacy:!t,taxon:(id:!t,name:!t,threatened:!t),photos:(url:!t),user:(login:!t,name:!t),quality_grade:!t)',
      total_results: 'true'
    });
    // Map data should remain limited to public, accurate locations. Temporal
    // trends may include observations whose location is obscured.
    if (!options?.includeObscured) {
      baseParams.set('geoprivacy', 'open');
      baseParams.set('obscuration', 'none');
    }


    const fetchPage = async (page: number) => {
      const response = await fetch(`${baseUrl}?${baseParams.toString()}&page=${page}`);
      if (!response.ok) {
        throw new Error(`iNaturalist API error: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        results: (data.results || []) as InatObservation[],
        totalResults: data.total_results || 0,
      };
    };

    const logPage = (page: number, results: InatObservation[], apiTotalResults: number) => {
      console.debug('[iNat fetch] page response', {
        taxonId,
        page,
        pageResults: results.length,
        apiTotalResults,
        accumulatedResults: allObservations.length,
        pageMissingLocation: results.filter((observation: InatObservation) => !observation.location).length,
        pageMissingDate: results.filter((observation: InatObservation) => !observation.observed_on_details?.date).length,
        pageAccuracyOver1km: results.filter((observation: InatObservation) => Number(observation.positional_accuracy) > 1000).length,
        pageThreatened: results.filter((observation: InatObservation) => String(observation.taxon?.threatened ?? observation.threatened).toLowerCase() === 'true').length,
        filters: {
          place_id: baseParams.get('place_id'),
          quality_grade: baseParams.get('quality_grade'),
          geoprivacy: baseParams.get('geoprivacy'),
          obscuration: baseParams.get('obscuration'),
          acc_below_or_equal: baseParams.get('acc_below_or_equal')
        }
      });
    };

    const firstPage = await fetchPage(1);
    totalResults = firstPage.totalResults;
    allObservations.push(...firstPage.results);
    logPage(1, firstPage.results, firstPage.totalResults);

    if (onProgress) {
      onProgress(allObservations.length, totalResults);
    }

    let hasMoreResults = firstPage.results.length === perPage && allObservations.length < totalResults;
    let nextPage = 2;

    while (hasMoreResults && nextPage <= maxPages) {
      const pageNumbers = Array.from(
        { length: Math.min(maxConcurrentPages, maxPages - nextPage + 1) },
        (_, index) => nextPage + index
      );
      const pages = await Promise.allSettled(pageNumbers.map(page => fetchPage(page)));

      for (let index = 0; index < pages.length; index++) {
        const pageResult = pages[index];
        if (pageResult.status === 'rejected') {
          throw pageResult.reason;
        }

        const page = pageResult.value;
        allObservations.push(...page.results);
        logPage(pageNumbers[index], page.results, page.totalResults);

        if (onProgress) {
          onProgress(allObservations.length, totalResults);
        }

        if (page.results.length < perPage || allObservations.length >= totalResults) {
          hasMoreResults = false;
          break;
        }
      }

      nextPage += pageNumbers.length;
    }

    console.debug('[iNat fetch] complete', {
      taxonId,
      fetchedResults: allObservations.length,
      missingLocation: allObservations.filter(observation => !observation.location).length,
      missingDate: allObservations.filter(observation => !observation.observed_on_details?.date).length,
      dates: allObservations.map(observation => observation.observed_on_details?.date || null)
    });

    return allObservations;
  } catch (error) {
    console.error('Error fetching iNaturalist observations:', error);
    return allObservations; // Return what we have so far
  }
}

/**
 * Fetch the complete observation set once per taxon. Consumers decide how to
 * use the data: trends keep all observations, while the map ignores records
 * without usable public coordinates during spatial aggregation.
 */
export function fetchAllInatObservations(
  taxonId: number,
  onProgress?: (current: number, total: number) => void,
  _options?: { includeObscured?: boolean }
): Promise<InatObservation[]> {
  const includeObscured = _options?.includeObscured ?? true;
  const cacheKey = `${taxonId}|observation-fields-v2|${includeObscured}`;
  if (!completeInatFetchCache[cacheKey]) {
    completeInatFetchCache[cacheKey] = fetchAllInatObservationsUncached(
      taxonId,
      onProgress,
      { includeObscured }
    );
  }
  return completeInatFetchCache[cacheKey];
}
