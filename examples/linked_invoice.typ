  #let kompress_fields = (
    "customer.name",
    "surname",
    "telephone",
    "customer.state",
    "customer.town",
    "items[].good.good_name",
    "items[].good.price",
    "items[].good.quantity",
  )

  #let text-value(value) = {
    if value == none { return "" }
    if type(value) == dictionary { return [#value.amount #value.currency] }
    str(value)
  }

  #let kompress_render(data) = {
    let customer = data.at("customer", default: none)
    if customer == none { customer = (:) }
    let items = data.at("items", default: ())

    set page(paper: "a4", margin: 2cm)
    set text(size: 10pt)

    [
    = Linked-data invoice
    Name: #text-value(customer.at("name", default: ""))
    Surname: #text-value(data.at("surname", default: ""))
    Telephone: #text-value(data.at("telephone", default:
    ""))
    State: #text-value(customer.at("state", default: ""))
    Town: #text-value(customer.at("town", default: ""))
    #table(
      columns: (1fr, auto, auto),
      inset: 6pt,
      stroke: 0.5pt,
      [*Good*], [*Price*], [*Quantity*],
      ..items.map(item => {
        let good = item.at("good", default: none)
        if good == none { good = (:) }
        (
          [#text-value(good.at("good_name", default:
          ""))],
          [#text-value(good.at("price", default: ""))],
          [#text-value(good.at("quantity", default:
          ""))],
        )
      }).flatten(),
    )
  ]
}
