// Minimal render-capable invoice template for client-gui.
// Publish it from Design with input table name "invoice".
// File-format rule: kompress_fields must be the first meaningful declaration;
// only whitespace and comments may precede this literal tuple of field paths.
#let kompress_fields = (
  "number",
  "issued_at",
  "customer_name",
  "items[].description",
  "items[].quantity",
  "items[].unit_price",
)

#let text-value(value) = {
  if value == none { return "" }
  if type(value) == dictionary { return [#value.amount #value.currency] }
  str(value)
}

#let kompress_render(data) = {
  let items = data.at("items", default: ())
  set page(paper: "a4", margin: 2cm)
  set text(size: 10pt)

  [
    = Invoice #text-value(data.at("number", default: ""))

    Issued: #text-value(data.at("issued_at", default: ""))

    Customer: #text-value(data.at("customer_name", default: ""))

    #table(
      columns: (1fr, auto, auto),
      inset: 6pt,
      stroke: 0.5pt,
      [*Description*], [*Quantity*], [*Unit price*],
      ..items.map(item => (
        [#text-value(item.at("description", default: ""))],
        [#text-value(item.at("quantity", default: ""))],
        [#text-value(item.at("unit_price", default: ""))],
      )).flatten(),
    )
  ]
}
