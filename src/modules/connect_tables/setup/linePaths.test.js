import { expect, test } from "vitest";
import { linePaths, named } from "./editing.ts";

test("direct links come first, nested routes keep their nearest parent first and never loop", () => {
  const [root, line, part, detail, other] = ["Root", "Line", "Part", "Detail", "Other"]
    .map((name, id) => ({ name, id: id + 1, global: true }));
  const first = named(line, "First");
  const second = named(line, "Second");
  const parent = named(part, "Line");
  const leaf = named(detail, "Part");
  const direct = named(other, "Root");
  const paths = linePaths(root, [
    { column: leaf, link: part.name }, { column: parent, link: line.name },
    { column: first, link: root.name }, { column: second, link: root.name },
    { column: direct, link: root.name }, { column: named(other, "Line"), link: line.name },
    { column: named(part, "Detail"), link: detail.name }, { column: named(root, "Detail"), link: detail.name },
    { column: named({ ...other, global: false }, "Root"), link: root.name },
  ]);
  expect(paths).toEqual([
    { each: first, through: [] }, { each: second, through: [] }, { each: direct, through: [] },
    { each: parent, through: [first] }, { each: parent, through: [second] },
    { each: leaf, through: [parent, first] }, { each: leaf, through: [parent, second] },
  ]);
});
