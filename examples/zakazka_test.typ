#let kompress_fields = (
  "C.Zakazky",
  "Uctovnictvo.C.Faktury",
  "Uctovnictvo.Datum",
  "Uctovnictvo.Obsah",
  "Obj",
  "ObjObj",
  "Parita",
  "C.DL",
  "Sofer",
  "SPZ",
  "c.OP",
  "adresar.Firma",
  "adresar.Ulica",
  "adresar.PSC",
  "adresar.Mesto",
  "adresar.Stat",
  "adresar.ICO",
  "TOVAR[].Skladova_karta.Tovar",
  "TOVAR[].Skladova_karta.C.Karty",
  "TOVAR[].Skladova_karta.DPH %",
  "TOVAR[].Skladova_karta.Sarza",
  "TOVAR[].PocetMJ",
  "TOVAR[].JPC",
  "TOVAR[].PC 0%",
  "TOVAR[].PC 10%",
  "TOVAR[].PC 20%",
  "TOVAR[].Ks v Kart",
  "TOVAR[].PocetKart",
  "Celkom",
)

#let value(data, path) = {
  let result = data
  for key in path.split(".") {
    result = if type(result) == dictionary { result.at(key, default: none) } else { none }
  }
  if result == none { return "" }
  if type(result) == dictionary { return [#result.amount #result.currency] }
  str(result)
}

#let kompress_render(data) = {
  let items = data.at("TOVAR", default: ())
  set page(paper: "a4", margin: 15mm)
  set text(size: 9pt)

  [
    #text(size: 20pt, weight: "bold")[FAKTÚRA – TEST]
    #v(4mm)
    Číslo faktúry: #value(data, "Uctovnictvo.C.Faktury") \
    Číslo zákazky: #value(data, "C.Zakazky") \
    Dátum: #value(data, "Uctovnictvo.Datum")

    *Odberateľ* \
    #value(data, "adresar.Firma") \
    #value(data, "adresar.Ulica") \
    #value(data, "adresar.PSC") #value(data, "adresar.Mesto") \
    #value(data, "adresar.Stat") \
    IČO: #value(data, "adresar.ICO")

    #value(data, "Uctovnictvo.Obsah") \
    Obj: #value(data, "Obj") · ObjObj: #value(data, "ObjObj") \
    Parita: #value(data, "Parita") · Č. DL: #value(data, "C.DL") \
    Šofér: #value(data, "Sofer") · ŠPZ: #value(data, "SPZ") · č. OP: #value(data, "c.OP")
    #v(3mm)
    #table(
      columns: (1fr, auto, auto, auto, auto, auto, auto, auto),
      inset: 4pt,
      stroke: 0.5pt,
      table.header([*Tovar / šarža*], [*Č. karty*], [*Počet MJ*], [*JPC*], [*DPH %*], [*PC 0%*], [*PC 10%*], [*PC 20%*]),
      ..items.map(item => (
        [#value(item, "Skladova_karta.Tovar") \
          #text(size: 7pt)[Šarža: #value(item, "Skladova_karta.Sarza") \
          Ks v Kart: #value(item, "Ks v Kart") · Počet kart.: #value(item, "PocetKart")]],
        [#value(item, "Skladova_karta.C.Karty")],
        [#value(item, "PocetMJ")],
        [#value(item, "JPC")],
        [#value(item, "Skladova_karta.DPH %")],
        [#value(item, "PC 0%")],
        [#value(item, "PC 10%")],
        [#value(item, "PC 20%")],
      )).flatten(),
    )
    #align(right)[*Celkom: #value(data, "Celkom")*]
    #v(8mm)
    #text(size: 8pt)[Test mapovania údajov. Sumy a pôvodné sadzby sú ukážkové; šablóna ich nepočíta.]
  ]
}
