answer-checking = Ověřuje se stav…
answer-test = { $side ->
    [customer] Testovací účet. Odběrateli se nic neodešle.
   *[supplier] Testovací účet. Dodavateli se nic neodešle.
    }
answer-irreversible = Tuto zprávu nelze vzít zpět.
answer-tell = { $side ->
    [customer] Oznámit odběrateli
   *[supplier] Oznámit dodavateli
    }
answer-explanation = Vysvětlení
answer-only-decision = { $side ->
    [customer] Uložit lze jen vaše rozhodnutí. To, co jste odběrateli oznámili dříve, zůstává v platnosti.
   *[supplier] Uložit lze jen vaše rozhodnutí. To, co jste dodavateli oznámili dříve, zůstává v platnosti.
    }
answer-nothing-left = { $side ->
    [customer] K tomuto dokladu už odběrateli nelze nic oznámit.
   *[supplier] K tomuto dokladu už dodavateli nelze nic oznámit.
    }
answer-gone = { $kind ->
    [credit] iPoštár tento dobropis už nemá nebo ho tento klíč nesmí vidět. Rozhodnutí zůstane uložené u vás.
   *[invoice] iPoštár tuto fakturu už nemá nebo ji tento klíč nesmí vidět. Rozhodnutí zůstane uložené u vás.
    }
answer-kept-here = Uloženo jen v programu Kompress
answer-approved-here = Schváleno v Kompressu
answer-rejected-here = Odmítnuto v Kompressu

answer-approve-title = { $kind ->
    [credit] Schválit dobropis { $number }
   *[invoice] Schválit fakturu { $number }
    }
answer-approve-help = { $side ->
    [customer] Zkontrolujte odběratele a částku. Schválením se nic neuhradí.
   *[supplier] Zkontrolujte dodavatele, částku a IBAN. Schválením se nic neuhradí.
    }
answer-approve-tell = { $pays ->
    [no] { $side ->
        [customer] Oznámit odběrateli, že ji přijímáme
       *[supplier] Oznámit dodavateli, že ho přijímáme
    }
   *[yes] Oznámit dodavateli, že ji uhradíme ve lhůtě splatnosti
    }
answer-new-supplier = První faktura od tohoto dodavatele. Ověřte, že jste si ji objednali a že IBAN je správný.

answer-iban-changed = Dodavatel má jiný bankovní účet
answer-iban-before = Dosud
answer-iban-source = faktura { $number }, { $date }
answer-iban-now = Na této faktuře
answer-iban-since = už na faktuře { $number }, { $date }
answer-iban-none = Bez IBAN
answer-iban-not-ours = V našich fakturách předchozí účet není.
answer-iban-unknown = Nelze zjistit, zda je dřívější faktura s tímto účtem už ve vašich tabulkách, proto je třeba účet ověřit. { $why ->
    [year] Není vybraný žádný rok.
    [off] V roce { $year } jsou vypnuté Propojené tabulky.
    [setup] V roce { $year } není nastaveno, do kterých tabulek se přijaté faktury zapisují, nebo k nim nemáte přístup.
   *[failed] Tabulky v roce { $year } se nepodařilo přečíst.
    }
answer-iban-help = Zavolejte dodavateli na číslo, které už znáte, ne na číslo z této faktury. Dodavatel, který je plátcem DPH, musí mít účet i ve veřejném seznamu slovenské finanční správy.
answer-iban-list = Otevřít seznam účtů
answer-iban-verified = Nový účet je ověřený
answer-iban-note = Nový účet ověřen: { $iban }
answer-iban-seen = Dodavatel si může přečíst i to, že jste nový účet ověřili.

answer-reject-title = { $kind ->
    [credit] Odmítnout dobropis { $number }
   *[invoice] Odmítnout fakturu { $number }
    }
answer-reject-help = { $kind ->
    [credit] Odmítnutí dobropis neruší. Dodavatel musí vystavit opravený doklad.
   *[invoice] { $side ->
        [customer] Odmítnutí fakturu neruší. Odběratel musí vystavit dobropis.
       *[supplier] Odmítnutí fakturu neruší. Dodavatel musí vystavit dobropis.
    }
    }
answer-reason-iban = Nesprávný nebo neověřený IBAN
answer-wanted-corrected = Prosíme o zrušení faktury dobropisem a o novou opravenou fakturu.
answer-wanted-credit = Prosíme o zrušení faktury dobropisem.
answer-wanted-document = Prosíme o opravený doklad.
answer-preview = { $side ->
    [customer] Odběratel si přečte
   *[supplier] Dodavatel si přečte
    }
answer-reject-silent = { $side ->
    [customer] Důvod zůstane u vašeho rozhodnutí. Odběratel se to nedozví, proto mu dejte vědět jinak.
   *[supplier] Důvod zůstane u vašeho rozhodnutí. Dodavatel se to nedozví, proto mu dejte vědět jinak.
    }
answer-reject-accepted = { $side ->
    [customer] Odběrateli jste už oznámili, že ji přijímáte. Kontaktujte ho přímo.
   *[supplier] { $kind ->
        [credit] Dodavateli jste už oznámili, že ho přijímáte. Kontaktujte ho přímo.
       *[invoice] Dodavateli jste už oznámili, že ji přijímáte. Kontaktujte ho přímo.
    }
    }

answer-missing-reason = Nejdřív vyberte důvod.
answer-missing-message = Nejdřív napište vysvětlení.
answer-missing-verified = Nejdřív ověřte nový účet.

answer-decision-approved = { $kind ->
    [credit] Schválen.
   *[invoice] Schválena.
    }
answer-decision-rejected = { $kind ->
    [credit] Odmítnut.
   *[invoice] Odmítnuta.
    }
answer-end-untold = { $side ->
    [customer] Odběrateli se nic neodeslalo.
   *[supplier] Dodavateli se nic neodeslalo.
    }
answer-end-told = { $side ->
    [customer] Odběratel o tom ví.
   *[supplier] Dodavatel o tom ví.
    }
answer-end-test = { $side ->
    [customer] Jen zkouška, odběrateli se nic neodeslalo.
   *[supplier] Jen zkouška, dodavateli se nic neodeslalo.
    }
answer-end-queued = Zpráva čeká ve službě iPoštár a odešle se sama.
answer-end-unsupported = { $side ->
    [customer] Tento odběratel nemůže přijímat odpovědi přes Peppol, proto o tom ještě neví. Kontaktujte ho jinak.
   *[supplier] Tento dodavatel nemůže přijímat odpovědi přes Peppol, proto o tom ještě neví. Kontaktujte ho jinak.
    }
answer-end-not-peppol = { $side ->
    [customer] Tento doklad nepřišel přes Peppol. Kontaktujte odběratele jinak.
   *[supplier] Tento doklad nepřišel přes Peppol. Kontaktujte dodavatele jinak.
    }
answer-end-not-sent = Zpráva se neodeslala.
answer-end-unknown = Není známo, zda se zpráva odeslala. Ověřte to na webu služby iPoštár.
answer-end-stopped = Pošťák je nedostupný. Nic se neuložilo ani neodeslalo.
answer-end-refused = Nic se neuložilo ani neodeslalo.
answer-still-possible = Co jste napsali, tu zůstane, dokud okno nezavřete. Importovat fakturu můžete i bez rozhodnutí.
answer-send-again = Odeslat znovu

answer-finished = Vaše zpráva
answer-copy = Kopírovat zprávu
answer-copy-short = Kopírovat
answer-copied = Zkopírováno
answer-contact = Kontakt z faktury
answer-contact-known = Použijte kontakt, který už znáte, ne ten z této faktury.
answer-statement-rejected = { $kind ->
    [credit] Odmítáme dobropis { $number }.
   *[invoice] Odmítáme fakturu { $number }.
    }

answer-change-approved = { $kind ->
    [credit] Změnit na schválený
   *[invoice] Změnit na schválenou
    }
answer-change-rejected = { $kind ->
    [credit] Změnit na odmítnutý
   *[invoice] Změnit na odmítnutou
    }
answer-section = { $side ->
    [customer] Odpovědi odběrateli
   *[supplier] Odpovědi dodavateli
    }
answer-earlier = Dřívější rozhodnutí
answer-asked-by = { $side ->
    [customer] Odběratel žádá odpověď do { $date }.
   *[supplier] Dodavatel žádá odpověď do { $date }.
    }
