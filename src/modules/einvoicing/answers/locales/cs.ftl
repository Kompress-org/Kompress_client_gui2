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
answer-note = Poznámka pro nás
answer-note-seen = { $side ->
    [customer] Poznámka, může ji vidět i odběratel
   *[supplier] Poznámka, může ji vidět i dodavatel
    }
answer-message = Zpráva
answer-only-decision = { $side ->
    [customer] Uložit lze jen vaše rozhodnutí. To, co jste odběrateli oznámili dříve, zůstává v platnosti.
   *[supplier] Uložit lze jen vaše rozhodnutí. To, co jste dodavateli oznámili dříve, zůstává v platnosti.
    }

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
answer-iban-none = Bez IBAN
answer-iban-not-ours = V našich fakturách předchozí účet není.
answer-iban-help = Zavolejte dodavateli na číslo, které už znáte, ne na číslo z této faktury. Dodavatel, který je plátcem DPH, musí mít účet i ve veřejném seznamu slovenské finanční správy.
answer-iban-list = Otevřít seznam účtů
answer-iban-verified = Nový účet je ověřený
answer-iban-note = Nový účet ověřen: { $iban }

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
answer-wanted = O co žádáte
answer-wanted-corrected = Dobropis a opravenou fakturu
answer-wanted-corrected-text = Prosíme o zrušení faktury dobropisem a o novou opravenou fakturu.
answer-wanted-credit = Jen dobropis
answer-wanted-credit-text = Prosíme o zrušení faktury dobropisem.
answer-wanted-part = Dobropis na část
answer-wanted-part-text = Prosíme o dobropis na nesprávnou část.
answer-wanted-refund = Vrácení peněz
answer-wanted-refund-text = Prosíme o vrácení uhrazené částky.
answer-wanted-document = Opravený doklad
answer-wanted-document-text = Prosíme o opravený doklad.
answer-wanted-nothing = Nic
answer-preview = { $side ->
    [customer] Odběratel si přečte
   *[supplier] Dodavatel si přečte
    }
answer-reject-silent = { $side ->
    [customer] Odběratel se to nedozví. Dejte mu vědět jinak.
   *[supplier] Dodavatel se to nedozví. Dejte mu vědět jinak.
    }
answer-reject-accepted = { $side ->
    [customer] Odběrateli jste už oznámili, že ji přijímáte. Kontaktujte ho přímo.
   *[supplier] Dodavateli jste už oznámili, že ji přijímáte. Kontaktujte ho přímo.
    }
answer-record-stays = Váš záznam v tabulkách zůstane.

answer-ask = { $side ->
    [customer] Zeptat se odběratele
   *[supplier] Zeptat se dodavatele
    }
answer-ask-title = { $kind ->
    [credit] Zeptat se na dobropis { $number }
   *[invoice] Zeptat se na fakturu { $number }
    }
answer-ask-help = { $side ->
    [customer] Faktura počká, dokud ji odběratel nevysvětlí. Odpovědět tu nemůže, proto napište, jak vás zastihne.
   *[supplier] Faktura počká, dokud ji dodavatel nevysvětlí. Odpovědět tu nemůže, proto napište, jak vás zastihne.
    }
answer-ask-about = Čeho se to týká
answer-question = Váš dotaz
answer-ask-send = Odeslat dotaz
answer-ask-iban = { $side ->
    [customer] Odpověď na tento dotaz účet neověří. Zavolejte odběrateli.
   *[supplier] Odpověď na tento dotaz účet neověří. Zavolejte dodavateli.
    }
answer-waiting = { $side ->
    [customer] čeká na odběratele
   *[supplier] čeká na dodavatele
    }

answer-tell-title = { $kind ->
    [credit] Zpráva k dobropisu { $number }
   *[invoice] Zpráva k faktuře { $number }
    }
answer-tell-received = { $kind ->
    [credit] Přijali jsme ho
   *[invoice] Přijali jsme ji
    }
answer-tell-process = { $kind ->
    [credit] Zpracováváme ho, odpověď pošleme později
   *[invoice] Zpracováváme ji, odpověď pošleme později
    }
answer-tell-accepted = { $pays ->
    [no] { $kind ->
        [credit] Schvalujeme ho
       *[invoice] Schvalujeme ji
    }
   *[yes] Schvalujeme ji a uhradíme ve lhůtě splatnosti
    }
answer-tell-conditional = { $kind ->
    [credit] Přijímáme ho s podmínkou
   *[invoice] Přijímáme ji s podmínkou
    }
answer-tell-paid = Zadali jsme úhradu
answer-tell-settled = Tento dobropis je vyřízený
answer-tell-partly = Zadali jsme část úhrady
answer-tell-bank = Kompress neplatí. Vyberte to, až když zadáte úhradu v bance.
answer-tell-send = Odeslat
answer-tell-nothing = { $side ->
    [customer] K této faktuře už odběrateli nelze nic oznámit.
   *[supplier] K této faktuře už dodavateli nelze nic oznámit.
    }
answer-condition-known = { $side ->
    [customer] Odběratel zná vaši podmínku. Faktura ještě čeká na vaše schválení.
   *[supplier] Dodavatel zná vaši podmínku. Faktura ještě čeká na vaše schválení.
    }

answer-missing-reason = Nejdřív vyberte důvod.
answer-missing-message = Nejdřív napište zprávu.
answer-missing-question = Nejdřív napište dotaz.
answer-missing-verified = Nejdřív ověřte nový účet.

answer-decision-approved = Schválena.
answer-decision-rejected = Odmítnuta.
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
    [customer] Tato faktura nepřišla přes Peppol. Kontaktujte odběratele jinak.
   *[supplier] Tato faktura nepřišla přes Peppol. Kontaktujte dodavatele jinak.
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
answer-statement-accepted = { $pays ->
    [no] Schvalujeme { $kind ->
        [credit] dobropis { $number }
       *[invoice] fakturu { $number }
    }.
   *[yes] Schvalujeme fakturu { $number } a uhradíme ji ve lhůtě splatnosti.
    }
answer-statement-rejected = { $kind ->
    [credit] Odmítáme dobropis { $number }.
   *[invoice] Odmítáme fakturu { $number }.
    }
answer-statement-asked = { $kind ->
    [credit] Máme dotaz k dobropisu { $number }.
   *[invoice] Máme dotaz k faktuře { $number }.
    }
answer-statement-other = { $kind ->
    [credit] Dobropis { $number }: { $text }.
   *[invoice] Faktura { $number }: { $text }.
    }

answer-change-approved = Změnit na schválenou
answer-change-rejected = Změnit na odmítnutou
answer-section = { $side ->
    [customer] Odpovědi odběrateli
   *[supplier] Odpovědi dodavateli
    }
answer-section-none = zatím se nic neodeslalo
answer-recommended-by = Peppol doporučuje první odpověď do { $date }. Zákon ji nevyžaduje.
answer-asked-by = { $side ->
    [customer] Odběratel žádá odpověď do { $date }.
   *[supplier] Dodavatel žádá odpověď do { $date }.
    }
