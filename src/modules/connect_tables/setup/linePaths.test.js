import { expect, test } from "vitest";
import { linePaths, linkedTableLabel, named } from "./editing.ts";

test("direct links come first, nested routes keep their nearest parent first and never loop", () => {
  const [root, line, part, detail, other] = ["Root", "Line", "Part", "Detail", "Other"]
    .map((name, id) => ({ name, id: String(id + 1), global: true }));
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

test("only following connections offer rows of a linked record, after direct children", () => {
  const [root, child, other] = ["Root", "Child", "Other"].map((name, id) => ({ name, id: String(id + 1), global: false }));
  const each_of = named(root, "Owner");
  const each = named(other, "Parent");
  const direct = named(child, "Source");
  const fields = [{ column: each_of, link: "Parent" }, { column: each, link: "Parent" }, { column: direct, link: "Root" }];
  expect(linePaths(root, fields)).toEqual([{ each: direct, through: [] }]);
  const paths = linePaths(root, fields, true);
  expect(paths).toEqual([
    { each: direct, through: [] }, { each, through: [], each_of, parent: "Parent" },
  ]);
  expect(linkedTableLabel(paths, each, each_of)).toBe("Other");
  const alternate = named(other, "Alternate");
  const both = linePaths(root, [...fields, { column: alternate, link: "Parent" }], true);
  expect(both.slice(1).map(path => linkedTableLabel(both, path.each, path.each_of)))
    .toEqual(["Other · Parent", "Other · Alternate"]);
});
