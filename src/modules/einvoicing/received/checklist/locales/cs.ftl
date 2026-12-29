checklist-title = Co je na faktuře a kde to máte
checklist-vat = DPH { $rate } %
checklist-unnamed = Položka bez názvu
checklist-state-linked = Ve vašich tabulkách
checklist-state-not-needed = Není třeba
checklist-state-open = Ještě chybí

checklist-open-item = není ve vašich tabulkách
checklist-not-needed = není třeba
checklist-link = Připojit
checklist-link-record = Připojit { $record }
checklist-create = Vytvořit
checklist-mark-not-needed = Není třeba
checklist-take-back = Přece je třeba
checklist-which-table = Která tabulka?
checklist-more = Další možnosti · { $item }
checklist-link-more = Připojit další záznam z
checklist-create-more = Vytvořit další záznam v
checklist-open = Otevřít { $record }
checklist-elsewhere = připojeno v tabulce, ke které nemáte přístup
checklist-elsewhere-too = připojeno i v tabulce, ke které nemáte přístup

checklist-together = celkem { $sum } z { $total }
checklist-differs = { $kind ->
    [credit] dobropis { $document }, { $place } { $tables }
   *[invoice] faktura { $document }, { $place } { $tables }
    }
checklist-differs-vat = DPH { $document }, { $place } { $tables }
checklist-your-tables = vaše tabulky

checklist-left = { $count ->
    [one] { $count } věc ještě není ve vašich tabulkách.
    [few] { $count } věci ještě nejsou ve vašich tabulkách.
   *[other] { $count } věcí ještě není ve vašich tabulkách.
    }
checklist-show-open = Ukázat první, která ještě chybí
checklist-finished = Vše je ve vašich tabulkách.
checklist-finished-marked = Vše je ve vašich tabulkách nebo to není třeba.
checklist-create-missing = Vytvořit vše, co chybí
checklist-created = Vytvořeno: { $tables }.
checklist-linked-only = Odpovídající záznamy jsou připojené. Nic nového nebylo třeba vytvořit.
checklist-created-none = Nic nešlo vytvořit. Důvod je v seznamu.
checklist-all-lines = Všechny chybějící řádky: { $reason }
checklist-link-right = { $account ->
    [admin] K připojení je potřeba právo měnit záznamy. Má ho běžný účet, účet správce ne.
   *[other] K připojení je potřeba právo měnit záznamy. Požádejte o něj správce.
    }

checklist-replace = Připojit ho k této faktuře?
checklist-replace-help = Tento záznam je už připojený k něčemu jinému: { $linked }. Toto propojení by se nahradilo.
checklist-replace-unnamed = Tento záznam je už připojený k něčemu jinému. Toto propojení by se nahradilo.
checklist-replace-confirm = Nahradit propojení
checklist-unfinished = V tabulce { $table } je rozepsaný nový záznam
checklist-unfinished-help = Nejdřív ho uložte nebo zahoďte. Potom můžete z faktury vytvořit další.
checklist-unfinished-open = Otevřít ho
checklist-other-year = Tento záznam je v roce { $year }
checklist-other-year-help = Celý program se přepne na { $year }.
checklist-switch-year = Přepnout na { $year }
