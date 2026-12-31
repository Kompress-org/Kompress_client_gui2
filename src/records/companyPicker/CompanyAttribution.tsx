import { translate as tr } from "@/i18n";
import { CompanySource } from "@/records/lib/companies";
import { Hint } from "@/shared/ui/hint";

export function CompanyAttribution({ sources }: { sources: CompanySource[] }) {
  return <>{sources.map((source) => <span key={source}>
    {source === CompanySource.SlovakRpo ? <>{tr("ui-message-830ed8e29e6b")} <a className="underline" href="https://rpo.minv.sk/" target="_blank" rel="noreferrer">rpo.minv.sk</a></>
      : source === CompanySource.CzechAres ? <>{tr("ui-message-8f63d35f56fa")} <a className="underline" href="https://ares.gov.cz/" target="_blank" rel="noreferrer">ares.gov.cz</a></>
      : source === CompanySource.Manual ? tr("companies-manual") : <>GLEIF<Hint id="companies-lei-coverage" /> · <a className="underline" href="https://www.gleif.org/" target="_blank" rel="noreferrer">gleif.org</a> · CC0</>}
    {" "}
  </span>)}</>;
}
