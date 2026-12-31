import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { initialCompanyHighlight, rankCompanySuggestions, type CompanyDirectory, type CompanySelection, type CompanySuggestion } from "@/records/lib/companies";
import { nextPickerIndex, type PickerDirection } from "@/records/lib/pickerNavigation";
import { recentCompanies, visitedCompanyIds } from "@/records/recentCompanies/recentCompanies";
import { useWorkspace } from "@/workspace/store";

const TYPING_PAUSE = 300;

/** Finding a company in the registers and verifying the chosen one, for the company field and its full picker. */
export function useCompanySearch({ profile, directory, query, value = "", active, immediateQuery, onSelect, onChanged }: {
  profile: string;
  /** The register to search; without it every enabled one. */
  directory: CompanyDirectory | undefined;
  query: string;
  /** The id of the linked company. A change made elsewhere drops a choice still being verified. */
  value?: string;
  /** While false nothing is asked for, and an unfinished search or verification is dropped. */
  active: boolean;
  /** Text that was there from the start, so its search does not wait for a typing pause. */
  immediateQuery?: string;
  onSelect: (selection: CompanySelection) => void;
  /** The chosen company has other details in its register now and has to be chosen again. */
  onChanged?: () => void;
}) {
  // The server searches from two characters on. Until then the recent companies are offered.
  const searching = query.trim().length >= 2;
  const [recent, setRecent] = useState<CompanySuggestion[]>([]);
  const [found, setFound] = useState<CompanySuggestion[]>([]);
  // The chosen company with the details its register has now, to be looked at and chosen again.
  const [changed, setChanged] = useState<CompanySuggestion>();
  const suggestions = changed ? [changed] : searching ? found : rankCompanySuggestions(recent, query);
  const [highlighted, setHighlighted] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [message, setMessage] = useState("");
  const sequence = useRef(0);
  // Runs the search still waiting for a typing pause.
  const waitingSearch = useRef<() => void>(undefined);
  const callbacks = useRef({ onSelect, onChanged });
  callbacks.current = { onSelect, onChanged };

  useEffect(() => {
    if (!active || searching) return;
    let cancelled = false;
    const { recentRecords, selectedProfile } = useWorkspace.getState();
    void recentCompanies(profile, directory, visitedCompanyIds(recentRecords, profile, selectedProfile))
      .catch(() => [])
      .then((companies) => { if (!cancelled) setRecent(companies); });
    return () => { cancelled = true; };
  }, [profile, directory, active, searching]);

  useLayoutEffect(() => {
    const request = ++sequence.current;
    setVerifying(false);
    setBusy(false);
    setMessage("");
    setHighlighted(-1);
    setChanged(undefined);
    if (!active || !searching) {
      setFound([]);
      return;
    }
    setBusy(true);
    const search = async () => {
      window.clearTimeout(timer);
      waitingSearch.current = undefined;
      try {
        const response = await recordsApi.searchCompanies(profile, directory, query);
        if (request !== sequence.current) return;
        const ranked = rankCompanySuggestions(response.suggestions, query);
        setFound(ranked);
        setHighlighted(initialCompanyHighlight(ranked, query));
        if (response.registry_unavailable) setMessage(tr("companies-registry-unavailable"));
      } catch (error) {
        if (request !== sequence.current) return;
        setFound([]);
        setMessage(translateError(error));
      } finally {
        if (request === sequence.current) setBusy(false);
      }
    };
    const timer = window.setTimeout(search, query === immediateQuery ? 0 : TYPING_PAUSE);
    waitingSearch.current = search;
    return () => { window.clearTimeout(timer); waitingSearch.current = undefined; sequence.current += 1; };
  }, [profile, directory, query, value, active]);

  useEffect(() => () => { sequence.current += 1; }, []);

  async function choose(company: CompanySuggestion) {
    if (busy || verifying || !active) return;
    const request = ++sequence.current;
    setVerifying(true);
    setBusy(false);
    setMessage(tr("companies-verifying"));
    try {
      const result = await recordsApi.selectCompany(profile, company);
      if (request !== sequence.current) return;
      if (result.preview_changed) {
        setChanged({ key: company.key, details: result.details });
        setHighlighted(0);
        setMessage(tr("companies-details-changed"));
        callbacks.current.onChanged?.();
      } else {
        callbacks.current.onSelect(result);
        setFound([]);
        setChanged(undefined);
        setHighlighted(-1);
        setMessage("");
      }
    } catch (error) {
      if (request === sequence.current) setMessage(translateError(error));
    } finally {
      if (request === sequence.current) setVerifying(false);
    }
  }

  return {
    searching,
    suggestions,
    // The previous companies stay, greyed and not choosable, until the new ones arrive.
    current: busy ? -1 : highlighted,
    busy,
    verifying,
    message,
    highlight: setHighlighted,
    /** Moves the highlight one company on or back, stopping at the ends of the list. */
    move(direction: PickerDirection) {
      setHighlighted((index) => nextPickerIndex(index, suggestions.length, direction) ?? -1);
    },
    choose,
    searchNow: () => waitingSearch.current?.(),
    /** The text is about to change: a search or verification of the previous one no longer counts. */
    cancel() {
      sequence.current += 1;
      setHighlighted(-1);
      setVerifying(false);
    },
  };
}

export type CompanySearchState = ReturnType<typeof useCompanySearch>;
