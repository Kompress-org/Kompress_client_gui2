checklist-title = Čo je na faktúre a kde to máte
checklist-vat = DPH { $rate } %
checklist-unnamed = Položka bez názvu
checklist-state-linked = Vo vašich tabuľkách
checklist-state-not-needed = Netreba
checklist-state-open = Ešte chýba

checklist-open-item = nie je vo vašich tabuľkách
checklist-not-needed = netreba
checklist-link = Pripojiť
checklist-link-record = Pripojiť { $record }
checklist-create = Vytvoriť
checklist-mark-not-needed = Netreba
checklist-take-back = Predsa treba
checklist-which-table = Ktorá tabuľka?
checklist-more = Ďalšie možnosti · { $item }
checklist-link-more = Pripojiť ďalší záznam z
checklist-create-more = Vytvoriť ďalší záznam v
checklist-open = Otvoriť { $record }
checklist-elsewhere = pripojené v tabuľke, ku ktorej nemáte prístup
checklist-elsewhere-too = pripojené aj v tabuľke, ku ktorej nemáte prístup

checklist-together = spolu { $sum } z { $total }
checklist-differs = { $kind ->
    [credit] dobropis { $document }, { $place } { $tables }
   *[invoice] faktúra { $document }, { $place } { $tables }
    }
checklist-differs-vat = DPH { $document }, { $place } { $tables }
checklist-your-tables = vaše tabuľky

checklist-left = { $count ->
    [one] { $count } vec ešte nie je vo vašich tabuľkách.
    [few] { $count } veci ešte nie sú vo vašich tabuľkách.
   *[other] { $count } vecí ešte nie je vo vašich tabuľkách.
    }
checklist-show-open = Ukázať prvú, ktorá ešte chýba
checklist-finished = Všetko je vo vašich tabuľkách.
checklist-finished-marked = Všetko je vo vašich tabuľkách alebo to netreba.
checklist-create-missing = Vytvoriť všetko, čo chýba
checklist-created = Vytvorené: { $tables }.
checklist-linked-only = Zodpovedajúce záznamy sú pripojené. Nič nové nebolo treba vytvoriť.
checklist-created-none = Nič sa nedalo vytvoriť. Dôvod je v zozname.
checklist-all-lines = Všetky chýbajúce riadky: { $reason }
checklist-link-right = { $account ->
    [admin] Na pripojenie treba právo meniť záznamy. Má ho bežný účet, účet správcu nie.
   *[other] Na pripojenie treba právo meniť záznamy. Požiadajte oň správcu.
    }

checklist-replace = Pripojiť ho k tejto faktúre?
checklist-replace-help = Tento záznam je už pripojený k niečomu inému: { $linked }. Toto prepojenie by sa nahradilo.
checklist-replace-unnamed = Tento záznam je už pripojený k niečomu inému. Toto prepojenie by sa nahradilo.
checklist-replace-confirm = Nahradiť prepojenie
checklist-unfinished = V tabuľke { $table } je rozpísaný nový záznam
checklist-unfinished-help = Najprv ho uložte alebo zahoďte. Potom môžete z faktúry vytvoriť ďalší.
checklist-unfinished-open = Otvoriť ho
checklist-other-year = Tento záznam je v roku { $year }
checklist-other-year-help = Celý program sa prepne na { $year }.
checklist-switch-year = Prepnúť na { $year }
