#let komp_ac_fields = (
  "cislo_zakazky",
  "cislo_faktury",
  "datum",
  "obsah",
  "customer.name",
  "customer.street",
  "customer.postal_code",
  "customer.city",
  "customer.ico",
  "items[].product.name",
  "items[].product.code",
  "items[].pocet_mj",
  "items[].jpc",
  "items[].dph_percent",
  "items[].suma",
  "celkom",
)

#let value(data, key) = {
  let result = data.at(key, default: none)
  if result == none { "" } else { str(result) }
}

#let komp_ac_render(data) = {
  let customer = data.at("customer", default: (:))
  let items = data.at("items", default: ())
  set page(paper: "a4", margin: 18mm)
  set text(size: 10pt)

  [
    #text(size: 20pt, weight: "bold")[FAKTÚRA – TEST]
    #v(4mm)
    Číslo faktúry: #value(data, "cislo_faktury") \
    Číslo zákazky: #value(data, "cislo_zakazky") \
    Dátum: #value(data, "datum")

    *Odberateľ* \
    #value(customer, "name") \
    #value(customer, "street") \
    #value(customer, "postal_code") #value(customer, "city") \
    IČO: #value(customer, "ico")

    #value(data, "obsah")
    #v(3mm)
    #table(
      columns: (1fr, auto, auto, auto, auto, auto),
      inset: 5pt,
      stroke: 0.5pt,
      table.header([*Tovar*], [*Č. karty*], [*Počet MJ*], [*JPC*], [*DPH %*], [*Suma*]),
      ..items.map(item => {
        let product = item.at("product", default: (:))
        (
          [#value(product, "name")],
          [#value(product, "code")],
          [#value(item, "pocet_mj")],
          [#value(item, "jpc")],
          [#value(item, "dph_percent")],
          [#value(item, "suma")],
        )
      }).flatten(),
    )
    #align(right)[*Celkom: #value(data, "celkom") EUR*]
    #v(8mm)
    #text(size: 8pt)[Test mapovania údajov. Sumy sú zadané ručne; šablóna ich nepočíta.]
  ]
}
